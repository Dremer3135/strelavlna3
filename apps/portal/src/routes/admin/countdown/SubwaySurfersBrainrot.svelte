<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { BRAND_COLORS, sfx } from './sfx';

	type Side = 'left' | 'right';
	type StuntType = 'hoverboard' | 'roof' | 'near-miss' | 'jetpack';

	type Props = {
		side?: Side;
		beatPulse?: number;
		isFinalMinute?: boolean;
		isFinalTen?: boolean;
		meimeiActive?: boolean;
		meimeiAvatarUrl?: string;
		accentColor?: string;
		onCoinMilestone?: (payload: { coins: number; combo: number; side: Side }) => void;
		onStunt?: (payload: { type: StuntType; label: string; side: Side }) => void;
		onDismiss?: () => void;
	};

	let {
		side = 'right',
		beatPulse = 0,
		isFinalMinute = false,
		isFinalTen = false,
		meimeiActive = true,
		meimeiAvatarUrl = '',
		accentColor = BRAND_COLORS[0],
		onCoinMilestone,
		onStunt,
		onDismiss
	}: Props = $props();

	let canvas: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D | null = null;
	let rafId = 0;

	// HUD reactive state
	let score = $state(12400);
	let coins = $state(0);
	let multiplier = $state(30);
	let activePowerup = $state<'none' | 'hoverboard' | 'jetpack'>('none');
	let brainrotCaption = $state<{ text: string; key: number } | null>(null);

	const BRAINROT_CAPTIONS = [
		'LOCK IN! 🧠🔥',
		'WAIT FOR IT... 👀',
		'NO WAY 💀',
		'SPOČÍTEJ TO! 📐',
		'DOPAMINE +100 ⚡',
		'SUBWAY MEIMEI 🐆',
		'PART 2?! 😱',
		'STAY FOCUSED! 🎯',
		'GG EZ 🏆',
		'MAX AURA ✨'
	] as const;

	const TRAIN_PALETTES = [
		{ body: '#d9264c', roof: '#ff6685', side: '#8f1230', stripe: '#EBAD00' },
		{ body: '#1f7ae0', roof: '#5ca9ff', side: '#10498f', stripe: '#EB6E00' },
		{ body: '#8b2be2', roof: '#b975ff', side: '#52148f', stripe: '#EBAD00' },
		{ body: '#16a36b', roof: '#4ade9c', side: '#0d6340', stripe: '#EB0072' },
		{ body: '#e06614', roof: '#ff9d52', side: '#943c05', stripe: '#9500EB' }
	] as const;

	type ObstacleKind = 'train' | 'barrier_low' | 'barrier_high';

	type Obstacle = {
		lane: -1 | 0 | 1;
		kind: ObstacleKind;
		z: number; // front Z
		length: number;
		hasRamp: boolean;
		paletteIdx: number;
		nearMissTriggered?: boolean;
		roofTriggered?: boolean;
	};

	type Coin = {
		lane: -1 | 0 | 1;
		y: number;
		z: number;
		collected: boolean;
	};

	type Spark = {
		x: number;
		y: number;
		vx: number;
		vy: number;
		life: number;
		maxLife: number;
		color: string;
		size: number;
	};

	type Building = {
		side: -1 | 1;
		z: number;
		width: number;
		height: number;
		color: string;
	};

	const Z_FAR = 112;
	const TRAIN_H = 1.65;
	const GRAVITY = 26;
	const JUMP_VEL = 10.6;

	// Preloaded Meimei head image for runner
	let meimeiImg: HTMLImageElement | null = null;
	let meimeiImgReady = false;

	// Simulation state
	let worldDist = 0;
	let playerLane: -1 | 0 | 1 = 0;
	let playerX = 0;
	let playerY = 0;
	let playerVy = 0;
	let rollTimer = 0;
	let hoverboardTimer = 0;
	let jetpackTimer = 0;
	let laneSwitchCooldown = 0;
	let coinCombo = 0;
	let coinComboResetTimer = 0;
	let runCycle = 0;
	let spawnTimer = 0;
	let captionTimer = 3.2;
	let autoStuntTimer = 11;
	let hudSyncTimer = 0;
	let localScore = 12400;
	let localCoins = 0;

	let obstacles: Obstacle[] = [];
	let coinList: Coin[] = [];
	let sparks: Spark[] = [];
	let buildings: Building[] = [];

	function triggerCaption(text?: string) {
		const chosen = text ?? BRAINROT_CAPTIONS[Math.floor(Math.random() * BRAINROT_CAPTIONS.length)];
		brainrotCaption = { text: chosen, key: Date.now() + Math.random() };
	}

	function activateHoverboard(fromClick = false) {
		hoverboardTimer = 7.5;
		activePowerup = 'hoverboard';
		sfx.playSurfBoost();
		triggerCaption(fromClick ? 'HOVERBOARD TURBO! 🛹🔥' : 'HOVERBOARD! 🛹⚡');
		onStunt?.({
			type: 'hoverboard',
			label: '🛹 HOVERBOARD BOOST!',
			side
		});
	}

	function activateJetpack(fromClick = false) {
		jetpackTimer = 5.5;
		hoverboardTimer = 0;
		activePowerup = 'jetpack';
		playerVy = 0;
		sfx.playSurfBoost();
		triggerCaption(fromClick ? 'JETPACK OVERDRIVE! 🚀' : 'SKY COINS! 🚀🪙');

		// Spawn a juicy sky coin ribbon!
		const targetLane = (Math.floor(Math.random() * 3) - 1) as -1 | 0 | 1;
		for (let i = 0; i < 12; i++) {
			coinList.push({
				lane: targetLane,
				y: 3.15 + Math.sin(i * 0.45) * 0.25,
				z: 18 + i * 3.8,
				collected: false
			});
		}

		onStunt?.({
			type: 'jetpack',
			label: '🚀 SUBWAY JETPACK!',
			side
		});
	}

	function handlePanelClick(e: MouseEvent) {
		e.stopPropagation();
		if (jetpackTimer <= 0 && Math.random() < 0.45) {
			activateJetpack(true);
		} else {
			activateHoverboard(true);
		}
	}

	function spawnWave(baseZ: number) {
		const pattern = Math.random();
		const lanes: (-1 | 0 | 1)[] = [-1, 0, 1];

		if (pattern < 0.42) {
			// Two trains blocking 2 lanes, one open lane (or one train with a ramp!)
			const openLane = lanes[Math.floor(Math.random() * 3)];
			for (const lane of lanes) {
				if (lane === openLane) {
					// Coin trail in open lane
					for (let i = 0; i < 5; i++) {
						coinList.push({ lane, y: 0.45, z: baseZ + i * 3.1, collected: false });
					}
				} else {
					const hasRamp = Math.random() < 0.35;
					const len = 14 + Math.random() * 8;
					obstacles.push({
						lane,
						kind: 'train',
						z: baseZ,
						length: len,
						hasRamp,
						paletteIdx: Math.floor(Math.random() * TRAIN_PALETTES.length)
					});
					if (hasRamp) {
						for (let i = 0; i < 4; i++) {
							coinList.push({
								lane,
								y: TRAIN_H + 0.55,
								z: baseZ + 4 + i * 3.0,
								collected: false
							});
						}
					}
				}
			}
		} else if (pattern < 0.72) {
			// 1 train + 1 low barrier + 1 high barrier
			const shuffled = [...lanes].sort(() => Math.random() - 0.5);
			const trainLen = 15 + Math.random() * 6;
			const hasRamp = Math.random() < 0.45;
			obstacles.push({
				lane: shuffled[0],
				kind: 'train',
				z: baseZ,
				length: trainLen,
				hasRamp,
				paletteIdx: Math.floor(Math.random() * TRAIN_PALETTES.length)
			});
			obstacles.push({
				lane: shuffled[1],
				kind: 'barrier_low',
				z: baseZ + 3,
				length: 1.5,
				hasRamp: false,
				paletteIdx: 0
			});
			// Jump coin arc over low barrier
			for (let i = -2; i <= 2; i++) {
				const arcH = 0.45 + (1 - (i * i) / 5) * 1.45;
				coinList.push({
					lane: shuffled[1],
					y: arcH,
					z: baseZ + 3 + i * 2.1,
					collected: false
				});
			}
			obstacles.push({
				lane: shuffled[2],
				kind: 'barrier_high',
				z: baseZ + 6,
				length: 1.5,
				hasRamp: false,
				paletteIdx: 1
			});
			coinList.push({ lane: shuffled[2], y: 0.4, z: baseZ + 6, collected: false });
		} else {
			// Single center/side train + staggered barriers + diagonal coin line
			const trainLane = lanes[Math.floor(Math.random() * 3)];
			obstacles.push({
				lane: trainLane,
				kind: 'train',
				z: baseZ,
				length: 18,
				hasRamp: true,
				paletteIdx: Math.floor(Math.random() * TRAIN_PALETTES.length)
			});
			for (let i = 0; i < 5; i++) {
				coinList.push({
					lane: trainLane,
					y: TRAIN_H + 0.55,
					z: baseZ + 3.5 + i * 2.8,
					collected: false
				});
			}
			const otherLanes = lanes.filter((l) => l !== trainLane);
			obstacles.push({
				lane: otherLanes[0],
				kind: Math.random() < 0.5 ? 'barrier_low' : 'barrier_high',
				z: baseZ + 2,
				length: 1.5,
				hasRamp: false,
				paletteIdx: 2
			});
			for (let i = 0; i < 4; i++) {
				coinList.push({
					lane: otherLanes[1],
					y: 0.45,
					z: baseZ + i * 3.0,
					collected: false
				});
			}
		}
	}

	function initWorld() {
		obstacles = [];
		coinList = [];
		sparks = [];
		buildings = [];

		for (let z = 24; z <= Z_FAR; z += 24) {
			spawnWave(z);
		}
		for (let z = 10; z <= Z_FAR; z += 14) {
			for (const s of [-1, 1] as const) {
				buildings.push({
					side: s,
					z: z + Math.random() * 6,
					width: 3 + Math.random() * 2.5,
					height: 4.5 + Math.random() * 6.5,
					color: Math.random() < 0.5 ? '#1b1140' : '#261454'
				});
			}
		}
	}

	function evaluateLaneDanger(lane: -1 | 0 | 1): number {
		let scoreVal = 0;
		for (const obs of obstacles) {
			if (obs.lane !== lane) continue;
			const front = obs.z;
			const back = obs.z + obs.length;
			if (back < -0.5 || front > 20) continue;

			if (obs.kind === 'train') {
				if (playerY >= TRAIN_H - 0.2) {
					// Already on roof height — safe and fun!
					scoreVal -= 10;
				} else if (obs.hasRamp && front > 2.5) {
					// Can run up ramp!
					scoreVal -= 14;
				} else if (front < 14) {
					scoreVal += front < 6 ? 1000 : 300;
				}
			} else if (obs.kind === 'barrier_low' && front > -0.5 && front < 9) {
				scoreVal += 15; // Jumpable, small penalty
			} else if (obs.kind === 'barrier_high' && front > -0.5 && front < 9) {
				scoreVal += 15; // Rollable, small penalty
			}
		}

		// Bonus for coins in lane
		for (const c of coinList) {
			if (!c.collected && c.lane === lane && c.z > 1 && c.z < 24) {
				scoreVal -= 6;
			}
		}
		return scoreVal;
	}

	function updateAI(dt: number) {
		laneSwitchCooldown = Math.max(0, laneSwitchCooldown - dt);

		if (jetpackTimer > 0) {
			// Seek sky coins
			if (laneSwitchCooldown <= 0) {
				let bestLane = playerLane;
				let bestCount = -1;
				for (const lane of [-1, 0, 1] as const) {
					let cnt = 0;
					for (const c of coinList) {
						if (!c.collected && c.lane === lane && c.z > 1 && c.z < 26 && c.y > 2) cnt++;
					}
					if (cnt > bestCount) {
						bestCount = cnt;
						bestLane = lane;
					}
				}
				if (bestLane !== playerLane) {
					playerLane = bestLane;
					laneSwitchCooldown = 0.25;
				}
			}
			return;
		}

		// Check immediate obstacle in current lane
		for (const obs of obstacles) {
			if (obs.lane !== playerLane) continue;
			if (obs.kind === 'barrier_low' && obs.z > 0.6 && obs.z < 6.8 && playerY <= 0.15) {
				playerVy = JUMP_VEL;
				rollTimer = 0;
			} else if (obs.kind === 'barrier_high' && obs.z > 0.4 && obs.z < 6.8 && playerY <= 0.3) {
				rollTimer = 0.52;
			} else if (obs.kind === 'train' && obs.hasRamp && obs.z > -1 && obs.z < 4.5 && playerY < TRAIN_H) {
				// Smoothly climb ramp onto train roof
				const rampProgress = Math.max(0, Math.min(1, (4.5 - obs.z) / 4.5));
				playerY = Math.max(playerY, rampProgress * TRAIN_H);
				playerVy = 0;
				if (!obs.roofTriggered && rampProgress > 0.7) {
					obs.roofTriggered = true;
					onStunt?.({
						type: 'roof',
						label: '🚇 TRAIN ROOF SURF!',
						side
					});
				}
			}
		}

		// Decide lane switches
		if (laneSwitchCooldown <= 0) {
			const currentDanger = evaluateLaneDanger(playerLane);
			if (currentDanger > 40) {
				// Must dodge!
				const candidates: (-1 | 0 | 1)[] =
					playerLane === 0 ? [-1, 1] : [0, (playerLane * -1) as -1 | 1];
				let bestLane = playerLane;
				let bestScore = currentDanger;
				for (const cand of candidates) {
					const s = evaluateLaneDanger(cand);
					if (s < bestScore) {
						bestScore = s;
						bestLane = cand;
					}
				}
				if (bestLane !== playerLane) {
					// Check if it was a dramatic near-miss!
					for (const obs of obstacles) {
						if (
							obs.lane === playerLane &&
							obs.kind === 'train' &&
							!obs.nearMissTriggered &&
							obs.z > 0.2 &&
							obs.z < 6.5
						) {
							obs.nearMissTriggered = true;
							onStunt?.({
								type: 'near-miss',
								label: '⚡ CLOSE CALL!',
								side
							});
						}
					}
					playerLane = bestLane;
					laneSwitchCooldown = 0.22;
				}
			} else if (Math.random() < dt * 1.4) {
				// Opportunistically grab coins in adjacent lane if safe
				const neighbors: (-1 | 0 | 1)[] = playerLane === 0 ? [-1, 1] : [0];
				for (const n of neighbors) {
					if (evaluateLaneDanger(n) < currentDanger - 12) {
						playerLane = n;
						laneSwitchCooldown = 0.42;
						break;
					}
				}
			}
		}
	}

	function updateGame(dt: number, w: number, h: number) {
		const baseSpeed = isFinalTen ? 46 : isFinalMinute ? 38 : 30;
		const speed = baseSpeed * (jetpackTimer > 0 ? 1.4 : hoverboardTimer > 0 ? 1.18 : 1) + beatPulse * 3.5;

		worldDist += speed * dt;
		runCycle += dt * (speed * 0.45);
		localScore += speed * dt * (multiplier * 0.45);

		if (hoverboardTimer > 0) {
			hoverboardTimer -= dt;
			if (hoverboardTimer <= 0) {
				hoverboardTimer = 0;
				if (jetpackTimer <= 0) activePowerup = 'none';
			}
		}
		if (jetpackTimer > 0) {
			jetpackTimer -= dt;
			playerY += (3.15 - playerY) * Math.min(1, dt * 8);
			playerVy = 0;
			if (jetpackTimer <= 0) {
				jetpackTimer = 0;
				activePowerup = hoverboardTimer > 0 ? 'hoverboard' : 'none';
			}
		}

		if (rollTimer > 0) {
			rollTimer = Math.max(0, rollTimer - dt);
		}

		updateAI(dt);

		// Smooth lane interpolation
		playerX += (playerLane - playerX) * Math.min(1, dt * 15);

		// Support height (ground or train roof)
		let supportY = 0;
		for (const obs of obstacles) {
			if (obs.kind !== 'train') continue;
			if (Math.abs(obs.lane - playerX) < 0.48 && obs.z <= 1.2 && obs.z + obs.length >= -0.8) {
				if (playerY >= TRAIN_H - 0.35 || obs.hasRamp) {
					supportY = Math.max(supportY, TRAIN_H);
				}
			}
		}

		if (jetpackTimer <= 0) {
			playerVy -= GRAVITY * dt;
			playerY += playerVy * dt;
			if (playerY <= supportY) {
				playerY = supportY;
				playerVy = 0;
			}
		}

		// Move obstacles
		const nextObs: Obstacle[] = [];
		for (const obs of obstacles) {
			obs.z -= speed * dt;
			if (obs.z + obs.length > -6) {
				nextObs.push(obs);
			}
		}
		obstacles = nextObs;

		// Move buildings
		for (const b of buildings) {
			b.z -= speed * dt;
			if (b.z < -8) {
				b.z += Z_FAR + 14;
				b.height = 4.5 + Math.random() * 6.5;
			}
		}

		// Spawn new waves
		spawnTimer -= speed * dt;
		if (spawnTimer <= 0) {
			spawnTimer = 21 + Math.random() * 7;
			spawnWave(Z_FAR);
		}

		// Move & collect coins
		coinComboResetTimer = Math.max(0, coinComboResetTimer - dt);
		if (coinComboResetTimer <= 0) coinCombo = 0;

		const nextCoins: Coin[] = [];
		for (const c of coinList) {
			c.z -= speed * dt;
			if (!c.collected && Math.abs(c.z) < 2.1 && Math.abs(c.lane - playerX) < 0.65 && Math.abs(c.y - (playerY + 0.65)) < 1.35) {
				c.collected = true;
				localCoins += 1;
				coinCombo += 1;
				coinComboResetTimer = 1.6;
				localScore += 35 * multiplier;
				sfx.playCoin(coinCombo);

				// Local gold coin sparkle
				const px = w * 0.5 + playerX * (w * 0.22);
				const py = h * 0.78 - playerY * (h * 0.08);
				for (let k = 0; k < 6; k++) {
					const a = (k / 6) * Math.PI * 2 + Math.random() * 0.4;
					const sp = 55 + Math.random() * 75;
					sparks.push({
						x: px,
						y: py,
						vx: Math.cos(a) * sp,
						vy: Math.sin(a) * sp - 35,
						life: 0.42,
						maxLife: 0.42,
						color: k % 2 === 0 ? '#ffd84d' : BRAND_COLORS[k % 4],
						size: 4 + Math.random() * 3
					});
				}

				if (localCoins % 12 === 0) {
					onCoinMilestone?.({ coins: localCoins, combo: coinCombo, side });
				}
			}
			if (!c.collected && c.z > -4) {
				nextCoins.push(c);
			}
		}
		coinList = nextCoins;

		// Hoverboard / Jetpack exhaust particles
		if (activePowerup !== 'none' && Math.random() < 0.65) {
			const px = w * 0.5 + playerX * (w * 0.22);
			const py = h * 0.8 - playerY * (h * 0.08);
			sparks.push({
				x: px + (Math.random() - 0.5) * 16,
				y: py + 6,
				vx: (Math.random() - 0.5) * 35,
				vy: 60 + Math.random() * 70,
				life: 0.35,
				maxLife: 0.35,
				color: BRAND_COLORS[Math.floor(Math.random() * 4)],
				size: 5 + Math.random() * 3
			});
		}

		// Update sparks
		const nextSparks: Spark[] = [];
		for (const sp of sparks) {
			sp.x += sp.vx * dt;
			sp.y += sp.vy * dt;
			sp.vy += 180 * dt;
			sp.life -= dt;
			if (sp.life > 0) nextSparks.push(sp);
		}
		sparks = nextSparks;

		// Periodic brainrot captions & auto powerups
		captionTimer -= dt;
		if (captionTimer <= 0) {
			captionTimer = isFinalMinute ? 3.5 + Math.random() * 2.5 : 5.5 + Math.random() * 4.5;
			triggerCaption();
		}

		autoStuntTimer -= dt;
		if (autoStuntTimer <= 0) {
			autoStuntTimer = 14 + Math.random() * 8;
			if (activePowerup === 'none') {
				if (Math.random() < 0.38) {
					activateJetpack(false);
				} else {
					activateHoverboard(false);
				}
			}
		}

		// Throttled reactive HUD updates (~12Hz)
		hudSyncTimer -= dt;
		if (hudSyncTimer <= 0) {
			hudSyncTimer = 0.08;
			score = Math.floor(localScore);
			coins = localCoins;
			multiplier = isFinalTen ? 99 : isFinalMinute ? 60 : 30;
		}
	}

	function renderGame() {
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

		const horizonY = h * 0.28;
		const camY = 2.65 + playerY * 0.36;
		const camX = playerX * 0.32;
		const focal = w * 0.96;

		function proj(laneX: number, worldY: number, z: number) {
			const depth = Math.max(0.85, z + 3.5);
			const scale = focal / depth;
			return {
				x: w * 0.5 + (laneX - camX) * 1.42 * scale,
				y: horizonY + (camY - worldY) * scale * 0.56,
				scale
			};
		}

		// 1. Vibrant Subway Surfers + StřelaVlna Sunset/Neon Sky
		const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 18);
		skyGrad.addColorStop(0, '#1e0b5e');
		skyGrad.addColorStop(0.55, '#5918a8');
		skyGrad.addColorStop(1, '#ff6d70');
		ctx.fillStyle = skyGrad;
		ctx.fillRect(0, 0, w, horizonY + 20);

		// Glowing sunset sun on horizon
		const sunPulse = 1 + beatPulse * 0.14;
		const sunGrad = ctx.createRadialGradient(w * 0.5, horizonY - 6, 4, w * 0.5, horizonY - 6, w * 0.36 * sunPulse);
		sunGrad.addColorStop(0, 'rgba(255, 232, 117, 0.92)');
		sunGrad.addColorStop(0.45, 'rgba(235, 110, 0, 0.45)');
		sunGrad.addColorStop(1, 'rgba(235, 0, 114, 0)');
		ctx.fillStyle = sunGrad;
		ctx.fillRect(0, 0, w, horizonY + 30);

		// Drifting stylized clouds
		const t = performance.now() / 1000;
		ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
		for (let i = 0; i < 4; i++) {
			const cx = ((i * 85 + t * (9 + i * 3)) % (w + 90)) - 45;
			const cy = 28 + (i % 3) * 24;
			ctx.beginPath();
			ctx.roundRect(cx, cy, 52 + (i % 2) * 18, 12, 6);
			ctx.fill();
		}

		// Distant city skyline silhouette
		ctx.fillStyle = '#180a3d';
		for (let i = 0; i < 11; i++) {
			const bw = w / 10;
			const bh = 16 + ((i * 29) % 34);
			ctx.fillRect(i * (bw * 0.94), horizonY - bh + 2, bw * 0.82, bh);
		}

		// 2. Ground & Railway Ballast
		const groundGrad = ctx.createLinearGradient(0, horizonY, 0, h);
		groundGrad.addColorStop(0, '#3a2459');
		groundGrad.addColorStop(0.25, '#59424f');
		groundGrad.addColorStop(1, '#2d2236');
		ctx.fillStyle = groundGrad;
		ctx.fillRect(0, horizonY, w, h - horizonY);

		// Side subway walls
		for (const s of [-1, 1] as const) {
			const farBot = proj(s * 1.95, 0, Z_FAR);
			const nearBot = proj(s * 1.95, 0, -2.2);
			const farTop = proj(s * 1.95, 1.25, Z_FAR);
			const nearTop = proj(s * 1.95, 1.25, -2.2);

			ctx.fillStyle = s === -1 ? '#291547' : '#21103b';
			ctx.beginPath();
			ctx.moveTo(farBot.x, farBot.y);
			ctx.lineTo(nearBot.x, nearBot.y);
			ctx.lineTo(nearTop.x, nearTop.y);
			ctx.lineTo(farTop.x, farTop.y);
			ctx.closePath();
			ctx.fill();

			// Neon accent stripe on wall
			ctx.strokeStyle = accentColor;
			ctx.globalAlpha = 0.55 + beatPulse * 0.3;
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.moveTo(farTop.x, farTop.y);
			ctx.lineTo(nearTop.x, nearTop.y);
			ctx.stroke();
			ctx.globalAlpha = 1;
		}

		// 3. 3-Lane Railway Tracks (Wooden Sleepers + Steel Rails)
		const tieSpacing = 2.6;
		const tieOffset = worldDist % tieSpacing;
		for (let z = Z_FAR; z >= -2; z -= tieSpacing) {
			const tz = z - tieOffset;
			if (tz < -2.2) continue;
			const alpha = Math.max(0.15, Math.min(1, (Z_FAR - tz) / 28));
			ctx.fillStyle = `rgba(110, 74, 58, ${alpha * 0.85})`;
			for (const lane of [-1, 0, 1] as const) {
				const pL = proj(lane - 0.36, 0, tz);
				const pR = proj(lane + 0.36, 0, tz);
				const thickness = Math.max(1.2, pL.scale * 0.085);
				ctx.fillRect(pL.x, pL.y - thickness * 0.5, pR.x - pL.x, thickness);
			}
		}

		// Steel rails
		for (const lane of [-1, 0, 1] as const) {
			for (const railOff of [-0.26, 0.26]) {
				const pFar = proj(lane + railOff, 0.02, Z_FAR);
				const pNear = proj(lane + railOff, 0.02, -2.2);
				ctx.strokeStyle = '#d4d8eb';
				ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.moveTo(pFar.x, pFar.y);
				ctx.lineTo(pNear.x, pNear.y);
				ctx.stroke();
			}
		}

		// Side buildings rushing past outside tracks
		const sortedBuildings = [...buildings].sort((a, b) => b.z - a.z);
		for (const b of sortedBuildings) {
			if (b.z < 0 || b.z > Z_FAR) continue;
			const p = proj(b.side * 3.1, 0, b.z);
			const pTop = proj(b.side * 3.1, b.height, b.z);
			const bw = b.width * p.scale * 0.45;
			const bh = p.y - pTop.y;
			const bx = b.side === -1 ? p.x - bw : p.x;
			ctx.fillStyle = b.color;
			ctx.globalAlpha = Math.min(0.85, (Z_FAR - b.z) / 30);
			ctx.fillRect(bx, pTop.y, bw, bh);
			ctx.globalAlpha = 1;
		}

		// Overhead subway gantry arches
		const archSpacing = 28;
		const archOffset = worldDist % archSpacing;
		for (let z = Z_FAR; z > 0; z -= archSpacing) {
			const az = z - archOffset;
			if (az < 0.5) continue;
			const pL0 = proj(-1.95, 0, az);
			const pL1 = proj(-1.95, 3.6, az);
			const pR1 = proj(1.95, 3.6, az);
			const pR0 = proj(1.95, 0, az);
			ctx.strokeStyle = 'rgba(215, 200, 255, 0.25)';
			ctx.lineWidth = Math.max(1.5, pL0.scale * 0.07);
			ctx.beginPath();
			ctx.moveTo(pL0.x, pL0.y);
			ctx.lineTo(pL1.x, pL1.y);
			ctx.lineTo(pR1.x, pR1.y);
			ctx.lineTo(pR0.x, pR0.y);
			ctx.stroke();
		}

		// 4. Depth-Sorted Obstacles & Coins (Back-to-Front!)
		type DrawItem = { z: number; draw: () => void };
		const drawItems: DrawItem[] = [];

		for (const obs of obstacles) {
			if (obs.z > Z_FAR || obs.z + obs.length < -3) continue;
			drawItems.push({
				z: obs.z + obs.length * 0.5,
				draw: () => {
					if (!ctx) return;
					if (obs.kind === 'train') {
						const pal = TRAIN_PALETTES[obs.paletteIdx % TRAIN_PALETTES.length];
						const zFront = Math.max(-2.2, obs.z);
						const zBack = Math.min(Z_FAR, obs.z + obs.length);
						const halfW = 0.42;

						const fBL = proj(obs.lane - halfW, 0, zFront);
						const fBR = proj(obs.lane + halfW, 0, zFront);
						const fTL = proj(obs.lane - halfW, TRAIN_H, zFront);
						const fTR = proj(obs.lane + halfW, TRAIN_H, zFront);

						const bBL = proj(obs.lane - halfW, 0, zBack);
						const bBR = proj(obs.lane + halfW, 0, zBack);
						const bTL = proj(obs.lane - halfW, TRAIN_H, zBack);
						const bTR = proj(obs.lane + halfW, TRAIN_H, zBack);

						// Visible side wall (facing camera)
						if (obs.lane < camX) {
							ctx.fillStyle = pal.side;
							ctx.beginPath();
							ctx.moveTo(fBR.x, fBR.y);
							ctx.lineTo(bBR.x, bBR.y);
							ctx.lineTo(bTR.x, bTR.y);
							ctx.lineTo(fTR.x, fTR.y);
							ctx.closePath();
							ctx.fill();
						} else if (obs.lane > camX) {
							ctx.fillStyle = pal.side;
							ctx.beginPath();
							ctx.moveTo(fBL.x, fBL.y);
							ctx.lineTo(bBL.x, bBL.y);
							ctx.lineTo(bTL.x, bTL.y);
							ctx.lineTo(fTL.x, fTL.y);
							ctx.closePath();
							ctx.fill();
						}

						// Roof
						ctx.fillStyle = pal.roof;
						ctx.beginPath();
						ctx.moveTo(fTL.x, fTL.y);
						ctx.lineTo(fTR.x, fTR.y);
						ctx.lineTo(bTR.x, bTR.y);
						ctx.lineTo(bTL.x, bTL.y);
						ctx.closePath();
						ctx.fill();

						// Front face (or ramp!)
						if (obs.hasRamp) {
							const rampFrontL = proj(obs.lane - halfW, 0, Math.max(-2.2, zFront - 3.6));
							const rampFrontR = proj(obs.lane + halfW, 0, Math.max(-2.2, zFront - 3.6));
							ctx.fillStyle = '#EBAD00';
							ctx.beginPath();
							ctx.moveTo(rampFrontL.x, rampFrontL.y);
							ctx.lineTo(rampFrontR.x, rampFrontR.y);
							ctx.lineTo(fTR.x, fTR.y);
							ctx.lineTo(fTL.x, fTL.y);
							ctx.closePath();
							ctx.fill();

							// Chevron arrows on ramp
							ctx.strokeStyle = '#1b0b38';
							ctx.lineWidth = Math.max(1.5, fBL.scale * 0.05);
							ctx.beginPath();
							ctx.moveTo((rampFrontL.x + fTL.x) * 0.5, (rampFrontL.y + fTL.y) * 0.5);
							ctx.lineTo((rampFrontR.x + fTR.x) * 0.5, (rampFrontR.y + fTR.y) * 0.5);
							ctx.stroke();
						} else {
							const fw = fBR.x - fBL.x;
							const fh = fBL.y - fTL.y;
							ctx.fillStyle = pal.body;
							ctx.fillRect(fBL.x, fTL.y, fw, fh);

							// Graffiti / brand stripe
							ctx.fillStyle = pal.stripe;
							ctx.fillRect(fBL.x, fTL.y + fh * 0.56, fw, fh * 0.14);

							// Windshield
							ctx.fillStyle = '#191333';
							ctx.fillRect(fBL.x + fw * 0.12, fTL.y + fh * 0.12, fw * 0.76, fh * 0.34);

							// Headlights
							ctx.fillStyle = '#fff394';
							const lr = Math.max(1.5, fw * 0.085);
							ctx.beginPath();
							ctx.arc(fBL.x + fw * 0.22, fTL.y + fh * 0.82, lr, 0, Math.PI * 2);
							ctx.arc(fBL.x + fw * 0.78, fTL.y + fh * 0.82, lr, 0, Math.PI * 2);
							ctx.fill();
						}
					} else if (obs.kind === 'barrier_low') {
						const pL = proj(obs.lane - 0.4, 0, obs.z);
						const pR = proj(obs.lane + 0.4, 0, obs.z);
						const pT = proj(obs.lane, 0.72, obs.z);
						const bw = pR.x - pL.x;
						const bh = pL.y - pT.y;

						// Legs
						ctx.fillStyle = '#9aa0b8';
						ctx.fillRect(pL.x + bw * 0.1, pT.y, bw * 0.08, bh);
						ctx.fillRect(pR.x - bw * 0.18, pT.y, bw * 0.08, bh);

						// Red/white striped top plank
						ctx.fillStyle = '#eb1c4e';
						ctx.fillRect(pL.x, pT.y, bw, bh * 0.45);
						ctx.fillStyle = '#ffffff';
						ctx.fillRect(pL.x + bw * 0.2, pT.y, bw * 0.2, bh * 0.45);
						ctx.fillRect(pL.x + bw * 0.6, pT.y, bw * 0.2, bh * 0.45);
					} else if (obs.kind === 'barrier_high') {
						const pL = proj(obs.lane - 0.42, 0, obs.z);
						const pR = proj(obs.lane + 0.42, 0, obs.z);
						const pTop = proj(obs.lane, 1.55, obs.z);
						const pMid = proj(obs.lane, 0.78, obs.z);
						const bw = pR.x - pL.x;

						// Tall legs
						ctx.fillStyle = '#b4bad4';
						ctx.fillRect(pL.x + bw * 0.08, pTop.y, bw * 0.09, pL.y - pTop.y);
						ctx.fillRect(pR.x - bw * 0.17, pTop.y, bw * 0.09, pL.y - pTop.y);

						// Overhead warning bar (roll under!)
						ctx.fillStyle = '#EB6E00';
						ctx.fillRect(pL.x, pTop.y, bw, pMid.y - pTop.y);
						ctx.fillStyle = '#fff';
						ctx.fillRect(pL.x + bw * 0.15, pTop.y + (pMid.y - pTop.y) * 0.35, bw * 0.7, (pMid.y - pTop.y) * 0.28);
					}
				}
			});
		}

		for (const c of coinList) {
			if (c.collected || c.z > Z_FAR || c.z < -2) continue;
			drawItems.push({
				z: c.z,
				draw: () => {
					if (!ctx) return;
					const bob = Math.sin(t * 7 + c.z * 0.5) * 0.08;
					const p = proj(c.lane, c.y + bob, c.z);
					const r = Math.max(2.5, p.scale * 0.16);
					const spinW = Math.max(0.28, Math.abs(Math.cos(t * 5.5 + c.z * 0.4)));

					ctx.save();
					ctx.translate(p.x, p.y);
					ctx.fillStyle = '#ffcf24';
					ctx.beginPath();
					ctx.ellipse(0, 0, r * spinW, r, 0, 0, Math.PI * 2);
					ctx.fill();

					ctx.strokeStyle = '#fff5b8';
					ctx.lineWidth = Math.max(1, r * 0.18);
					ctx.stroke();
					ctx.restore();
				}
			});
		}

		drawItems.sort((a, b) => b.z - a.z);
		for (const item of drawItems) item.draw();

		// 5. Runner Character (Stylized Subway Surfer / Meimei Surfer!)
		const pFeet = proj(playerX, playerY, 0);
		const pShadow = proj(playerX, playerY > TRAIN_H - 0.1 ? TRAIN_H : 0, 0);
		const charScale = pFeet.scale * 0.42;

		// Ground shadow
		ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
		ctx.beginPath();
		ctx.ellipse(
			pShadow.x,
			pShadow.y + 2,
			charScale * 0.52,
			charScale * 0.18,
			0,
			0,
			Math.PI * 2
		);
		ctx.fill();

		ctx.save();
		ctx.translate(pFeet.x, pFeet.y);
		const lean = (playerLane - playerX) * 0.42;
		ctx.rotate(lean);

		// Hoverboard under feet!
		if (hoverboardTimer > 0) {
			ctx.fillStyle = accentColor;
			ctx.beginPath();
			ctx.roundRect(-charScale * 0.58, -charScale * 0.12, charScale * 1.16, charScale * 0.24, charScale * 0.12);
			ctx.fill();
			ctx.strokeStyle = '#ffffff';
			ctx.lineWidth = 2;
			ctx.stroke();
		}

		const isRolling = rollTimer > 0;
		const stride = Math.sin(runCycle);
		const bobY = playerY > 0.05 ? 0 : Math.abs(Math.cos(runCycle)) * charScale * 0.14;
		ctx.translate(0, -bobY);

		if (isRolling) {
			ctx.scale(1.18, 0.56);
		}

		// Legs
		ctx.strokeStyle = '#1e293b';
		ctx.lineWidth = Math.max(3, charScale * 0.19);
		ctx.lineCap = 'round';
		ctx.beginPath();
		ctx.moveTo(-charScale * 0.16, -charScale * 0.45);
		ctx.lineTo(-charScale * 0.22, -charScale * 0.08 + stride * charScale * 0.16);
		ctx.moveTo(charScale * 0.16, -charScale * 0.45);
		ctx.lineTo(charScale * 0.22, -charScale * 0.08 - stride * charScale * 0.16);
		ctx.stroke();

		// Sneakers
		ctx.fillStyle = '#EB0072';
		ctx.beginPath();
		ctx.arc(-charScale * 0.22, -charScale * 0.04 + stride * charScale * 0.16, charScale * 0.13, 0, Math.PI * 2);
		ctx.arc(charScale * 0.22, -charScale * 0.04 - stride * charScale * 0.16, charScale * 0.13, 0, Math.PI * 2);
		ctx.fill();

		// Jetpack tanks if active
		if (jetpackTimer > 0) {
			ctx.fillStyle = '#EBAD00';
			ctx.beginPath();
			ctx.roundRect(-charScale * 0.42, -charScale * 1.12, charScale * 0.22, charScale * 0.56, 4);
			ctx.roundRect(charScale * 0.2, -charScale * 1.12, charScale * 0.22, charScale * 0.56, 4);
			ctx.fill();
		}

		// Hoodie Torso
		ctx.fillStyle = '#9500EB';
		ctx.beginPath();
		ctx.roundRect(-charScale * 0.34, -charScale * 1.15, charScale * 0.68, charScale * 0.72, charScale * 0.18);
		ctx.fill();

		// Backpack
		ctx.fillStyle = '#EB6E00';
		ctx.beginPath();
		ctx.roundRect(-charScale * 0.24, -charScale * 1.05, charScale * 0.48, charScale * 0.46, charScale * 0.12);
		ctx.fill();

		// Head (Meimei avatar if active, else classic red-cap surfer!)
		const headR = charScale * 0.34;
		const headY = -charScale * 1.42;
		if (meimeiActive && meimeiImgReady && meimeiImg) {
			ctx.save();
			ctx.beginPath();
			ctx.arc(0, headY, headR * 1.18, 0, Math.PI * 2);
			ctx.clip();
			ctx.drawImage(meimeiImg, -headR * 1.18, headY - headR * 1.18, headR * 2.36, headR * 2.36);
			ctx.restore();
			ctx.strokeStyle = '#EBAD00';
			ctx.lineWidth = 2.2;
			ctx.beginPath();
			ctx.arc(0, headY, headR * 1.18, 0, Math.PI * 2);
			ctx.stroke();
		} else {
			ctx.fillStyle = '#ffdbac';
			ctx.beginPath();
			ctx.arc(0, headY, headR, 0, Math.PI * 2);
			ctx.fill();
			// Classic Subway Surfers red baseball cap!
			ctx.fillStyle = '#eb1c4e';
			ctx.beginPath();
			ctx.arc(0, headY - headR * 0.15, headR * 1.06, Math.PI, Math.PI * 2);
			ctx.fill();
			ctx.fillRect(-headR * 1.05, headY - headR * 0.22, headR * 2.1, headR * 0.26);
		}

		ctx.restore();

		// 6. Sparks & Coin Pop Particles
		for (const sp of sparks) {
			ctx.save();
			ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
			ctx.fillStyle = sp.color;
			ctx.beginPath();
			ctx.roundRect(sp.x - sp.size / 2, sp.y - sp.size / 2, sp.size, sp.size, 2);
			ctx.fill();
			ctx.restore();
		}

		ctx.restore();
	}

	onMount(() => {
		ctx = canvas.getContext('2d');
		initWorld();

		if (meimeiAvatarUrl) {
			const img = new Image();
			img.onload = () => {
				meimeiImg = img;
				meimeiImgReady = true;
			};
			img.src = meimeiAvatarUrl;
		}

		let lastTime = performance.now() / 1000;
		function loop(nowMs: number) {
			rafId = requestAnimationFrame(loop);
			const nowSec = nowMs / 1000;
			let dt = nowSec - lastTime;
			lastTime = nowSec;
			if (dt > 0.08) dt = 0.08;

			const rect = canvas.getBoundingClientRect();
			updateGame(dt, Math.max(160, rect.width), Math.max(260, rect.height));
			renderGame();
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
	class="brainrot-dock side-{side}"
	class:turbo={isFinalMinute}
	style="--br-accent: {accentColor};"
	onclick={handlePanelClick}
	title="Klikni pro Hoverboard / Jetpack boost!"
>
	<div class="phone-bezel">
		<!-- Top Live Pill & Dismiss -->
		<div class="phone-topbar">
			<span class="live-badge">
				<span class="live-dot"></span>
				BRAINROT
			</span>
			{#if onDismiss}
				<button
					class="dismiss-btn"
					onclick={(e) => {
						e.stopPropagation();
						onDismiss();
					}}
					title="Skrýt Subway Surfers (G)"
				>
					✕
				</button>
			{/if}
		</div>

		<!-- Subway Surfers Score & Coin HUD -->
		<div class="game-hud">
			<div class="hud-score-row">
				<span class="mult-badge">x{multiplier}</span>
				<span class="score-val">{score.toString().padStart(7, '0')}</span>
			</div>
			<div class="hud-coin-row">
				<span class="coin-dot"></span>
				<span class="coin-val">{coins}</span>
			</div>
		</div>

		<!-- Active Powerup Pill -->
		{#if activePowerup !== 'none'}
			<div class="powerup-badge">
				{activePowerup === 'jetpack' ? '🚀 JETPACK' : '🛹 HOVERBOARD'}
			</div>
		{/if}

		<!-- TikTok/CapCut Brainrot Floating Caption -->
		{#if brainrotCaption}
			{#key brainrotCaption.key}
				<div class="brainrot-caption">{brainrotCaption.text}</div>
			{/key}
		{/if}

		<!-- 60fps Pseudo-3D Subway Surfers Gameplay Canvas -->
		<canvas bind:this={canvas}></canvas>

		<div class="tap-hint">KLIK = BOOST ⚡</div>
	</div>
</aside>

<style lang="scss">
	.brainrot-dock {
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
			animation: slide-in-right 0.55s cubic-bezier(0.2, 1.25, 0.35, 1) forwards;
		}

		&.side-left {
			left: clamp(14px, 2vw, 32px);
			animation: slide-in-left 0.55s cubic-bezier(0.2, 1.25, 0.35, 1) forwards;
		}

		&.turbo .phone-bezel {
			box-shadow:
				0 16px 46px rgba(0, 0, 0, 0.72),
				0 0 36px color-mix(in srgb, var(--br-accent) 72%, transparent);
		}
	}

	@keyframes slide-in-right {
		0% {
			opacity: 0;
			transform: translateY(-50%) translateX(130%) rotate(8deg) scale(0.88);
		}
		100% {
			opacity: 1;
			transform: translateY(-50%) translateX(0) rotate(0deg) scale(1);
		}
	}

	@keyframes slide-in-left {
		0% {
			opacity: 0;
			transform: translateY(-50%) translateX(-130%) rotate(-8deg) scale(0.88);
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
		background: #12062b;
		border: 3px dashed var(--br-accent, #eb0072);
		box-shadow:
			0 16px 44px rgba(0, 0, 0, 0.68),
			0 0 26px color-mix(in srgb, var(--br-accent) 42%, transparent);
		transition:
			border-color 0.2s ease,
			box-shadow 0.2s ease,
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

	.live-badge {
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

		.live-dot {
			width: 7px;
			height: 7px;
			border-radius: 50%;
			background: #ff2b55;
			box-shadow: 0 0 8px #ff2b55;
			animation: pulse-dot 0.9s ease-in-out infinite alternate;
		}
	}

	@keyframes pulse-dot {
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

	.game-hud {
		position: absolute;
		top: 34px;
		right: 8px;
		z-index: 4;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 4px;
		pointer-events: none;
	}

	.hud-score-row {
		display: flex;
		align-items: center;
		gap: 5px;
		padding: 2px 7px;
		border-radius: 7px;
		background: rgba(10, 4, 24, 0.62);
		backdrop-filter: blur(4px);
		font-family: 'Fredoka', sans-serif;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.mult-badge {
		font-size: 11px;
		color: #16092e;
		background: #ffcf24;
		padding: 1px 5px;
		border-radius: 4px;
	}

	.score-val {
		font-size: 13px;
		color: #ffffff;
		letter-spacing: 0.5px;
	}

	.hud-coin-row {
		display: flex;
		align-items: center;
		gap: 5px;
		padding: 2px 7px;
		border-radius: 7px;
		background: rgba(10, 4, 24, 0.62);
		font-family: 'Fredoka', sans-serif;
		font-weight: 700;
		font-size: 12px;
		color: #ffe36e;
	}

	.coin-dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: radial-gradient(circle at 35% 35%, #fff7b8, #ffbf00);
		border: 1.5px solid #fff2a6;
	}

	.powerup-badge {
		position: absolute;
		top: 36px;
		left: 8px;
		z-index: 4;
		padding: 3px 7px;
		border-radius: 6px;
		font-family: 'Fredoka', sans-serif;
		font-size: 10.5px;
		font-weight: 700;
		color: #fff;
		background: rgba(235, 0, 114, 0.85);
		box-shadow: 0 0 12px rgba(235, 0, 114, 0.75);
		pointer-events: none;
		animation: pop-in 0.25s cubic-bezier(0.2, 1.4, 0.4, 1);
	}

	.brainrot-caption {
		position: absolute;
		top: 43%;
		left: 8px;
		right: 8px;
		z-index: 4;
		text-align: center;
		font-family: 'Fredoka', sans-serif;
		font-weight: 700;
		font-size: 17px;
		letter-spacing: 0.6px;
		color: #ffe600;
		text-shadow:
			-2px -2px 0 #0b031a,
			2px -2px 0 #0b031a,
			-2px 2px 0 #0b031a,
			2px 2px 0 #0b031a,
			0 4px 12px rgba(0, 0, 0, 0.8);
		pointer-events: none;
		animation: caption-pop 2.1s cubic-bezier(0.18, 1.35, 0.35, 1) forwards;
	}

	@keyframes caption-pop {
		0% {
			opacity: 0;
			transform: scale(0.45) rotate(-5deg);
		}
		14% {
			opacity: 1;
			transform: scale(1.12) rotate(2deg);
		}
		24% {
			transform: scale(1) rotate(0deg);
		}
		80% {
			opacity: 1;
			transform: scale(1) translateY(0);
		}
		100% {
			opacity: 0;
			transform: scale(0.92) translateY(-16px);
		}
	}

	@keyframes pop-in {
		from {
			opacity: 0;
			transform: scale(0.6);
		}
		to {
			opacity: 1;
			transform: scale(1);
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
		.brainrot-dock {
			width: 148px;
			max-height: 54vh;
		}
	}
</style>
