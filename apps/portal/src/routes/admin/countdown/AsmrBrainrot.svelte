<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { BRAND_COLORS, sfx } from './sfx';

	type Side = 'left' | 'right';
	type AsmrClip = 'soap' | 'popit' | 'slime';

	type Props = {
		side?: Side;
		beatPulse?: number;
		isFinalMinute?: boolean;
		accentColor?: string;
		onSatisfyingMoment?: (payload: { clip: AsmrClip; color: string; side: Side }) => void;
		onClipSwitch?: (payload: { clip: AsmrClip; label: string; side: Side }) => void;
		onDismiss?: () => void;
	};

	let {
		side = 'left',
		beatPulse = 0,
		isFinalMinute = false,
		accentColor = BRAND_COLORS[1],
		onSatisfyingMoment,
		onClipSwitch,
		onDismiss
	}: Props = $props();

	let canvas: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D | null = null;
	let rafId = 0;

	const CLIPS: { id: AsmrClip; label: string; captions: readonly string[] }[] = [
		{
			id: 'soap',
			label: '🧼 SOAP CUTTING',
			captions: ['*crunch crunch* 🧼', 'so crispy... 😌', 'clean slice ✨', 'oddly satisfying 🎧']
		},
		{
			id: 'popit',
			label: '🫧 POP-IT WAVE',
			captions: ['*pop pop pop* 🫧', 'brain tingles ✨', 'relax & solve 📐', '100% satisfying 😌']
		},
		{
			id: 'slime',
			label: '✨ GALAXY SLIME',
			captions: ['*squish squish* ✨', 'glossy vibes 🎧', 'pure dopamine 🧠', 'so smooth... 🫧']
		}
	];

	const SOAP_PALETTES = [
		{ top: '#ff8ec7', front: '#eb0072', side: '#a3004f', crumb: '#ffd1ea' },
		{ top: '#c480ff', front: '#9500eb', side: '#5c0094', crumb: '#e8ccff' },
		{ top: '#ffb366', front: '#eb6e00', side: '#994700', crumb: '#ffe0bd' },
		{ top: '#ffe066', front: '#ebad00', side: '#9e7400', crumb: '#fff4bd' },
		{ top: '#6ee7d8', front: '#14b8a6', side: '#0f766e', crumb: '#ccfbf1' }
	] as const;

	let clipIdx = $state(0);
	let currentClip = $derived(CLIPS[clipIdx % CLIPS.length]);
	let whisperCaption = $state<{ text: string; key: number } | null>(null);
	let tingleCount = $state(0);

	// --- Soap Cutting State ---
	type FallingCube = {
		x: number;
		y: number;
		vx: number;
		vy: number;
		size: number;
		rot: number;
		vrot: number;
		color: string;
		highlight: string;
		life: number;
	};
	let soapPaletteIdx = 0;
	let soapSlicesLeft = 5;
	let bladeProgress = 0; // 0..1 slicing down, 1..1.45 retracting
	let sliceTriggered = false;
	let soapCubes: FallingCube[] = [];

	// --- Pop-It State ---
	const POP_COLS = 5;
	const POP_ROWS = 7;
	type PopBubble = { popped: boolean; anim: number; ring: number };
	let popGrid: PopBubble[][] = [];
	let popCursor = 0;
	let popStepTimer = 0;
	let popClearing = false;

	// --- Galaxy Slime State ---
	type SlimePoke = { x: number; y: number; r: number; maxR: number; life: number; color: string };
	type SlimeBubble = { x: number; y: number; r: number; vy: number; alpha: number };
	let slimePokes: SlimePoke[] = [];
	let slimeBubbles: SlimeBubble[] = [];
	let slimePokeTimer = 0.6;

	// Shared timers
	let autoCycleTimer = 18;
	let captionTimer = 2.6;

	function resetPopGrid() {
		popGrid = Array.from({ length: POP_ROWS }, () =>
			Array.from({ length: POP_COLS }, () => ({ popped: false, anim: 0, ring: 0 }))
		);
		popCursor = 0;
		popClearing = false;
	}

	function triggerWhisper(text?: string) {
		const list = CLIPS[clipIdx % CLIPS.length].captions;
		const chosen = text ?? list[Math.floor(Math.random() * list.length)];
		whisperCaption = { text: chosen, key: Date.now() + Math.random() };
	}

	function switchNextClip(fromClick = false) {
		clipIdx = (clipIdx + 1) % CLIPS.length;
		autoCycleTimer = 18;
		const next = CLIPS[clipIdx];
		triggerWhisper(next.captions[0]);
		if (next.id === 'popit') resetPopGrid();
		if (fromClick) {
			sfx.playAsmrPop(3);
			onClipSwitch?.({ clip: next.id, label: next.label, side });
		}
	}

	function handlePanelClick(e: MouseEvent) {
		e.stopPropagation();
		switchNextClip(true);
	}

	function updateSoap(dt: number, w: number, h: number) {
		const speed = isFinalMinute ? 1.25 : 0.88;
		bladeProgress += dt * speed;

		if (bladeProgress >= 0.72 && !sliceTriggered) {
			sliceTriggered = true;
			sfx.playAsmrCrunch();
			tingleCount += 1;
			const pal = SOAP_PALETTES[soapPaletteIdx % SOAP_PALETTES.length];

			// Release a neat grid of tumbling soap cubes!
			const barCx = w * 0.5;
			const barCy = h * 0.56;
			for (let r = 0; r < 3; r++) {
				for (let c = 0; c < 4; c++) {
					soapCubes.push({
						x: barCx - 38 + c * 25 + (Math.random() - 0.5) * 6,
						y: barCy - 26 + r * 24 + (Math.random() - 0.5) * 5,
						vx: (c - 1.5) * 42 + (Math.random() - 0.5) * 35,
						vy: -45 - Math.random() * 55,
						size: 16 + Math.random() * 4,
						rot: (Math.random() - 0.5) * 0.6,
						vrot: (Math.random() - 0.5) * 7,
						color: pal.front,
						highlight: pal.top,
						life: 2.2
					});
				}
			}

			soapSlicesLeft -= 1;
			onSatisfyingMoment?.({ clip: 'soap', color: pal.front, side });
		}

		if (bladeProgress >= 1.38) {
			bladeProgress = 0;
			sliceTriggered = false;
			if (soapSlicesLeft <= 0) {
				soapSlicesLeft = 5;
				soapPaletteIdx = (soapPaletteIdx + 1) % SOAP_PALETTES.length;
			}
		}

		// Update tumbling cubes
		const nextCubes: FallingCube[] = [];
		for (const cube of soapCubes) {
			cube.vy += 420 * dt;
			cube.x += cube.vx * dt;
			cube.y += cube.vy * dt;
			cube.rot += cube.vrot * dt;
			cube.life -= dt;
			if (cube.y > h - 30) {
				cube.y = h - 30;
				cube.vy *= -0.38;
				cube.vx *= 0.82;
				cube.vrot *= 0.7;
			}
			if (cube.life > 0) nextCubes.push(cube);
		}
		soapCubes = nextCubes;
	}

	function updatePopit(dt: number) {
		const stepInterval = isFinalMinute ? 0.11 : 0.17;
		popStepTimer -= dt;
		if (popStepTimer <= 0) {
			popStepTimer = stepInterval;
			const total = POP_ROWS * POP_COLS;
			if (!popClearing) {
				const r = Math.floor(popCursor / POP_COLS);
				const c = r % 2 === 0 ? popCursor % POP_COLS : POP_COLS - 1 - (popCursor % POP_COLS);
				const cell = popGrid[r]?.[c];
				if (cell) {
					cell.popped = true;
					cell.anim = 1;
					cell.ring = 1;
					sfx.playAsmrPop(popCursor);
					tingleCount += 1;
				}
				popCursor += 1;
				if (popCursor % POP_COLS === 0) {
					onSatisfyingMoment?.({
						clip: 'popit',
						color: BRAND_COLORS[Math.floor((popCursor - 1) / POP_COLS) % 4],
						side
					});
				}
				if (popCursor >= total) {
					popClearing = true;
					popStepTimer = 0.55;
				}
			} else {
				resetPopGrid();
			}
		}

		for (let r = 0; r < POP_ROWS; r++) {
			for (let c = 0; c < POP_COLS; c++) {
				const cell = popGrid[r][c];
				if (cell.anim > 0) cell.anim = Math.max(0, cell.anim - dt * 4.5);
				if (cell.ring > 0) cell.ring = Math.max(0, cell.ring - dt * 2.4);
			}
		}
	}

	function updateSlime(dt: number, w: number, h: number) {
		slimePokeTimer -= dt;
		if (slimePokeTimer <= 0) {
			slimePokeTimer = isFinalMinute ? 0.65 : 1.05;
			const px = w * (0.24 + Math.random() * 0.52);
			const py = h * (0.28 + Math.random() * 0.44);
			const col = BRAND_COLORS[Math.floor(Math.random() * 4)];
			slimePokes.push({
				x: px,
				y: py,
				r: 8,
				maxR: 62 + Math.random() * 28,
				life: 1.25,
				color: col
			});
			sfx.playAsmrPop(Math.floor(Math.random() * 6));
			tingleCount += 1;
			if (tingleCount % 3 === 0) {
				onSatisfyingMoment?.({ clip: 'slime', color: col, side });
			}
		}

		// Ambient rising glossy bubbles
		if (Math.random() < dt * 4.5 && slimeBubbles.length < 22) {
			slimeBubbles.push({
				x: w * (0.12 + Math.random() * 0.76),
				y: h * (0.65 + Math.random() * 0.35),
				r: 4 + Math.random() * 10,
				vy: 28 + Math.random() * 42,
				alpha: 0.75
			});
		}

		slimePokes = slimePokes
			.map((p) => ({
				...p,
				r: p.r + (p.maxR - p.r) * Math.min(1, dt * 4.2),
				life: p.life - dt
			}))
			.filter((p) => p.life > 0);

		slimeBubbles = slimeBubbles
			.map((b) => ({
				...b,
				y: b.y - b.vy * dt,
				alpha: b.alpha - dt * 0.22
			}))
			.filter((b) => b.y > -20 && b.alpha > 0.05);
	}

	function drawSoap(c: CanvasRenderingContext2D, w: number, h: number) {
		// Aesthetic dark studio cutting board backdrop
		const bg = c.createLinearGradient(0, 0, 0, h);
		bg.addColorStop(0, '#1e1038');
		bg.addColorStop(0.55, '#2b184a');
		bg.addColorStop(1, '#1a0f2e');
		c.fillStyle = bg;
		c.fillRect(0, 0, w, h);

		// Warm cutting board surface
		c.fillStyle = '#3b2447';
		c.beginPath();
		c.roundRect(14, h * 0.24, w - 28, h * 0.62, 18);
		c.fill();
		c.strokeStyle = 'rgba(255, 255, 255, 0.12)';
		c.lineWidth = 1.5;
		c.stroke();

		const pal = SOAP_PALETTES[soapPaletteIdx % SOAP_PALETTES.length];
		const barW = Math.min(w * 0.56, 122);
		const barH = 74;
		const depthPerSlice = 13;
		const totalDepth = Math.max(1, soapSlicesLeft) * depthPerSlice;
		const bx = w * 0.5 - barW * 0.5;
		const by = h * 0.56 - barH * 0.5;

		// Soft shadow under soap bar
		c.fillStyle = 'rgba(0, 0, 0, 0.35)';
		c.beginPath();
		c.ellipse(w * 0.5 + 8, by + barH + 14, barW * 0.62, 14, 0, 0, Math.PI * 2);
		c.fill();

		// 3D Top face (extruded back-right)
		const dx = totalDepth * 0.45;
		const dy = -totalDepth * 0.65;
		c.fillStyle = pal.top;
		c.beginPath();
		c.moveTo(bx, by);
		c.lineTo(bx + dx, by + dy);
		c.lineTo(bx + barW + dx, by + dy);
		c.lineTo(bx + barW, by);
		c.closePath();
		c.fill();

		// 3D Right side face
		c.fillStyle = pal.side;
		c.beginPath();
		c.moveTo(bx + barW, by);
		c.lineTo(bx + barW + dx, by + dy);
		c.lineTo(bx + barW + dx, by + barH + dy);
		c.lineTo(bx + barW, by + barH);
		c.closePath();
		c.fill();

		// Front scored grid face
		c.fillStyle = pal.front;
		c.fillRect(bx, by, barW, barH);

		// Crisp ASMR grid score lines on front face
		c.strokeStyle = 'rgba(255, 255, 255, 0.38)';
		c.lineWidth = 1.5;
		for (let i = 1; i < 4; i++) {
			c.beginPath();
			c.moveTo(bx + (barW / 4) * i, by);
			c.lineTo(bx + (barW / 4) * i, by + barH);
			c.stroke();
		}
		for (let j = 1; j < 3; j++) {
			c.beginPath();
			c.moveTo(bx, by + (barH / 3) * j);
			c.lineTo(bx + barW, by + (barH / 3) * j);
			c.stroke();
		}

		// Gleaming silver knife gliding smoothly down to slice!
		const cutT = bladeProgress <= 1 ? bladeProgress : Math.max(0, 1 - (bladeProgress - 1) * 2.7);
		const easedCut = cutT < 0.5 ? 2 * cutT * cutT : 1 - Math.pow(-2 * cutT + 2, 2) / 2;
		const knifeY = by - 58 + easedCut * (barH + 56);

		c.save();
		c.translate(w * 0.5, knifeY);
		c.rotate(-0.07 + Math.sin(easedCut * Math.PI) * 0.05);
		// Metallic blade
		const bladeGrad = c.createLinearGradient(-72, -14, -72, 10);
		bladeGrad.addColorStop(0, '#cbd5e1');
		bladeGrad.addColorStop(0.5, '#ffffff');
		bladeGrad.addColorStop(1, '#94a3b8');
		c.fillStyle = bladeGrad;
		c.beginPath();
		c.roundRect(-72, -13, 128, 20, [3, 10, 2, 2]);
		c.fill();
		// Handle
		c.fillStyle = '#1e1b4b';
		c.beginPath();
		c.roundRect(54, -10, 40, 14, 5);
		c.fill();
		c.restore();

		// Tumbling cut soap cubes
		for (const cube of soapCubes) {
			c.save();
			c.globalAlpha = Math.min(1, cube.life);
			c.translate(cube.x, cube.y);
			c.rotate(cube.rot);
			c.fillStyle = cube.color;
			c.beginPath();
			c.roundRect(-cube.size / 2, -cube.size / 2, cube.size, cube.size, 3);
			c.fill();
			c.fillStyle = cube.highlight;
			c.fillRect(-cube.size / 2 + 2, -cube.size / 2 + 2, cube.size - 4, 4);
			c.restore();
		}
	}

	function drawPopit(c: CanvasRenderingContext2D, w: number, h: number) {
		const bg = c.createLinearGradient(0, 0, 0, h);
		bg.addColorStop(0, '#140830');
		bg.addColorStop(1, '#240b4c');
		c.fillStyle = bg;
		c.fillRect(0, 0, w, h);

		const padX = 18;
		const boardW = w - padX * 2;
		const cellSize = boardW / POP_COLS;
		const boardH = cellSize * POP_ROWS;
		const startX = padX;
		const startY = (h - boardH) * 0.5 + 8;

		// Silicone tray frame
		c.fillStyle = 'rgba(255, 255, 255, 0.08)';
		c.beginPath();
		c.roundRect(startX - 8, startY - 8, boardW + 16, boardH + 16, 20);
		c.fill();

		const rowColors = ['#9500EB', '#EB0072', '#EB6E00', '#EBAD00', '#14b8a6', '#38bdf8', '#c084fc'];

		for (let r = 0; r < POP_ROWS; r++) {
			const baseColor = rowColors[r % rowColors.length];
			for (let col = 0; col < POP_COLS; col++) {
				const cell = popGrid[r]?.[col];
				if (!cell) continue;
				const cx = startX + (col + 0.5) * cellSize;
				const cy = startY + (r + 0.5) * cellSize;
				const radius = cellSize * 0.39;

				// Outer silicone rim
				c.fillStyle = baseColor;
				c.globalAlpha = cell.popped ? 0.55 : 0.95;
				c.beginPath();
				c.arc(cx, cy, radius, 0, Math.PI * 2);
				c.fill();

				// Inner dome (convex when unpopped, concave shadow when popped!)
				const squish = 1 - cell.anim * 0.24;
				c.globalAlpha = 1;
				if (cell.popped) {
					c.fillStyle = 'rgba(10, 4, 24, 0.45)';
					c.beginPath();
					c.arc(cx, cy + 1.5, radius * 0.72 * squish, 0, Math.PI * 2);
					c.fill();
				} else {
					const dome = c.createRadialGradient(
						cx - radius * 0.3,
						cy - radius * 0.3,
						1,
						cx,
						cy,
						radius * 0.85
					);
					dome.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
					dome.addColorStop(0.5, baseColor);
					dome.addColorStop(1, 'rgba(0, 0, 0, 0.25)');
					c.fillStyle = dome;
					c.beginPath();
					c.arc(cx, cy, radius * 0.8 * squish, 0, Math.PI * 2);
					c.fill();
				}

				// Expanding pop ring
				if (cell.ring > 0) {
					c.save();
					c.globalAlpha = cell.ring * 0.8;
					c.strokeStyle = '#ffffff';
					c.lineWidth = 2;
					c.beginPath();
					c.arc(cx, cy, radius + (1 - cell.ring) * 18, 0, Math.PI * 2);
					c.stroke();
					c.restore();
				}
			}
		}
	}

	function drawSlime(c: CanvasRenderingContext2D, w: number, h: number, t: number) {
		// Iridescent swirling galaxy slime waves
		const bg = c.createLinearGradient(0, 0, w, h);
		bg.addColorStop(0, '#3b0764');
		bg.addColorStop(0.5, '#831843');
		bg.addColorStop(1, '#1e1b4b');
		c.fillStyle = bg;
		c.fillRect(0, 0, w, h);

		// Layered glossy flowing ribbons
		for (let layer = 0; layer < 5; layer++) {
			c.save();
			c.fillStyle = BRAND_COLORS[layer % 4];
			c.globalAlpha = 0.24 + (layer % 2) * 0.1;
			c.beginPath();
			const baseY = (h / 5) * layer + 24;
			c.moveTo(0, h);
			for (let x = 0; x <= w; x += 12) {
				const wave =
					Math.sin(x * 0.032 + t * (1.8 + layer * 0.35) + layer * 1.4) * (18 + beatPulse * 10) +
					Math.cos(x * 0.018 - t * 1.3) * 12;
				c.lineTo(x, baseY + wave);
			}
			c.lineTo(w, h);
			c.closePath();
			c.fill();
			c.restore();
		}

		// Glossy specular slime sheen streak
		c.save();
		c.strokeStyle = 'rgba(255, 255, 255, 0.22)';
		c.lineWidth = 10;
		c.lineCap = 'round';
		c.beginPath();
		c.moveTo(w * 0.2, h * 0.28 + Math.sin(t * 2) * 10);
		c.quadraticCurveTo(w * 0.5, h * 0.42 + Math.cos(t * 1.7) * 14, w * 0.8, h * 0.32);
		c.stroke();
		c.restore();

		// Rising translucent slime bubbles
		for (const b of slimeBubbles) {
			c.save();
			c.globalAlpha = b.alpha;
			c.strokeStyle = 'rgba(255, 255, 255, 0.65)';
			c.lineWidth = 1.5;
			c.beginPath();
			c.arc(b.x, b.y, b.r, 0, Math.PI * 2);
			c.stroke();
			c.fillStyle = 'rgba(255, 255, 255, 0.45)';
			c.beginPath();
			c.arc(b.x - b.r * 0.32, b.y - b.r * 0.32, b.r * 0.25, 0, Math.PI * 2);
			c.fill();
			c.restore();
		}

		// Thumb-poke ripples
		for (const p of slimePokes) {
			const alpha = Math.max(0, p.life / 1.25);
			c.save();
			c.globalAlpha = alpha * 0.85;
			c.strokeStyle = p.color;
			c.lineWidth = 3;
			c.beginPath();
			c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
			c.stroke();

			c.strokeStyle = '#ffffff';
			c.globalAlpha = alpha * 0.45;
			c.lineWidth = 1.5;
			c.beginPath();
			c.arc(p.x, p.y, p.r * 0.62, 0, Math.PI * 2);
			c.stroke();
			c.restore();
		}
	}

	function renderScene(t: number) {
		if (!ctx || !canvas) return;
		const rect = canvas.getBoundingClientRect();
		const w = Math.max(160, Math.floor(rect.width));
		const h = Math.max(260, Math.floor(rect.height));
		const dpr = Math.min(window.devicePixelRatio || 1, 2);

		if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
			canvas.width = Math.floor(w * dpr);
			canvas.height = Math.floor(h * dpr);
		}

		ctx.save();
		ctx.scale(dpr, dpr);

		const clip = CLIPS[clipIdx % CLIPS.length].id;
		if (clip === 'soap') {
			drawSoap(ctx, w, h);
		} else if (clip === 'popit') {
			drawPopit(ctx, w, h);
		} else {
			drawSlime(ctx, w, h, t);
		}

		// Subtle ASMR waveform bars at bottom of video
		const barCount = 16;
		const barW = (w - 44) / barCount;
		ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
		for (let i = 0; i < barCount; i++) {
			const amp =
				4 +
				Math.abs(Math.sin(t * 5.2 + i * 0.65)) * (10 + beatPulse * 8) *
					(0.45 + 0.55 * Math.sin((i / (barCount - 1)) * Math.PI));
			ctx.beginPath();
			ctx.roundRect(22 + i * barW + 1.5, h - 26 - amp, Math.max(2, barW - 3), amp, 2);
			ctx.fill();
		}

		ctx.restore();
	}

	onMount(() => {
		ctx = canvas.getContext('2d');
		resetPopGrid();

		let lastTime = performance.now() / 1000;
		function loop(nowMs: number) {
			rafId = requestAnimationFrame(loop);
			const nowSec = nowMs / 1000;
			let dt = nowSec - lastTime;
			lastTime = nowSec;
			if (dt > 0.08) dt = 0.08;

			const rect = canvas.getBoundingClientRect();
			const w = Math.max(160, rect.width);
			const h = Math.max(260, rect.height);

			const clip = CLIPS[clipIdx % CLIPS.length].id;
			if (clip === 'soap') updateSoap(dt, w, h);
			else if (clip === 'popit') updatePopit(dt);
			else updateSlime(dt, w, h);

			autoCycleTimer -= dt;
			if (autoCycleTimer <= 0) {
				switchNextClip(false);
			}

			captionTimer -= dt;
			if (captionTimer <= 0) {
				captionTimer = 4.6 + Math.random() * 3.2;
				triggerWhisper();
			}

			renderScene(nowSec);
		}
		rafId = requestAnimationFrame(loop);
	});

	onDestroy(() => {
		if (rafId) cancelAnimationFrame(rafId);
	});
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
	class="asmr-dock side-{side}"
	class:turbo={isFinalMinute}
	style="--asmr-accent: {accentColor};"
	onclick={handlePanelClick}
	title="Klikni pro další ASMR video!"
>
	<div class="phone-bezel">
		<div class="phone-topbar">
			<span class="asmr-badge">
				<span class="asmr-dot"></span>
				🎧 ASMR
			</span>
			{#if onDismiss}
				<button
					class="dismiss-btn"
					onclick={(e) => {
						e.stopPropagation();
						onDismiss();
					}}
					title="Skrýt ASMR video"
				>
					✕
				</button>
			{/if}
		</div>

		<div class="clip-pill">{currentClip.label}</div>

		{#if whisperCaption}
			{#key whisperCaption.key}
				<div class="whisper-caption">{whisperCaption.text}</div>
			{/key}
		{/if}

		<canvas bind:this={canvas}></canvas>

		<div class="tap-hint">KLIK = DALŠÍ ASMR ✨</div>
	</div>
</aside>

<style lang="scss">
	.asmr-dock {
		position: absolute;
		top: 50%;
		z-index: 18;
		width: clamp(190px, 16.5vw, 255px);
		aspect-ratio: 9 / 16;
		max-height: 76vh;
		cursor: pointer;
		pointer-events: auto;
		transform: translateY(-50%);

		&.side-right {
			right: clamp(14px, 2vw, 32px);
			animation: asmr-slide-right 0.6s cubic-bezier(0.2, 1.2, 0.35, 1) forwards;
		}

		&.side-left {
			left: clamp(14px, 2vw, 32px);
			animation: asmr-slide-left 0.6s cubic-bezier(0.2, 1.2, 0.35, 1) forwards;
		}

		&.turbo .phone-bezel {
			box-shadow:
				0 16px 46px rgba(0, 0, 0, 0.72),
				0 0 36px color-mix(in srgb, var(--asmr-accent) 70%, transparent);
		}
	}

	@keyframes asmr-slide-right {
		0% {
			opacity: 0;
			transform: translateY(-50%) translateX(130%) rotate(7deg) scale(0.88);
		}
		100% {
			opacity: 1;
			transform: translateY(-50%) translateX(0) rotate(0deg) scale(1);
		}
	}

	@keyframes asmr-slide-left {
		0% {
			opacity: 0;
			transform: translateY(-50%) translateX(-130%) rotate(-7deg) scale(0.88);
		}
		100% {
			opacity: 1;
			transform: translateY(-50%) translateX(0) rotate(0deg) scale(1);
		}
	}

	.phone-bezel {
		position: relative;
		width: 100%;
		height: 100%;
		border-radius: 24px;
		overflow: hidden;
		background: #14082c;
		border: 3px dashed color-mix(in srgb, var(--asmr-accent) 75%, #38bdf8 25%);
		box-shadow:
			0 16px 44px rgba(0, 0, 0, 0.68),
			0 0 26px color-mix(in srgb, var(--asmr-accent) 40%, transparent);
		transition:
			border-color 0.25s ease,
			box-shadow 0.25s ease,
			transform 0.18s ease;

		&:hover {
			transform: scale(1.025);
		}

		canvas {
			position: absolute;
			inset: 0;
			width: 100%;
			height: 100%;
			display: block;
		}
	}

	.phone-topbar {
		position: absolute;
		top: 8px;
		left: 8px;
		right: 8px;
		z-index: 5;
		display: flex;
		align-items: center;
		justify-content: space-between;
		pointer-events: none;
	}

	.asmr-badge {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 3px 8px;
		border-radius: 999px;
		font-family: 'Fredoka', sans-serif;
		font-size: 10.5px;
		font-weight: 700;
		letter-spacing: 0.9px;
		color: #fff;
		background: rgba(12, 4, 30, 0.72);
		backdrop-filter: blur(6px);
		border: 1px solid rgba(255, 255, 255, 0.2);

		.asmr-dot {
			width: 7px;
			height: 7px;
			border-radius: 50%;
			background: #38bdf8;
			box-shadow: 0 0 8px #38bdf8;
			animation: asmr-pulse 1.3s ease-in-out infinite alternate;
		}
	}

	@keyframes asmr-pulse {
		from {
			opacity: 0.45;
			transform: scale(0.85);
		}
		to {
			opacity: 1;
			transform: scale(1.2);
		}
	}

	.dismiss-btn {
		all: unset;
		pointer-events: auto;
		cursor: pointer;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 11px;
		color: #fff;
		background: rgba(12, 4, 30, 0.65);
		border: 1px solid rgba(255, 255, 255, 0.22);
		opacity: 0.45;
		transition:
			opacity 0.2s ease,
			background 0.2s ease;

		&:hover {
			opacity: 1;
			background: #eb0072;
		}
	}

	.clip-pill {
		position: absolute;
		top: 34px;
		left: 50%;
		transform: translateX(-50%);
		z-index: 4;
		padding: 2px 9px;
		border-radius: 8px;
		font-family: 'Fredoka', sans-serif;
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.5px;
		color: #f8f7ff;
		background: rgba(10, 4, 26, 0.64);
		backdrop-filter: blur(5px);
		white-space: nowrap;
		pointer-events: none;
	}

	.whisper-caption {
		position: absolute;
		top: 22%;
		left: 8px;
		right: 8px;
		z-index: 4;
		text-align: center;
		font-family: 'Fredoka', sans-serif;
		font-weight: 600;
		font-size: 15px;
		color: #e0f2fe;
		text-shadow:
			0 2px 10px rgba(0, 0, 0, 0.85),
			0 0 14px rgba(56, 189, 248, 0.75);
		pointer-events: none;
		animation: whisper-float 2.4s ease-out forwards;
	}

	@keyframes whisper-float {
		0% {
			opacity: 0;
			transform: translateY(10px) scale(0.88);
		}
		20% {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
		80% {
			opacity: 0.95;
			transform: translateY(-6px) scale(1);
		}
		100% {
			opacity: 0;
			transform: translateY(-16px) scale(0.95);
		}
	}

	.tap-hint {
		position: absolute;
		bottom: 7px;
		left: 50%;
		transform: translateX(-50%);
		z-index: 4;
		padding: 2px 8px;
		border-radius: 999px;
		font-family: 'Lexend', sans-serif;
		font-size: 9.5px;
		font-weight: 600;
		letter-spacing: 0.8px;
		color: rgba(255, 255, 255, 0.78);
		background: rgba(12, 4, 30, 0.58);
		pointer-events: none;
		white-space: nowrap;
	}

	@media (max-width: 900px) {
		.asmr-dock {
			width: 148px;
			max-height: 54vh;
		}
	}
</style>
