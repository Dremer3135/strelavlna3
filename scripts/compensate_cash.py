#!/usr/bin/env python3
"""
Backtrace failed /api/gradeprob and /api/sellprob requests from PocketBase's
auxiliary.db (_logs) caused by slices.DeleteFunc wiping duplicate infinite
problems from inPersonData.Bought, and emit a SQLite query to compensate teams
in data.db.

Usage:
    python3 scripts/compensate_cash.py /path/to/auxiliary.db > compensate.sql
    # Optional: filter logs after a UTC timestamp (PocketBase format) or by contest ID:
    python3 scripts/compensate_cash.py /path/to/auxiliary.db --since "2026-12-07 00:00:00" --contest <contest_id> > compensate.sql
    # Inspect the preview SELECT first, or run directly:
    sqlite3 /path/to/data.db < compensate.sql
"""

import argparse
import json
import sqlite3
import sys
from typing import Dict, List, Optional, Set, Tuple
from urllib.parse import parse_qs, urlparse


def sql_quote(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def extract_missed_tickets(aux_db_path: str, since: Optional[str] = None):
    conn = sqlite3.connect("file:{}?mode=ro".format(aux_db_path), uri=True)
    cur = conn.cursor()

    query = """
        SELECT created, data
        FROM _logs
        WHERE (
            data LIKE '%/api/gradeprob%'
            OR data LIKE '%/api/sellprob%'
        )
    """
    params = []
    if since:
        query += " AND created >= ?"
        params.append(since)
    query += " ORDER BY created ASC, rowid ASC"

    cur.execute(query, params)

    paid_codes = set()  # type: Set[str]
    # Map code -> first failed action ("grade" | "sell")
    failed_codes = {}  # type: Dict[str, str]
    total_rows = 0

    for _created, raw_data in cur.fetchall():
        total_rows += 1
        try:
            data = json.loads(raw_data)
        except (TypeError, json.JSONDecodeError):
            continue

        url = data.get("url") or ""
        status = data.get("status")
        parsed = urlparse(url)
        path = parsed.path

        if path == "/api/gradeprob":
            action = "grade"
        elif path == "/api/sellprob":
            action = "sell"
        else:
            continue

        codes = parse_qs(parsed.query).get("id")
        if not codes or not codes[0]:
            continue
        code = codes[0]

        if status == 200:
            paid_codes.add(code)
        elif status == 400:
            if code not in failed_codes:
                failed_codes[code] = action

    conn.close()

    # Exclude any ticket that ever succeeded (e.g., duplicate scans after a 200)
    missed = [
        (code, action)
        for code, action in failed_codes.items()
        if code not in paid_codes
    ]
    return missed, len(paid_codes), total_rows


def build_sql(
    missed: List[Tuple[str, str]],
    contest_id: Optional[str] = None,
    preview_only: bool = False,
) -> str:
    if not missed:
        return "-- No missed /api/gradeprob or /api/sellprob tickets found in _logs.\n"

    values_rows = ",\n    ".join(
        f"({sql_quote(code)}, {sql_quote(action)})"
        for code, action in missed
    )

    contest_filter = ""
    if contest_id:
        contest_filter = f"\n    AND tm.contest = {sql_quote(contest_id)}"

    cte = f"""WITH missed(code, action) AS (
    VALUES
    {values_rows}
),
missed_resolved AS (
    SELECT
        t.team AS team_id,
        t.prob AS prob_id,
        m.code AS code,
        m.action AS action,
        p.diff AS diff,
        CASE m.action
            WHEN 'grade' THEN COALESCE(
                CAST(json_extract(c.config, '$.solve.' || p.diff) AS INTEGER),
                CAST(json_extract(c.config, '$.Solve.' || p.diff) AS INTEGER),
                0
            )
            WHEN 'sell' THEN COALESCE(
                CAST(json_extract(c.config, '$.sell.' || p.diff) AS INTEGER),
                CAST(json_extract(c.config, '$.Sell.' || p.diff) AS INTEGER),
                0
            )
            ELSE 0
        END AS reward
    FROM missed m
    INNER JOIN tickets t ON t.code = m.code
    INNER JOIN probs p ON p.id = t.prob
    INNER JOIN teams tm ON tm.id = t.team
    INNER JOIN contests c ON c.id = tm.contest
    WHERE tm.inPersonData IS NOT NULL
      AND tm.inPersonData != ''
      AND tm.inPersonData != 'null'{contest_filter}
),
per_team AS (
    SELECT
        team_id,
        SUM(CASE WHEN action = 'grade' THEN 1 ELSE 0 END) AS missed_grades,
        SUM(CASE WHEN action = 'sell' THEN 1 ELSE 0 END) AS missed_sells,
        SUM(reward) AS delta_money
    FROM missed_resolved
    GROUP BY team_id
)"""

    if preview_only:
        return (
            cte
            + """
SELECT
    tm.id,
    tm.name,
    CAST(json_extract(tm.inPersonData, '$.Money') AS INTEGER) AS old_money,
    pt.missed_grades,
    pt.missed_sells,
    pt.delta_money,
    CAST(json_extract(tm.inPersonData, '$.Money') AS INTEGER) + pt.delta_money AS new_money
FROM per_team pt
INNER JOIN teams tm ON tm.id = pt.team_id
ORDER BY pt.delta_money DESC, tm.name ASC;
"""
        )

    return f"""-- Preview query (run with --preview to only print this SELECT):
-- Generated from {len(missed)} unique failed ticket codes.

BEGIN TRANSACTION;

{cte}
UPDATE teams
SET inPersonData = json_set(
    inPersonData,
    '$.Money',
    CAST(json_extract(inPersonData, '$.Money') AS INTEGER) + (
        SELECT pt.delta_money
        FROM per_team pt
        WHERE pt.team_id = teams.id
    )
)
WHERE id IN (SELECT team_id FROM per_team WHERE delta_money != 0);

COMMIT;
"""


def main():
    parser = argparse.ArgumentParser(
        description="Generate SQLite UPDATE query from PocketBase auxiliary.db to compensate missed cash-system grades/sells."
    )
    parser.add_argument("aux_db", help="Path to PocketBase auxiliary.db")
    parser.add_argument(
        "--since",
        default=None,
        help='Optional UTC timestamp lower bound for _logs.created (e.g. "2026-12-07 00:00:00")',
    )
    parser.add_argument(
        "--contest",
        default=None,
        help="Optional contest record ID to restrict updates to teams in that contest",
    )
    parser.add_argument(
        "--preview",
        action="store_true",
        help="Emit a read-only SELECT preview query instead of an UPDATE",
    )
    args = parser.parse_args()

    missed, paid_count, total_rows = extract_missed_tickets(args.aux_db, args.since)

    grades = sum(1 for _, a in missed if a == "grade")
    sells = sum(1 for _, a in missed if a == "sell")
    print(
        f"-- Scanned {total_rows} log rows: {paid_count} succeeded codes, "
        f"{len(missed)} missed codes ({grades} grade, {sells} sell).",
        file=sys.stderr,
    )

    print(build_sql(missed, contest_id=args.contest, preview_only=args.preview))


if __name__ == "__main__":
    main()
