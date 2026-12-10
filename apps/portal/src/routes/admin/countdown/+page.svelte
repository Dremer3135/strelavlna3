<script lang="ts">
	import { onMount, onDestroy, untrack } from 'svelte';
	import { BRAND_COLORS, PIXEL_TEMPLATES, STEM_SYMBOLS, sfx } from './sfx';
	import SubwaySurfersBrainrot from './SubwaySurfersBrainrot.svelte';
	import AsmrBrainrot from './AsmrBrainrot.svelte';

	// Viral Chinese Leopard Meimei ("Snowmei" / "Snow Leopard Paws at You") sprites & animations
	import meimeiClassicUrl from '$lib/assets/images/meimei/meimei_classic.webp';
	import meimeiHoodieUrl from '$lib/assets/images/meimei/meimei_hoodie.webp';
	import meimeiMeadowUrl from '$lib/assets/images/meimei/meimei_meadow.webp';
	import meimeiSquintUrl from '$lib/assets/images/meimei/meimei_squint.webp';
	import meimeiExplosionUrl from '$lib/assets/images/meimei/meimei_explosion.webp';
	import meimeiDoodleUrl from '$lib/assets/images/meimei/meimei_doodle.webp';
	import meimeiOgUrl from '$lib/assets/images/meimei/meimei_og.webp';
	import meimeiPawingAnimUrl from '$lib/assets/images/meimei/meimei_pawing_anim.webp';
	import meimeiExplosionAnimUrl from '$lib/assets/images/meimei/meimei_explosion_anim.webp';

	const MEIMEI_SPRITE_URLS = [
		meimeiClassicUrl, // 0: Iconic Snowmei "*paws at you*"
		meimeiHoodieUrl, // 1: Golden Mei Mei in snow leopard fur hoodie
		meimeiMeadowUrl, // 2: Cherry blossom meadow Snowmei
		meimeiSquintUrl, // 3: Sassy squinting Snowmei
		meimeiExplosionUrl, // 4: Action-movie Explosion Snowmei!
		meimeiDoodleUrl, // 5: Hand-drawn doodle Snowmei
		meimeiOgUrl // 6: Legendary OG Chinese cat Mei Mei
	] as const;

	const EXPLOSION_MEIMEI_IDX = 4;

	const PAWS_AT_YOU_LINES = [
		'*paws at you* ... už to máte spočítané? 🐾',
		'*ťap ťap* ... zkontrolujte si jednotky! 👀',
		'*paws at you* ... hop online na Střelu & Vlnu!',
		'*ťap ťap* ... nezapomeňte zaokrouhlit! ✨',
		'*paws at you* ... Meimei vám drží tlapky! 🐆',
		'*ťap ťap* ... kolik vám vyšlo π?! 🥧',
		'*paws at you* ... žádný stres, dáte to! 🔥'
	] as const;

	// 3D Warp & Camera Constants
	const SPAWN_DIST = 115;
	const EXPLOSION_OFFSET = 12;
	const FDIST = 920;
	const BASE_SIZE = 0.58;
	const BASE_CAMERA_SPEED = 6.5;

	const MAX_CUBES = 240;
	const MAX_PARTICLES = 680;
	const STORAGE_KEY = 'strelavlna_countdown_meimei_v3';

	type BrandMode = 'both' | 'strela' | 'vlna' | 'minimal';
	type IntensityMode = 'normal' | 'party' | 'chill';
	type MeimeiMode = 'max' | 'mix' | 'off';
	type BrainrotMode = 'every-2m' | 'always' | 'off';
	type BrainrotSidePref = 'alternate' | 'right' | 'left';
	type Phase = 'before' | 'running' | 'ended';
	type CubeShape =
		| 'meimei'
		| 'single'
		| 'clump'
		| 'paw'
		| 'question'
		| 'strela'
		| 'vlna'
		| 'symbol'
		| 'beat';
	type PeekEdge = 'bottom-left' | 'bottom-right' | 'left' | 'right';

	type Vector2 = { x: number; y: number };
	type Vector3 = { x: number; y: number; z: number };

	type FallingCube = {
		position: Vector3;
		drift: Vector2;
		orientation: number;
		angularSpeed: number;
		color: number;
		shape: CubeShape;
		scale: number;
		spriteIdx: number;
		symbol?: string;
		cluster?: boolean;
	};

	type Particle = {
		position: Vector3;
		velocity: Vector3;
		life: number;
		maxLife: number;
		color: string;
		size: number;
		rotation: number;
		rotSpeed: number;
		is2D?: boolean;
		gravity?: number;
		spriteIdx?: number; // When set, renders a mini spinning Meimei stamp!
		isPaw?: boolean;
	};

	type Shockwave = {
		x: number;
		y: number;
		radius: number;
		maxRadius: number;
		life: number;
		maxLife: number;
		color: string;
		roundedSquare: boolean;
		dashed: boolean;
		lineWidth: number;
	};

	type FireworkRocket = {
		x: number;
		y: number;
		vx: number;
		vy: number;
		targetY: number;
		colorIdx: number;
		spriteIdx: number;
		trailTimer: number;
	};

	type Comet = {
		x: number;
		y: number;
		vx: number;
		vy: number;
		colorIdx: number;
		spriteIdx: number;
		life: number;
		maxLife: number;
		emitTimer: number;
	};

	type DopplerWave = {
		progress: number;
		direction: 1 | -1;
		colorOffset: number;
		amplitude: number;
		spriteOffset: number;
	};

	type PortalFrame = {
		z: number;
		colorIdx: number;
		rotation: number;
	};

	type PeekabooState = {
		edge: PeekEdge;
		caption: string;
		color: string;
		animUrl: string;
		key: number;
	};

	const formatDateForInput = (date: Date) => {
		const offset = date.getTimezoneOffset();
		const localDate = new Date(date.getTime() - offset * 60 * 1000);
		return localDate.toISOString().slice(0, 16);
	};

	// Reactive Viewport & UI State
	let width = $state(0);
	let height = $state(0);
	let canvas: HTMLCanvasElement;
	let ctx: CanvasRenderingContext2D | null = null;

	let showSettings = $state(false);
	let creditsHovered = $state(false);

	let startDateVal = $state(formatDateForInput(new Date()));
	let endDateVal = $state(formatDateForInput(new Date(Date.now() + 60 * 60 * 1000)));
	let fontSizeVal = $state(118);

	let brandMode = $state<BrandMode>('both');
	let customLabel = $state('');
	let intensityMode = $state<IntensityMode>('party');
	let meimeiMode = $state<MeimeiMode>('max');
	let brainrotMode = $state<BrainrotMode>('every-2m');
	let brainrotSidePref = $state<BrainrotSidePref>('alternate');
	let brainrotOverride = $state<boolean | null>(null);
	let brainrotAppearanceCount = $state(0);
	let asmrEnabled = $state(true);
	let bouncerEnabled = $state(true);
	let peekabooEnabled = $state(true);
	let showProgressBar = $state(true);
	let soundEnabled = $state(false);

	// Live Clock & Phase State
	let phase = $state<Phase>('running');
	let hoursStr = $state('01');
	let minutesStr = $state('00');
	let secondsStr = $state('00');
	let totalSecondsLeft = $state(3600);
	let progressRatio = $state(0);

	// Visual Reactive HUD State
	let beatColorIdx = $state(0);
	let beatPulse = $state(0);
	let shakeOffset = $state<Vector2>({ x: 0, y: 0 });
	let parallaxUI = $state<Vector2>({ x: 0, y: 0 });
	let ghostNumber = $state<{ text: string; key: number } | null>(null);
	let bannerToast = $state<{ text: string; color: string; key: number } | null>(null);
	let peekaboo = $state<PeekabooState | null>(null);
	let cornerHits = $state(0);

	// Track previous digit characters so only changing digits pop
	let prevChars = $state<string[]>(['0', '1', '0', '0', '0', '0']);
	let digitPopKeys = $state<number[]>([0, 0, 0, 0, 0, 0]);

	// Pre-baked rounded-square offscreen canvas stamps for 60fps Meimei rendering without ctx.clip()
	let meimeiStamps: (HTMLCanvasElement | null)[] = Array(MEIMEI_SPRITE_URLS.length).fill(null);

	// Engine State (non-reactive for 60fps canvas loop)
	let animationFrameId = 0;
	let startTime = 0;
	let nextBeatIndex = 0;
	let lastClockSec = -1;
	let prevPhase: Phase | null = null;
	let speedMultiplier = 1;

	let cameraPosition: Vector3 = { x: 0, y: 0, z: 0 };
	let camTargetXY: Vector2 = { x: 0, y: 0 };
	let lastMousePos: Vector2 | null = null;
	let mouseTrailCooldown = 0;

	let fallingCubes: FallingCube[] = [];
	let particles: Particle[] = [];
	let shockwaves: Shockwave[] = [];
	let rockets: FireworkRocket[] = [];
	let comets: Comet[] = [];
	let dopplerWaves: DopplerWave[] = [];
	let portalFrames: PortalFrame[] = [];

	// Ambient event timers
	let cometTimer = 6;
	let dopplerTimer = 11;
	let peekabooTimer = 5;
	let finaleFireworkTimer = 0;
	let shakeIntensity = 0;
	let toastTimeout: ReturnType<typeof setTimeout> | null = null;
	let peekabooTimeout: ReturnType<typeof setTimeout> | null = null;
	let pawRippleTimeouts: ReturnType<typeof setTimeout>[] = [];

	// Bouncing Meimei Snow Leopard Block (DVD corner-bounce!)
	let bouncer = {
		x: 140,
		y: 140,
		vx: 168,
		vy: 136,
		size: 86,
		colorIdx: 0,
		spriteIdx: 0,
		scaleX: 1,
		scaleY: 1,
		trailTimer: 0,
		initialized: false
	};

	const activeBrandColor = $derived(BRAND_COLORS[beatColorIdx % 4]);
	const meimeiActive = $derived(meimeiMode !== 'off');

	const headerTitle = $derived.by(() => {
		if (brandMode === 'strela') return 'PRAŽSKÁ STŘELA';
		if (brandMode === 'vlna') return 'DOPPLEROVA VLNA';
		if (brandMode === 'both') return 'PRAŽSKÁ STŘELA  •  DOPPLEROVA VLNA';
		return '';
	});

	const phaseSubtitle = $derived.by(() => {
		if (customLabel.trim().length > 0) return customLabel.trim();
		if (phase === 'before') return 'DO ZAČÁTKU SOUTĚŽE';
		if (phase === 'running') {
			if (totalSecondsLeft <= 10) return 'FINÁLNÍ ODPOČET!';
			if (totalSecondsLeft <= 60) return 'POSLEDNÍ MINUTA!';
			return 'ZBÝVÁ DO KONCE';
		}
		return 'ČAS VYPRŠEL!';
	});

	const isFinalMinute = $derived(phase !== 'ended' && totalSecondsLeft <= 60 && totalSecondsLeft > 0);
	const isFinalTen = $derived(phase !== 'ended' && totalSecondsLeft <= 10 && totalSecondsLeft > 0);

	// Brainrot Subway Surfers visibility (defaults to every second minute!)
	const autoBrainrotVisible = $derived.by(() => {
		if (brainrotMode === 'off') return false;
		if (brainrotMode === 'always') return true;
		if (phase === 'ended') return true;
		const mins = Math.floor(totalSecondsLeft / 60);
		return mins % 2 === 1;
	});

	const brainrotVisible = $derived(
		brainrotOverride !== null ? brainrotOverride : autoBrainrotVisible
	);

	const brainrotSide = $derived<'left' | 'right'>(
		brainrotSidePref === 'alternate'
			? brainrotAppearanceCount % 2 === 0
				? 'right'
				: 'left'
			: brainrotSidePref
	);

	const asmrSide = $derived<'left' | 'right'>(brainrotSide === 'right' ? 'left' : 'right');

	let prevBrainrotVisible = false;
	$effect(() => {
		const isVis = brainrotVisible;
		if (isVis && !prevBrainrotVisible) {
			untrack(() => {
				brainrotAppearanceCount += 1;
				if (width > 0 && height > 0) {
					triggerBrainrotEntrance(brainrotSide);
				}
			});
		}
		prevBrainrotVisible = isVis;
	});

	function getBrainrotEdgeX(side: 'left' | 'right'): number {
		return side === 'right' ? Math.max(80, width - 130) : Math.min(width - 80, 130);
	}

	function triggerBrainrotEntrance(side: 'left' | 'right') {
		sfx.playBrainrotEnter();
		triggerToast('🚇 BRAINROT MODE: SUBWAY SURFERS!', BRAND_COLORS[3], 2600);
		shakeIntensity = Math.max(shakeIntensity, 4.5);

		const ox = getBrainrotEdgeX(side);
		const oy = height * 0.5;
		const dir = side === 'right' ? -1 : 1;

		shockwaves.push({
			x: ox,
			y: oy,
			radius: 20,
			maxRadius: 240,
			life: 0.95,
			maxLife: 0.95,
			color: BRAND_COLORS[3],
			roundedSquare: true,
			dashed: true,
			lineWidth: 3.5
		});

		for (let i = 0; i < 20; i++) {
			if (particles.length >= MAX_PARTICLES) break;
			const spreadY = (Math.random() - 0.5) * 320;
			const speedX = dir * (130 + Math.random() * 260);
			particles.push({
				position: { x: ox, y: oy + (Math.random() - 0.5) * 140, z: 0 },
				velocity: { x: speedX, y: spreadY - 40, z: 0 },
				life: 0.95,
				maxLife: 0.95,
				color: i % 3 === 0 ? '#ffd84d' : BRAND_COLORS[i % 4],
				size: meimeiActive && i % 5 === 0 ? 30 : 7 + Math.random() * 4,
				rotation: (Math.random() - 0.5) * 0.8,
				rotSpeed: (Math.random() - 0.5) * 6,
				is2D: true,
				gravity: 120,
				spriteIdx: meimeiActive && i % 5 === 0 ? randomSpriteIdx() : undefined
			});
		}
	}

	function handleBrainrotCoinMilestone(payload: { coins: number; combo: number; side: 'left' | 'right' }) {
		if (width <= 0 || height <= 0) return;
		const ox = getBrainrotEdgeX(payload.side);
		const oy = height * 0.5;
		const dir = payload.side === 'right' ? -1 : 1;

		shakeIntensity = Math.max(shakeIntensity, 2.5);
		shockwaves.push({
			x: ox,
			y: oy,
			radius: 14,
			maxRadius: 155,
			life: 0.75,
			maxLife: 0.75,
			color: '#ffd84d',
			roundedSquare: true,
			dashed: false,
			lineWidth: 2.8
		});

		for (let i = 0; i < 16; i++) {
			if (particles.length >= MAX_PARTICLES) break;
			particles.push({
				position: { x: ox, y: oy + (Math.random() - 0.5) * 100, z: 0 },
				velocity: {
					x: dir * (140 + Math.random() * 240),
					y: (Math.random() - 0.5) * 240 - 60,
					z: 0
				},
				life: 0.85,
				maxLife: 0.85,
				color: i % 2 === 0 ? '#ffd84d' : BRAND_COLORS[i % 4],
				size: meimeiActive && i % 6 === 0 ? 28 : 6.5 + Math.random() * 3.5,
				rotation: Math.random() * Math.PI * 2,
				rotSpeed: (Math.random() - 0.5) * 8,
				is2D: true,
				gravity: 165,
				spriteIdx: meimeiActive && i % 6 === 0 ? randomSpriteIdx() : undefined
			});
		}
	}

	function handleBrainrotStunt(payload: {
		type: 'hoverboard' | 'roof' | 'near-miss' | 'jetpack';
		label: string;
		side: 'left' | 'right';
	}) {
		if (width <= 0 || height <= 0) return;
		const ox = getBrainrotEdgeX(payload.side);
		const oy = height * (payload.type === 'jetpack' ? 0.3 : 0.52);

		if (payload.type === 'jetpack' || payload.type === 'hoverboard') {
			shakeIntensity = Math.max(shakeIntensity, payload.type === 'jetpack' ? 5.5 : 3.5);
			launchFirework(
				payload.side === 'right' ? width * 0.76 : width * 0.24,
				height * (0.2 + Math.random() * 0.22),
				payload.type === 'jetpack' ? 3 : 1
			);
			if (payload.type === 'jetpack') {
				triggerToast('🚀 SUBWAY JETPACK BOOST!', BRAND_COLORS[1], 2200);
			}
		}

		shockwaves.push({
			x: ox,
			y: oy,
			radius: 16,
			maxRadius: payload.type === 'jetpack' ? 230 : 140,
			life: 0.8,
			maxLife: 0.8,
			color: BRAND_COLORS[payload.type === 'near-miss' ? 2 : 0],
			roundedSquare: true,
			dashed: true,
			lineWidth: 3
		});
	}

	function handleAsmrSatisfying(payload: {
		clip: 'soap' | 'popit' | 'slime';
		color: string;
		side: 'left' | 'right';
	}) {
		if (width <= 0 || height <= 0) return;
		const ox = getBrainrotEdgeX(payload.side);
		const oy = height * 0.5;
		const dir = payload.side === 'right' ? -1 : 1;

		shockwaves.push({
			x: ox,
			y: oy,
			radius: 16,
			maxRadius: 150,
			life: 0.9,
			maxLife: 0.9,
			color: payload.color,
			roundedSquare: false,
			dashed: false,
			lineWidth: 2.2
		});

		for (let i = 0; i < 10; i++) {
			if (particles.length >= MAX_PARTICLES) break;
			particles.push({
				position: { x: ox, y: oy + (Math.random() - 0.5) * 140, z: 0 },
				velocity: {
					x: dir * (75 + Math.random() * 145),
					y: (Math.random() - 0.5) * 140 - 35,
					z: 0
				},
				life: 1.05,
				maxLife: 1.05,
				color: i % 2 === 0 ? payload.color : '#7dd3fc',
				size: 5 + Math.random() * 4,
				rotation: Math.random() * Math.PI * 2,
				rotSpeed: (Math.random() - 0.5) * 4,
				is2D: true,
				gravity: -25
			});
		}
	}

	function handleAsmrClipSwitch(payload: {
		clip: 'soap' | 'popit' | 'slime';
		label: string;
		side: 'left' | 'right';
	}) {
		triggerToast(`🎧 ASMR: ${payload.label}`, '#38bdf8', 2000);
		handleAsmrSatisfying({ clip: payload.clip, color: '#38bdf8', side: payload.side });
	}

	function toggleBrainrotNow() {
		if (brainrotMode === 'off') {
			brainrotMode = 'every-2m';
			brainrotOverride = true;
		} else {
			brainrotOverride = !brainrotVisible;
		}
	}

	const PROGRESS_SEGMENTS = 28;
	const filledSegments = $derived(Math.round(progressRatio * PROGRESS_SEGMENTS));

	function preloadMeimeiStamps() {
		const STAMP_SIZE = 192;
		const RADIUS = 38; // Authentic StřelaVlna ~20% rounded block corner

		MEIMEI_SPRITE_URLS.forEach((url, idx) => {
			const img = new Image();
			img.decoding = 'async';
			img.onload = () => {
				const off = document.createElement('canvas');
				off.width = STAMP_SIZE;
				off.height = STAMP_SIZE;
				const octx = off.getContext('2d');
				if (!octx) return;

				octx.save();
				octx.beginPath();
				octx.roundRect(4, 4, STAMP_SIZE - 8, STAMP_SIZE - 8, RADIUS);
				octx.clip();
				octx.drawImage(img, 4, 4, STAMP_SIZE - 8, STAMP_SIZE - 8);
				octx.restore();

				// Crisp white inner gloss highlight so every flying Meimei pops on dark space background
				octx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
				octx.lineWidth = 3;
				octx.beginPath();
				octx.roundRect(5.5, 5.5, STAMP_SIZE - 11, STAMP_SIZE - 11, RADIUS);
				octx.stroke();

				meimeiStamps[idx] = off;
			};
			img.src = url;
		});
	}

	function randomSpriteIdx(): number {
		return Math.floor(Math.random() * MEIMEI_SPRITE_URLS.length);
	}

	function drawMeimeiCard(
		c: CanvasRenderingContext2D,
		spriteIdx: number,
		size: number,
		borderColor: string,
		dashed = false
	) {
		const stamp = meimeiStamps[spriteIdx % MEIMEI_SPRITE_URLS.length] ?? meimeiStamps[0];
		const rx = Math.max(3, size * 0.21);

		// Neon StřelaVlna backing frame
		c.fillStyle = borderColor;
		c.beginPath();
		c.roundRect(-size * 0.54, -size * 0.54, size * 1.08, size * 1.08, rx * 1.1);
		c.fill();

		if (stamp) {
			c.drawImage(stamp, -size / 2, -size / 2, size, size);
		} else {
			c.fillStyle = borderColor;
			c.beginPath();
			c.roundRect(-size / 2, -size / 2, size, size, rx);
			c.fill();
		}

		if (dashed && size > 24) {
			c.strokeStyle = '#ffffff';
			c.lineWidth = Math.max(1.5, size * 0.035);
			c.setLineDash([Math.max(4, size * 0.12), Math.max(3, size * 0.09)]);
			c.beginPath();
			c.roundRect(-size * 0.56, -size * 0.56, size * 1.12, size * 1.12, rx * 1.15);
			c.stroke();
			c.setLineDash([]);
		}
	}

	function triggerToast(text: string, color: string = BRAND_COLORS[0], durationMs = 2800) {
		bannerToast = { text, color, key: Date.now() + Math.random() };
		if (toastTimeout) clearTimeout(toastTimeout);
		toastTimeout = setTimeout(() => {
			bannerToast = null;
		}, durationMs);
	}

	function triggerPeekaboo(forcedExplosion = false) {
		if (!meimeiActive || width < 300 || height < 300) return;

		const edges: PeekEdge[] = ['bottom-left', 'bottom-right', 'left', 'right'];
		const edge = edges[Math.floor(Math.random() * edges.length)];
		const caption = PAWS_AT_YOU_LINES[Math.floor(Math.random() * PAWS_AT_YOU_LINES.length)];
		const colorIdx = Math.floor(Math.random() * 4);
		const color = BRAND_COLORS[colorIdx];
		const useExplosion = forcedExplosion || isFinalMinute || Math.random() < 0.24;

		peekaboo = {
			edge,
			caption: useExplosion ? '*BOOM* ... MEIMEI TADY! 🐾🔥' : caption,
			color,
			animUrl: useExplosion ? meimeiExplosionAnimUrl : meimeiPawingAnimUrl,
			key: Date.now() + Math.random()
		};

		sfx.playPawTap();

		// Compute approximate paw glass-tap screen coordinates to emit glowing StřelaVlna paw ripples!
		let tapX = width * 0.16;
		let tapY = height - 115;
		if (edge === 'bottom-right') {
			tapX = width - width * 0.16;
			tapY = height - 115;
		} else if (edge === 'left') {
			tapX = 125;
			tapY = height * 0.52;
		} else if (edge === 'right') {
			tapX = width - 125;
			tapY = height * 0.52;
		}

		for (const t of pawRippleTimeouts) clearTimeout(t);
		pawRippleTimeouts = [];

		[260, 720, 1250].forEach((delay, idx) => {
			const tid = setTimeout(() => {
				shockwaves.push({
					x: tapX,
					y: tapY,
					radius: 14,
					maxRadius: 120 + idx * 35,
					life: 0.9,
					maxLife: 0.9,
					color: BRAND_COLORS[(colorIdx + idx) % 4],
					roundedSquare: true,
					dashed: idx % 2 === 1,
					lineWidth: 3
				});
				for (let p = 0; p < 6; p++) {
					if (particles.length >= MAX_PARTICLES) break;
					const a = (p / 6) * Math.PI * 2 + Math.random() * 0.4;
					const sp = 55 + Math.random() * 85;
					particles.push({
						position: { x: tapX, y: tapY, z: 0 },
						velocity: { x: Math.cos(a) * sp, y: Math.sin(a) * sp, z: 0 },
						life: 0.75,
						maxLife: 0.75,
						color: BRAND_COLORS[(colorIdx + p) % 4],
						size: 13,
						rotation: (Math.random() - 0.5) * 0.6,
						rotSpeed: (Math.random() - 0.5) * 2,
						is2D: true,
						gravity: 40,
						isPaw: true
					});
				}
			}, delay);
			pawRippleTimeouts.push(tid);
		});

		if (peekabooTimeout) clearTimeout(peekabooTimeout);
		peekabooTimeout = setTimeout(() => {
			peekaboo = null;
		}, 4200);
	}

	function loadSavedSettings() {
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			if (!raw) return;
			const parsed = JSON.parse(raw);
			if (parsed.savedAt && Date.now() - parsed.savedAt < 18 * 60 * 60 * 1000) {
				if (parsed.startDateVal) startDateVal = parsed.startDateVal;
				if (parsed.endDateVal) endDateVal = parsed.endDateVal;
			}
			if (typeof parsed.fontSizeVal === 'number') fontSizeVal = parsed.fontSizeVal;
			if (parsed.brandMode) brandMode = parsed.brandMode;
			if (typeof parsed.customLabel === 'string') customLabel = parsed.customLabel;
			if (parsed.intensityMode) intensityMode = parsed.intensityMode;
			if (parsed.meimeiMode) meimeiMode = parsed.meimeiMode;
			if (parsed.brainrotMode) brainrotMode = parsed.brainrotMode;
			if (parsed.brainrotSidePref) brainrotSidePref = parsed.brainrotSidePref;
			if (typeof parsed.asmrEnabled === 'boolean') asmrEnabled = parsed.asmrEnabled;
			if (typeof parsed.bouncerEnabled === 'boolean') bouncerEnabled = parsed.bouncerEnabled;
			if (typeof parsed.peekabooEnabled === 'boolean') peekabooEnabled = parsed.peekabooEnabled;
			if (typeof parsed.showProgressBar === 'boolean') showProgressBar = parsed.showProgressBar;
		} catch {
			// Ignore storage errors
		}
	}

	function saveSettings() {
		try {
			localStorage.setItem(
				STORAGE_KEY,
				JSON.stringify({
					savedAt: Date.now(),
					startDateVal,
					endDateVal,
					fontSizeVal,
					brandMode,
					customLabel,
					intensityMode,
					meimeiMode,
					brainrotMode,
					brainrotSidePref,
					asmrEnabled,
					bouncerEnabled,
					peekabooEnabled,
					showProgressBar
				})
			);
		} catch {
			// Ignore storage errors
		}
	}

	$effect(() => {
		void [
			startDateVal,
			endDateVal,
			fontSizeVal,
			brandMode,
			customLabel,
			intensityMode,
			meimeiMode,
			brainrotMode,
			brainrotSidePref,
			asmrEnabled,
			bouncerEnabled,
			peekabooEnabled,
			showProgressBar
		];
		if (typeof window !== 'undefined') {
			saveSettings();
		}
	});

	$effect(() => {
		sfx.enabled = soundEnabled;
	});

	onMount(() => {
		loadSavedSettings();
		preloadMeimeiStamps();
		ctx = canvas.getContext('2d');

		// Align startTime to exact wall-clock second boundary so beat explosions hit right on digit change
		startTime = Math.floor(Date.now() / 1000) * 1000;
		nextBeatIndex = Math.ceil((Date.now() - startTime) / 1000);

		for (let i = 1; i <= 7; i++) {
			portalFrames.push({
				z: i * 18,
				colorIdx: i % 4,
				rotation: (i % 2 === 0 ? 1 : -1) * 0.03
			});
		}
		for (let i = 0; i < 45; i++) {
			addRandomCube(Math.random() * SPAWN_DIST);
		}

		syncClock(true);
		animationFrameId = requestAnimationFrame(animationFrame);
	});

	onDestroy(() => {
		if (animationFrameId) cancelAnimationFrame(animationFrameId);
		if (toastTimeout) clearTimeout(toastTimeout);
		if (peekabooTimeout) clearTimeout(peekabooTimeout);
		for (const t of pawRippleTimeouts) clearTimeout(t);
	});

	function updateDigitsWithPop(h: string, m: string, s: string, initial = false) {
		hoursStr = h;
		minutesStr = m;
		secondsStr = s;
		const nextChars = [...h.split(''), ...m.split(''), ...s.split('')];
		if (!initial) {
			const nextKeys = Array.from({ length: nextChars.length }, (_, idx) => {
				const oldIdx = prevChars.length - (nextChars.length - idx);
				const prevKey = oldIdx >= 0 ? (digitPopKeys[oldIdx] ?? 0) : 0;
				const prevChar = oldIdx >= 0 ? prevChars[oldIdx] : '';
				return nextChars[idx] !== prevChar ? prevKey + 1 : prevKey;
			});
			digitPopKeys = nextKeys;
		} else {
			digitPopKeys = Array(nextChars.length).fill(0);
		}
		prevChars = nextChars;
	}

	function syncClock(initial = false) {
		const nowMs = Date.now();
		const currentWallSec = Math.floor(nowMs / 1000);
		if (!initial && currentWallSec === lastClockSec) return;
		lastClockSec = currentWallSec;

		const startMs = new Date(startDateVal).getTime();
		const endMs = new Date(endDateVal).getTime();

		let nextPhase: Phase = 'running';
		let diffMs = 0;

		if (nowMs < startMs) {
			nextPhase = 'before';
			diffMs = startMs - nowMs;
			const preWindow = 30 * 60 * 1000;
			progressRatio = Math.max(0, Math.min(1, 1 - diffMs / preWindow));
		} else if (nowMs < endMs) {
			nextPhase = 'running';
			diffMs = endMs - nowMs;
			const totalDuration = Math.max(1000, endMs - startMs);
			progressRatio = Math.max(0, Math.min(1, (nowMs - startMs) / totalDuration));
		} else {
			nextPhase = 'ended';
			diffMs = 0;
			progressRatio = 1;
		}

		if (!initial && prevPhase !== null && prevPhase !== nextPhase) {
			if (prevPhase === 'before' && nextPhase === 'running') {
				triggerGrandCelebration('SOUTĚŽ ZAČÍNÁ! 🐾🚀', BRAND_COLORS[3]);
			} else if (nextPhase === 'ended') {
				triggerGrandCelebration('KONEC SOUTĚŽE! 🐆🎉', BRAND_COLORS[1]);
			}
		}
		prevPhase = nextPhase;
		phase = nextPhase;

		if (nextPhase === 'ended') {
			totalSecondsLeft = 0;
			updateDigitsWithPop('00', '00', '00', initial);
			return;
		}

		const totalSec = Math.max(0, Math.ceil(diffMs / 1000));
		totalSecondsLeft = totalSec;

		const hours = Math.floor(totalSec / 3600);
		const minutes = Math.floor((totalSec % 3600) / 60);
		const seconds = totalSec % 60;

		const hStr = hours.toString().padStart(2, '0');
		const mStr = minutes.toString().padStart(2, '0');
		const sStr = seconds.toString().padStart(2, '0');

		updateDigitsWithPop(hStr, mStr, sStr, initial);

		if (!initial) {
			sfx.playTick(totalSec);

			if (totalSec === 60) {
				triggerToast('POSLEDNÍ MINUTA! 🐾⚡', BRAND_COLORS[2], 3200);
				triggerPeekaboo(true);
				spawnDopplerWave();
				spawnComet();
			}

			if (totalSec > 0 && seconds === 0 && totalSec !== 60) {
				spawnMinuteVortex();
			}

			// Resume automatic every-second-minute Brainrot schedule on minute boundaries
			if (totalSec > 0 && seconds === 0 && brainrotMode === 'every-2m') {
				brainrotOverride = null;
			}

			if (totalSec <= 10 && totalSec >= 1) {
				ghostNumber = { text: totalSec.toString(), key: currentWallSec };
				shakeIntensity = Math.max(shakeIntensity, 6 + (11 - totalSec) * 1.4);
			}
		}
	}

	function triggerGrandCelebration(message: string, color: string) {
		triggerToast(message, color, 5000);
		sfx.playFinaleFanfare();
		shakeIntensity = 18;
		triggerPeekaboo(true);
		spawnDopplerWave();
		for (let i = 0; i < 7; i++) {
			setTimeout(() => {
				if (width > 0 && height > 0) {
					launchFirework(
						width * (0.15 + Math.random() * 0.7),
						height * (0.18 + Math.random() * 0.42)
					);
				}
			}, i * 180);
		}
	}

	function spawnMinuteVortex() {
		// Spiral of Meimei leopard cards & StřelaVlna blocks shooting down the 3D tunnel!
		for (let i = 0; i < 16; i++) {
			if (fallingCubes.length >= MAX_CUBES) break;
			const angle = (i / 16) * Math.PI * 4;
			const radius = 9 + (i % 3) * 3;
			fallingCubes.push({
				position: {
					x: Math.cos(angle) * radius,
					y: Math.sin(angle) * radius,
					z: cameraPosition.z + 28 + i * 4.5
				},
				drift: { x: 0, y: 0 },
				orientation: ((Math.random() - 0.5) * 40),
				angularSpeed: (Math.random() - 0.5) * 75,
				color: i % 4,
				shape: meimeiActive && i % 2 === 0 ? 'meimei' : 'paw',
				scale: 1.75,
				spriteIdx: i % MEIMEI_SPRITE_URLS.length
			});
		}
		if (width > 0 && height > 0) {
			launchFirework(width * 0.22, height * 0.32, 0);
			launchFirework(width * 0.78, height * 0.32, 2);
		}
	}

	function pickAmbientShape(): CubeShape {
		const r = Math.random();
		if (meimeiMode === 'max') {
			if (r < 0.36) return 'meimei';
			if (r < 0.56) return 'single';
			if (r < 0.7) return 'paw';
			if (r < 0.8) return 'clump';
			if (r < 0.88) return 'symbol';
			if (r < 0.94) return 'question';
			return Math.random() < 0.5 ? 'strela' : 'vlna';
		}
		if (meimeiMode === 'mix') {
			if (r < 0.18) return 'meimei';
			if (r < 0.62) return 'single';
			if (r < 0.72) return 'paw';
			if (r < 0.82) return 'clump';
			if (r < 0.9) return 'symbol';
			return Math.random() < 0.5 ? 'strela' : 'vlna';
		}
		// 'off' fallback: pure StřelaVlna pixel blocks
		if (r < 0.62) return 'single';
		if (r < 0.75) return 'clump';
		if (r < 0.83) return 'question';
		if (r < 0.91) return 'symbol';
		return Math.random() < 0.5 ? 'strela' : 'vlna';
	}

	function addRandomCube(zOffset = SPAWN_DIST) {
		if (fallingCubes.length >= MAX_CUBES) return;

		let x = 0;
		let y = 0;
		do {
			x = (Math.random() - 0.5) * 64;
			y = (Math.random() - 0.5) * 48;
		} while (Math.abs(x) < 9.5 && Math.abs(y) < 7.5);

		const shape = pickAmbientShape();
		const isMeimei = shape === 'meimei';
		fallingCubes.push({
			position: { x, y, z: cameraPosition.z + zOffset },
			drift: {
				x: (Math.random() - 0.5) * 0.85,
				y: (Math.random() - 0.5) * 0.85
			},
			// Keep Meimei cards mostly upright with playful tilt wobble so kids clearly see her face & paw!
			orientation: isMeimei ? (Math.random() - 0.5) * 34 : Math.random() * 360,
			angularSpeed: isMeimei ? (Math.random() - 0.5) * 42 : (Math.random() * 2 - 1) * 95,
			color: Math.floor(Math.random() * 4),
			shape,
			scale: isMeimei
				? 1.55 + Math.random() * 0.85
				: shape === 'single'
					? 0.7 + Math.random() * 0.9
					: 0.9 + Math.random() * 0.45,
			spriteIdx: randomSpriteIdx(),
			symbol:
				shape === 'symbol'
					? STEM_SYMBOLS[Math.floor(Math.random() * STEM_SYMBOLS.length)]
					: undefined
		});
	}

	function spawnBeatCubes() {
		const currentElapsedSec = (Date.now() - startTime) / 1000;
		if (currentElapsedSec - nextBeatIndex > 2) {
			nextBeatIndex = Math.floor(currentElapsedSec);
		}

		const horizonZ = cameraPosition.z + SPAWN_DIST;
		while (true) {
			const beatZ = nextBeatIndex * BASE_CAMERA_SPEED + EXPLOSION_OFFSET;
			if (beatZ > horizonZ) break;

			const spread = isFinalTen ? 3.5 : 8.5;
			const spriteIdx = isFinalTen
				? EXPLOSION_MEIMEI_IDX
				: Math.abs(nextBeatIndex) % MEIMEI_SPRITE_URLS.length;

			fallingCubes.push({
				position: {
					x: (Math.random() - 0.5) * spread,
					y: (Math.random() - 0.5) * spread,
					z: beatZ
				},
				drift: { x: 0, y: 0 },
				orientation: meimeiActive ? (Math.random() - 0.5) * 26 : Math.random() * 360,
				angularSpeed: meimeiActive
					? (Math.random() - 0.5) * (isFinalMinute ? 85 : 40)
					: (Math.random() * 2 - 1) * 100,
				color: Math.abs(nextBeatIndex) % 4,
				shape: 'beat',
				scale: (meimeiActive ? 1.5 : 1.05) * (isFinalTen ? 1.4 : isFinalMinute ? 1.2 : 1),
				spriteIdx,
				cluster: isFinalMinute || nextBeatIndex % 10 === 0
			});

			nextBeatIndex++;
		}
	}

	function createBeatExplosion(pos: Vector3, colorIdx: number, spriteIdx: number, isCluster = false) {
		const color = BRAND_COLORS[colorIdx % 4];
		beatColorIdx = colorIdx % 4;
		beatPulse = isFinalTen ? 1.45 : isFinalMinute ? 1.15 : 0.85;

		if (isFinalMinute && !isFinalTen) {
			shakeIntensity = Math.max(shakeIntensity, 3.2);
		}

		const count =
			intensityMode === 'chill' ? 28 : isFinalTen ? 78 : isCluster ? 60 : 44;

		for (let i = 0; i < count; i++) {
			if (particles.length >= MAX_PARTICLES) break;
			const speed = (6 + Math.random() * 15) * (isFinalTen ? 1.35 : 1);
			const angle = Math.random() * Math.PI * 2;
			const zSpeed = (Math.random() - 0.45) * 32;
			const pColor =
				isCluster || isFinalTen ? BRAND_COLORS[(colorIdx + i) % 4] : color;

			// Mix mini flying Meimei heads, pixel paw prints, and glowing StřelaVlna blocks!
			const spawnMiniMeimei =
				meimeiActive &&
				(meimeiMode === 'max' ? i % 4 === 0 : i % 8 === 0);
			const spawnMiniPaw = meimeiActive && !spawnMiniMeimei && i % 7 === 1;

			particles.push({
				position: { x: pos.x, y: pos.y, z: pos.z },
				velocity: {
					x: Math.cos(angle) * speed,
					y: Math.sin(angle) * speed,
					z: zSpeed
				},
				life: spawnMiniMeimei ? 1.2 : 1.0,
				maxLife: spawnMiniMeimei ? 1.2 : 1.0,
				color: pColor,
				size: spawnMiniMeimei
					? 0.48 + Math.random() * 0.25
					: spawnMiniPaw
						? 0.36
						: 0.16 + Math.random() * 0.22,
				rotation: spawnMiniMeimei ? (Math.random() - 0.5) * 0.7 : Math.random() * Math.PI * 2,
				rotSpeed: spawnMiniMeimei ? (Math.random() - 0.5) * 3.5 : (Math.random() - 0.5) * 10,
				spriteIdx: spawnMiniMeimei
					? isCluster
						? (spriteIdx + i) % MEIMEI_SPRITE_URLS.length
						: spriteIdx
					: undefined,
				isPaw: spawnMiniPaw
			});
		}

		const dz = Math.max(1, pos.z - cameraPosition.z);
		const sx = width / 2 + (pos.x - cameraPosition.x) * (FDIST / dz);
		const sy = height / 2 + (pos.y - cameraPosition.y) * (FDIST / dz);

		shockwaves.push({
			x: sx,
			y: sy,
			radius: 24,
			maxRadius: isFinalTen ? Math.min(width, height) * 0.62 : Math.min(width, height) * 0.36,
			life: 1,
			maxLife: 1,
			color,
			roundedSquare: true,
			dashed: false,
			lineWidth: isFinalTen ? 5 : 3
		});

		if (isCluster || isFinalTen || intensityMode === 'party') {
			shockwaves.push({
				x: sx,
				y: sy,
				radius: 14,
				maxRadius: Math.min(width, height) * (isFinalTen ? 0.78 : 0.48),
				life: 0.85,
				maxLife: 0.85,
				color: BRAND_COLORS[(colorIdx + 1) % 4],
				roundedSquare: true,
				dashed: true,
				lineWidth: 2.5
			});
		}
	}

	function launchFirework(targetX: number, targetY: number, forcedColor?: number) {
		if (width <= 0 || height <= 0) return;
		const colorIdx = forcedColor ?? Math.floor(Math.random() * 4);
		const startX = targetX + (Math.random() - 0.5) * 140;
		const startY = height + 15;
		const flightTime = 0.55 + Math.random() * 0.2;
		rockets.push({
			x: startX,
			y: startY,
			vx: (targetX - startX) / flightTime,
			vy: (targetY - startY) / flightTime,
			targetY,
			colorIdx,
			spriteIdx: randomSpriteIdx(),
			trailTimer: 0
		});
	}

	function detonateFirework2D(
		x: number,
		y: number,
		colorIdx: number,
		spriteIdx: number,
		mega = false
	) {
		sfx.playFirework();
		const count = mega ? 68 : 44;
		for (let i = 0; i < count; i++) {
			if (particles.length >= MAX_PARTICLES) break;
			const ring = i % 2 === 0 ? 1 : 0.58;
			const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.18;
			const speed = (135 + Math.random() * 215) * ring * (mega ? 1.35 : 1);
			const col = mega ? BRAND_COLORS[i % 4] : BRAND_COLORS[(colorIdx + (i % 2)) % 4];
			const useMeimei =
				meimeiActive && (meimeiMode === 'max' ? i % 3 === 0 : i % 6 === 0);
			const usePaw = meimeiActive && !useMeimei && i % 5 === 1;

			particles.push({
				position: { x, y, z: 0 },
				velocity: {
					x: Math.cos(angle) * speed,
					y: Math.sin(angle) * speed,
					z: 0
				},
				life: useMeimei ? 1.35 : 1.0,
				maxLife: useMeimei ? 1.35 : 1.0,
				color: col,
				size: useMeimei
					? (mega ? 42 : 34) + Math.random() * 12
					: usePaw
						? 15
						: (mega ? 7 : 5.5) + Math.random() * 5,
				rotation: useMeimei ? (Math.random() - 0.5) * 0.6 : Math.random() * Math.PI * 2,
				rotSpeed: useMeimei ? (Math.random() - 0.5) * 3.5 : (Math.random() - 0.5) * 9,
				is2D: true,
				gravity: useMeimei ? 150 : 190,
				spriteIdx: useMeimei
					? mega
						? (spriteIdx + i) % MEIMEI_SPRITE_URLS.length
						: spriteIdx
					: undefined,
				isPaw: usePaw
			});
		}

		shockwaves.push({
			x,
			y,
			radius: 10,
			maxRadius: mega ? 260 : 165,
			life: 1,
			maxLife: 1,
			color: BRAND_COLORS[colorIdx % 4],
			roundedSquare: true,
			dashed: true,
			lineWidth: mega ? 4 : 2.5
		});
	}

	function spawnComet() {
		if (width <= 0 || height <= 0) return;
		const fromLeft = Math.random() < 0.5;
		const startX = fromLeft ? -70 : width + 70;
		const startY = height * (0.14 + Math.random() * 0.65);
		const angle = fromLeft
			? (Math.random() - 0.5) * 0.52
			: Math.PI + (Math.random() - 0.5) * 0.52;
		const speed = 720 + Math.random() * 280;
		comets.push({
			x: startX,
			y: startY,
			vx: Math.cos(angle) * speed,
			vy: Math.sin(angle) * speed,
			colorIdx: Math.floor(Math.random() * 4),
			// Action-movie Explosion Meimei rides the Střela comet!
			spriteIdx: Math.random() < 0.65 ? EXPLOSION_MEIMEI_IDX : randomSpriteIdx(),
			life: 2.0,
			maxLife: 2.0,
			emitTimer: 0
		});
	}

	function spawnDopplerWave() {
		dopplerWaves.push({
			progress: 0,
			direction: Math.random() < 0.5 ? 1 : -1,
			colorOffset: Math.floor(Math.random() * 4),
			amplitude: 40 + Math.random() * 26,
			spriteOffset: randomSpriteIdx()
		});
	}

	function forceCornerHitDemo() {
		if (!bouncerEnabled) bouncerEnabled = true;
		bouncer.x = Math.max(80, width - bouncer.size - 155);
		bouncer.y = Math.max(80, height - bouncer.size - 155);
		bouncer.vx = 215;
		bouncer.vy = 215;
	}

	function updateBouncer(dt: number) {
		if (!bouncerEnabled || width < 200 || height < 200) return;

		if (!bouncer.initialized) {
			bouncer.x = Math.min(width - 130, Math.max(60, width * 0.14));
			bouncer.y = Math.min(height - 130, Math.max(60, height * 0.22));
			bouncer.initialized = true;
		}

		bouncer.scaleX += (1 - bouncer.scaleX) * Math.min(1, dt * 14);
		bouncer.scaleY += (1 - bouncer.scaleY) * Math.min(1, dt * 14);

		const speedBoost = isFinalTen ? 1.6 : isFinalMinute ? 1.25 : 1;
		bouncer.x += bouncer.vx * dt * speedBoost;
		bouncer.y += bouncer.vy * dt * speedBoost;

		let hitX = false;
		let hitY = false;

		if (bouncer.x <= 12) {
			bouncer.x = 12;
			bouncer.vx = Math.abs(bouncer.vx);
			hitX = true;
		} else if (bouncer.x + bouncer.size >= width - 12) {
			bouncer.x = width - 12 - bouncer.size;
			bouncer.vx = -Math.abs(bouncer.vx);
			hitX = true;
		}

		if (bouncer.y <= 12) {
			bouncer.y = 12;
			bouncer.vy = Math.abs(bouncer.vy);
			hitY = true;
		} else if (bouncer.y + bouncer.size >= height - 12) {
			bouncer.y = height - 12 - bouncer.size;
			bouncer.vy = -Math.abs(bouncer.vy);
			hitY = true;
		}

		// Trailing pixel paw prints / crumbs behind bouncing Meimei!
		bouncer.trailTimer -= dt;
		if (bouncer.trailTimer <= 0 && particles.length < MAX_PARTICLES) {
			bouncer.trailTimer = 0.11;
			particles.push({
				position: {
					x: bouncer.x + bouncer.size / 2 + (Math.random() - 0.5) * 16,
					y: bouncer.y + bouncer.size / 2 + (Math.random() - 0.5) * 16,
					z: 0
				},
				velocity: {
					x: -bouncer.vx * 0.08,
					y: -bouncer.vy * 0.08,
					z: 0
				},
				life: 0.65,
				maxLife: 0.65,
				color: BRAND_COLORS[bouncer.colorIdx % 4],
				size: meimeiActive ? 11 : 5,
				rotation: 0,
				rotSpeed: 1.5,
				is2D: true,
				gravity: 0,
				isPaw: meimeiActive
			});
		}

		if (hitX || hitY) {
			bouncer.colorIdx = (bouncer.colorIdx + 1) % 4;
			// Swap to a new viral Meimei expression on every wall bounce!
			bouncer.spriteIdx = (bouncer.spriteIdx + 1) % MEIMEI_SPRITE_URLS.length;

			if (hitX) {
				bouncer.scaleX = 0.72;
				bouncer.scaleY = 1.28;
			}
			if (hitY) {
				bouncer.scaleY = 0.72;
				bouncer.scaleX = 1.28;
			}

			const cx = bouncer.x + bouncer.size / 2;
			const cy = bouncer.y + bouncer.size / 2;

			const distLeft = bouncer.x - 12;
			const distRight = width - 12 - (bouncer.x + bouncer.size);
			const distTop = bouncer.y - 12;
			const distBottom = height - 12 - (bouncer.y + bouncer.size);
			const minCornerDist = Math.max(
				Math.min(distLeft, distRight),
				Math.min(distTop, distBottom)
			);

			if ((hitX && hitY) || minCornerDist <= 20) {
				// CORNER JACKPOT!! Switch to Explosion Meimei & erupt!
				bouncer.spriteIdx = EXPLOSION_MEIMEI_IDX;
				cornerHits += 1;
				sfx.playCornerJackpot();
				shakeIntensity = 17;
				detonateFirework2D(cx, cy, bouncer.colorIdx, EXPLOSION_MEIMEI_IDX, true);
				launchFirework(width * 0.35, height * 0.35, (bouncer.colorIdx + 1) % 4);
				launchFirework(width * 0.65, height * 0.35, (bouncer.colorIdx + 2) % 4);
				triggerToast(
					meimeiActive
						? `MEIMEI TREFILA ROH! 🐾🎯 (${cornerHits}×)`
						: `ROHOVÝ ZÁSAH! 🎯 (${cornerHits}×)`,
					BRAND_COLORS[bouncer.colorIdx % 4],
					4200
				);
			} else {
				sfx.playBounce();
				if (minCornerDist <= 48) {
					triggerToast(
						meimeiActive ? 'MEIMEI TĚSNĚ VEDLE ROHU! 🐾👀' : 'TĚSNĚ VEDLE ROHU! 👀',
						BRAND_COLORS[bouncer.colorIdx % 4],
						1500
					);
				}
				for (let i = 0; i < 10; i++) {
					if (particles.length >= MAX_PARTICLES) break;
					const a = Math.random() * Math.PI * 2;
					const sp = 55 + Math.random() * 115;
					particles.push({
						position: { x: cx, y: cy, z: 0 },
						velocity: { x: Math.cos(a) * sp, y: Math.sin(a) * sp, z: 0 },
						life: 0.7,
						maxLife: 0.7,
						color: BRAND_COLORS[(bouncer.colorIdx + i) % 4],
						size: meimeiActive && i % 3 === 0 ? 22 : 6 + Math.random() * 3,
						rotation: (Math.random() - 0.5) * 0.8,
						rotSpeed: (Math.random() - 0.5) * 5,
						is2D: true,
						gravity: 85,
						spriteIdx: meimeiActive && i % 3 === 0 ? bouncer.spriteIdx : undefined
					});
				}
			}
		}
	}

	function updateWorld(dt: number) {
		const elapsedSec = (Date.now() - startTime) / 1000;
		cameraPosition.z = elapsedSec * BASE_CAMERA_SPEED;

		const idleX = Math.sin(elapsedSec * 0.45) * 1.4;
		const idleY = Math.cos(elapsedSec * 0.32) * 1.0;
		cameraPosition.x += (camTargetXY.x + idleX - cameraPosition.x) * Math.min(1, dt * 4);
		cameraPosition.y += (camTargetXY.y + idleY - cameraPosition.y) * Math.min(1, dt * 4);

		parallaxUI = {
			x: (cameraPosition.x - idleX) * 2.2,
			y: (cameraPosition.y - idleY) * 2.2
		};

		beatPulse = Math.max(0, beatPulse - dt * 3.4);
		if (shakeIntensity > 0.05) {
			shakeOffset = {
				x: (Math.random() - 0.5) * 2 * shakeIntensity,
				y: (Math.random() - 0.5) * 2 * shakeIntensity
			};
			shakeIntensity *= Math.pow(0.04, dt);
		} else {
			shakeIntensity = 0;
			shakeOffset = { x: 0, y: 0 };
		}

		speedMultiplier = isFinalTen
			? 2.8
			: isFinalMinute
				? 1.85
				: intensityMode === 'party'
					? 1.25
					: 1.0;

		const spawnChance =
			intensityMode === 'chill' ? 0.18 : isFinalTen ? 0.65 : isFinalMinute ? 0.45 : 0.34;
		if (Math.random() < spawnChance) {
			addRandomCube();
		}

		for (const frame of portalFrames) {
			frame.rotation += dt * 0.08 * (frame.colorIdx % 2 === 0 ? 1 : -1);
			if (frame.z <= cameraPosition.z + 2) {
				let maxZ = cameraPosition.z;
				for (const f of portalFrames) if (f.z > maxZ) maxZ = f.z;
				frame.z = maxZ + 18;
				frame.colorIdx = (frame.colorIdx + 1) % 4;
			}
		}

		spawnBeatCubes();

		const nextCubes: FallingCube[] = [];
		for (const cube of fallingCubes) {
			cube.orientation +=
				cube.angularSpeed * dt * (cube.shape === 'beat' ? 1 : speedMultiplier * 0.75);
			if (cube.shape !== 'beat') {
				cube.position.x += cube.drift.x * dt;
				cube.position.y += cube.drift.y * dt;
				if (speedMultiplier > 1.05) {
					cube.position.z -= BASE_CAMERA_SPEED * (speedMultiplier - 1) * dt;
				}
			}

			if (cube.shape === 'beat') {
				if (cube.position.z <= cameraPosition.z + EXPLOSION_OFFSET) {
					createBeatExplosion(cube.position, cube.color, cube.spriteIdx, cube.cluster);
					continue;
				}
			} else if (cube.position.z <= cameraPosition.z + 0.8) {
				continue;
			}
			nextCubes.push(cube);
		}
		fallingCubes = nextCubes;

		const nextParticles: Particle[] = [];
		for (const p of particles) {
			p.position.x += p.velocity.x * dt;
			p.position.y += p.velocity.y * dt;
			p.position.z += p.velocity.z * dt;
			if (p.is2D && p.gravity) {
				p.velocity.y += p.gravity * dt;
				p.velocity.x *= Math.pow(0.48, dt);
			}
			p.rotation += p.rotSpeed * dt;
			p.life -= dt * (p.spriteIdx !== undefined ? 0.92 : p.is2D ? 1.15 : 1.45);
			if (p.life > 0) nextParticles.push(p);
		}
		particles = nextParticles;

		const nextWaves: Shockwave[] = [];
		for (const sw of shockwaves) {
			sw.life -= dt * 1.45;
			if (sw.life > 0) {
				const t = 1 - sw.life / sw.maxLife;
				const eased = 1 - Math.pow(1 - t, 3);
				sw.radius = 16 + (sw.maxRadius - 16) * eased;
				nextWaves.push(sw);
			}
		}
		shockwaves = nextWaves;

		const nextRockets: FireworkRocket[] = [];
		for (const r of rockets) {
			r.x += r.vx * dt;
			r.y += r.vy * dt;
			r.trailTimer -= dt;
			if (r.trailTimer <= 0 && particles.length < MAX_PARTICLES) {
				r.trailTimer = 0.025;
				particles.push({
					position: { x: r.x, y: r.y, z: 0 },
					velocity: {
						x: (Math.random() - 0.5) * 30,
						y: 35 + Math.random() * 40,
						z: 0
					},
					life: 0.45,
					maxLife: 0.45,
					color: BRAND_COLORS[r.colorIdx % 4],
					size: 5,
					rotation: 0,
					rotSpeed: 4,
					is2D: true,
					gravity: 60
				});
			}
			if (r.y <= r.targetY || r.vy >= 0) {
				detonateFirework2D(r.x, r.y, r.colorIdx, r.spriteIdx, phase === 'ended');
			} else {
				nextRockets.push(r);
			}
		}
		rockets = nextRockets;

		const nextComets: Comet[] = [];
		for (const c of comets) {
			c.x += c.vx * dt;
			c.y += c.vy * dt;
			c.life -= dt;
			c.emitTimer -= dt;
			if (c.emitTimer <= 0) {
				c.emitTimer = 0.022;
				for (let k = 0; k < 2; k++) {
					if (particles.length >= MAX_PARTICLES) break;
					const dropMiniMeimei = meimeiActive && k === 0 && Math.random() < 0.25;
					particles.push({
						position: {
							x: c.x + (Math.random() - 0.5) * 16,
							y: c.y + (Math.random() - 0.5) * 16,
							z: 0
						},
						velocity: {
							x: -c.vx * 0.12 + (Math.random() - 0.5) * 95,
							y: -c.vy * 0.12 + (Math.random() - 0.5) * 95,
							z: 0
						},
						life: dropMiniMeimei ? 0.95 : 0.75,
						maxLife: dropMiniMeimei ? 0.95 : 0.75,
						color: BRAND_COLORS[(c.colorIdx + k) % 4],
						size: dropMiniMeimei ? 24 : 6 + Math.random() * 5,
						rotation: (Math.random() - 0.5) * 0.8,
						rotSpeed: (Math.random() - 0.5) * 7,
						is2D: true,
						gravity: 45,
						spriteIdx: dropMiniMeimei ? c.spriteIdx : undefined
					});
				}
			}
			if (c.life > 0 && c.x > -150 && c.x < width + 150 && c.y > -150 && c.y < height + 150) {
				nextComets.push(c);
			}
		}
		comets = nextComets;

		const nextDoppler: DopplerWave[] = [];
		for (const dw of dopplerWaves) {
			dw.progress += dt * 0.36;
			if (dw.progress < 1.25) nextDoppler.push(dw);
		}
		dopplerWaves = nextDoppler;

		// Periodic ambient spectacles (Comets, Doppler Waves, and Meimei "*paws at you*" Peek-a-Boos!)
		if (intensityMode !== 'chill') {
			cometTimer -= dt * (intensityMode === 'party' ? 1.35 : 0.85);
			if (cometTimer <= 0) {
				cometTimer = isFinalMinute ? 4 + Math.random() * 4 : 8.5 + Math.random() * 6;
				if (brandMode !== 'vlna' || Math.random() < 0.4) spawnComet();
			}

			dopplerTimer -= dt * (intensityMode === 'party' ? 1.25 : 0.8);
			if (dopplerTimer <= 0) {
				dopplerTimer = isFinalMinute ? 7 + Math.random() * 5 : 13 + Math.random() * 7;
				if (brandMode !== 'strela' || Math.random() < 0.4) spawnDopplerWave();
			}
		}

		if (peekabooEnabled && meimeiActive) {
			peekabooTimer -= dt * (intensityMode === 'party' ? 1.2 : 0.75);
			if (peekabooTimer <= 0) {
				peekabooTimer = isFinalMinute ? 8 + Math.random() * 4 : 13 + Math.random() * 7;
				if (!peekaboo) triggerPeekaboo(false);
			}
		}

		if (phase === 'ended') {
			finaleFireworkTimer -= dt;
			if (finaleFireworkTimer <= 0) {
				finaleFireworkTimer = 0.55 + Math.random() * 0.65;
				launchFirework(
					width * (0.12 + Math.random() * 0.76),
					height * (0.15 + Math.random() * 0.45)
				);
			}
		}

		mouseTrailCooldown = Math.max(0, mouseTrailCooldown - dt);
		updateBouncer(dt);
	}

	function drawPixelTemplate(
		c: CanvasRenderingContext2D,
		grid: readonly (readonly number[])[],
		blockSize: number,
		baseColorIdx: number
	) {
		const rows = grid.length;
		const cols = grid[0].length;
		const totalW = cols * blockSize;
		const totalH = rows * blockSize;
		const gap = blockSize * 0.92;
		const rx = Math.max(1.5, blockSize * 0.22);

		for (let r = 0; r < rows; r++) {
			for (let col = 0; col < cols; col++) {
				const cell = grid[r][col];
				if (!cell) continue;
				c.fillStyle = BRAND_COLORS[(baseColorIdx + cell - 1) % 4];
				c.beginPath();
				c.roundRect(
					-totalW / 2 + col * blockSize,
					-totalH / 2 + r * blockSize,
					gap,
					gap,
					rx
				);
				c.fill();
			}
		}
	}

	function renderScene() {
		if (!ctx || width <= 0 || height <= 0) return;

		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const targetW = Math.floor(width * dpr);
		const targetH = Math.floor(height * dpr);
		if (canvas.width !== targetW || canvas.height !== targetH) {
			canvas.width = targetW;
			canvas.height = targetH;
		}

		ctx.save();
		ctx.scale(dpr, dpr);
		ctx.translate(shakeOffset.x, shakeOffset.y);

		const cx = width / 2;
		const cy = height / 2;
		const t = performance.now() / 1000;

		// 1. Deep StřelaVlna Cosmic Background + Beat-Reactive Nebula Glow
		const bgGrad = ctx.createRadialGradient(
			cx - parallaxUI.x * 4,
			cy - parallaxUI.y * 4,
			20,
			cx,
			cy,
			Math.max(width, height) * 0.8
		);
		bgGrad.addColorStop(0, '#120534');
		bgGrad.addColorStop(0.5, '#070318');
		bgGrad.addColorStop(1, '#03010a');
		ctx.fillStyle = bgGrad;
		ctx.fillRect(-30, -30, width + 60, height + 60);

		ctx.save();
		ctx.globalCompositeOperation = 'lighter';

		const aura1 = ctx.createRadialGradient(
			cx + Math.cos(t * 0.35) * width * 0.25,
			cy + Math.sin(t * 0.28) * height * 0.2,
			10,
			cx + Math.cos(t * 0.35) * width * 0.25,
			cy + Math.sin(t * 0.28) * height * 0.2,
			Math.max(width, height) * 0.45
		);
		aura1.addColorStop(0, 'rgba(60, 0, 139, 0.26)');
		aura1.addColorStop(1, 'rgba(60, 0, 139, 0)');
		ctx.fillStyle = aura1;
		ctx.fillRect(0, 0, width, height);

		const aura2 = ctx.createRadialGradient(
			cx - Math.sin(t * 0.3) * width * 0.28,
			cy + Math.cos(t * 0.22) * height * 0.22,
			10,
			cx - Math.sin(t * 0.3) * width * 0.28,
			cy + Math.cos(t * 0.22) * height * 0.22,
			Math.max(width, height) * 0.42
		);
		aura2.addColorStop(0, 'rgba(0, 63, 136, 0.24)');
		aura2.addColorStop(1, 'rgba(0, 63, 136, 0)');
		ctx.fillStyle = aura2;
		ctx.fillRect(0, 0, width, height);

		const pulseAlpha = 0.08 + beatPulse * (isFinalTen ? 0.24 : 0.14);
		const beatGlow = ctx.createRadialGradient(
			cx,
			cy,
			10,
			cx,
			cy,
			Math.min(width, height) * (0.38 + beatPulse * 0.14)
		);
		beatGlow.addColorStop(0, activeBrandColor);
		beatGlow.addColorStop(1, 'rgba(0,0,0,0)');
		ctx.globalAlpha = Math.min(0.55, pulseAlpha);
		ctx.fillStyle = beatGlow;
		ctx.fillRect(0, 0, width, height);
		ctx.restore();

		// 2. Receding 3D StřelaVlna Portal Frames
		const sortedPortals = [...portalFrames].sort((a, b) => b.z - a.z);
		for (const frame of sortedPortals) {
			const dz = frame.z - cameraPosition.z;
			if (dz <= 1.5) continue;
			const scale = FDIST / dz;
			const fw = 36 * scale;
			const fh = 21 * scale;
			const fx = cx - cameraPosition.x * scale * 0.55;
			const fy = cy - cameraPosition.y * scale * 0.55;
			const fadeIn = Math.max(0, Math.min(1, (SPAWN_DIST + 15 - dz) / 35));
			const fadeNear = Math.max(0, Math.min(1, (dz - 2) / 8));
			const alpha = fadeIn * fadeNear * (0.16 + beatPulse * 0.12);
			if (alpha <= 0.01) continue;

			ctx.save();
			ctx.translate(fx, fy);
			ctx.rotate(frame.rotation);
			ctx.globalAlpha = alpha;
			ctx.strokeStyle = BRAND_COLORS[frame.colorIdx % 4];
			ctx.lineWidth = Math.max(1, 1.8 * (35 / dz));
			ctx.setLineDash([12, 10]);
			ctx.beginPath();
			ctx.roundRect(-fw / 2, -fh / 2, fw, fh, Math.max(6, fw * 0.04));
			ctx.stroke();
			ctx.setLineDash([]);

			const cb = Math.max(3, Math.min(18, fw * 0.025));
			const corners = [
				[-fw / 2 - cb / 2, -fh / 2 - cb / 2],
				[fw / 2 - cb / 2, -fh / 2 - cb / 2],
				[fw / 2 - cb / 2, fh / 2 - cb / 2],
				[-fw / 2 - cb / 2, fh / 2 - cb / 2]
			];
			for (let i = 0; i < 4; i++) {
				ctx.fillStyle = BRAND_COLORS[(frame.colorIdx + i) % 4];
				ctx.beginPath();
				ctx.roundRect(corners[i][0], corners[i][1], cb, cb, cb * 0.25);
				ctx.fill();
			}
			ctx.restore();
		}

		// 3. Dopplerova Vlna Sweeping Waves (with Surfing Meimeis!)
		for (const dw of dopplerWaves) {
			const cols = Math.min(44, Math.max(24, Math.floor(width / 36)));
			const stepX = width / cols;
			const headX = dw.direction === 1 ? dw.progress * width : (1 - dw.progress) * width;
			const fade =
				dw.progress < 0.15
					? dw.progress / 0.15
					: dw.progress > 0.95
						? Math.max(0, 1 - (dw.progress - 0.95) / 0.3)
						: 1;

			ctx.save();
			for (let i = 0; i <= cols; i++) {
				const px = i * stepX;
				const rel = (px - headX) * dw.direction;
				const dist = Math.abs(rel);
				const envelope = Math.exp(-dist / (width * 0.28));
				if (envelope < 0.08) continue;

				const wavelength = rel > 0 ? 38 : 78;
				const wy =
					cy +
					Math.sin(rel / wavelength - t * 7) * dw.amplitude * envelope +
					Math.cos(i * 0.35) * 14;
				const bSize = (8 + envelope * 11) * fade;
				if (bSize < 2) continue;

				const col = BRAND_COLORS[(dw.colorOffset + i) % 4];

				if (meimeiActive && i % 5 === 0 && envelope > 0.35) {
					ctx.save();
					ctx.globalAlpha = Math.min(0.92, envelope * fade * 0.95);
					ctx.translate(px, wy);
					ctx.rotate(Math.sin(t * 6 + i) * 0.22);
					drawMeimeiCard(
						ctx,
						(dw.spriteOffset + i) % MEIMEI_SPRITE_URLS.length,
						bSize * 2.4,
						col
					);
					ctx.restore();
				} else {
					ctx.globalAlpha = Math.min(0.75, envelope * fade * 0.72);
					ctx.fillStyle = col;
					ctx.beginPath();
					ctx.roundRect(px - bSize / 2, wy - bSize / 2, bSize, bSize, bSize * 0.24);
					ctx.fill();
				}
			}
			ctx.restore();
		}

		// 4. 3D Flying Meimei Cards, Pixel-Blocks, Paw Prints & Beat Cubes (Sorted Back-to-Front!)
		const sortedCubes = [...fallingCubes].sort((a, b) => b.position.z - a.position.z);
		for (const cube of sortedCubes) {
			const dz = cube.position.z - cameraPosition.z;
			if (dz <= 0.4) continue;

			const dx = cube.position.x - cameraPosition.x;
			const dy = cube.position.y - cameraPosition.y;
			const proj = FDIST / dz;
			const x = cx + dx * proj;
			const y = cy + dy * proj;

			const opacity =
				cube.shape === 'beat'
					? Math.max(0, Math.min(1, (SPAWN_DIST - dz) / 10))
					: Math.max(0, Math.min(1, (SPAWN_DIST - dz) / 22));
			if (opacity <= 0.01) continue;

			const size = proj * BASE_SIZE * cube.scale;
			if (x < -size * 4 || x > width + size * 4 || y < -size * 4 || y > height + size * 4) {
				continue;
			}

			const mainColor = BRAND_COLORS[cube.color % 4];

			// 3D volumetric ghost-block motion streak behind single, meimei & beat blocks
			if ((cube.shape === 'single' || cube.shape === 'beat' || cube.shape === 'meimei') && size > 8) {
				const ghosts = cube.shape === 'beat' ? 4 : 3;
				for (let g = ghosts; g >= 1; g--) {
					const gDz = dz + g * (cube.shape === 'beat' ? 1.8 : 2.2 * speedMultiplier);
					const gProj = FDIST / gDz;
					const gx = cx + dx * gProj;
					const gy = cy + dy * gProj;
					const gSize = gProj * BASE_SIZE * cube.scale * 0.94;
					ctx.save();
					ctx.globalAlpha = opacity * (0.16 / g);
					ctx.fillStyle = mainColor;
					ctx.translate(gx, gy);
					ctx.rotate(((cube.orientation - g * 5) * Math.PI) / 180);
					ctx.beginPath();
					ctx.roundRect(-gSize / 2, -gSize / 2, gSize, gSize, Math.max(2, gSize * 0.2));
					ctx.fill();
					ctx.restore();
				}
			}

			ctx.save();
			ctx.globalAlpha = opacity;
			ctx.translate(x, y);
			ctx.rotate((cube.orientation * Math.PI) / 180);

			if (cube.shape === 'beat') {
				ctx.save();
				ctx.globalCompositeOperation = 'lighter';
				ctx.globalAlpha = opacity * 0.38;
				ctx.fillStyle = mainColor;
				const halo = size * 1.42;
				ctx.beginPath();
				ctx.roundRect(-halo / 2, -halo / 2, halo, halo, Math.max(4, halo * 0.24));
				ctx.fill();
				ctx.restore();

				if (meimeiActive) {
					if (cube.cluster) {
						// 4-Meimei squad cluster during Final Minute & 10s milestones!
						const sub = size * 0.56;
						const offs = [
							[-sub * 0.58, -sub * 0.58],
							[sub * 0.58, -sub * 0.58],
							[sub * 0.58, sub * 0.58],
							[-sub * 0.58, sub * 0.58]
						];
						for (let k = 0; k < 4; k++) {
							ctx.save();
							ctx.translate(offs[k][0], offs[k][1]);
							drawMeimeiCard(
								ctx,
								(cube.spriteIdx + k) % MEIMEI_SPRITE_URLS.length,
								sub * 0.94,
								BRAND_COLORS[(cube.color + k) % 4]
							);
							ctx.restore();
						}
					} else {
						drawMeimeiCard(ctx, cube.spriteIdx, size, mainColor, true);
					}
				} else if (cube.cluster) {
					const sub = size * 0.52;
					const offs = [
						[-sub * 0.56, -sub * 0.56],
						[sub * 0.56, -sub * 0.56],
						[sub * 0.56, sub * 0.56],
						[-sub * 0.56, sub * 0.56]
					];
					for (let k = 0; k < 4; k++) {
						ctx.fillStyle = BRAND_COLORS[(cube.color + k) % 4];
						ctx.beginPath();
						ctx.roundRect(
							offs[k][0] - sub / 2,
							offs[k][1] - sub / 2,
							sub * 0.92,
							sub * 0.92,
							Math.max(2, sub * 0.22)
						);
						ctx.fill();
					}
				} else {
					const rx = Math.max(3, size * 0.2);
					ctx.fillStyle = mainColor;
					ctx.beginPath();
					ctx.roundRect(-size / 2, -size / 2, size, size, rx);
					ctx.fill();
				}
			} else if (cube.shape === 'meimei') {
				drawMeimeiCard(ctx, cube.spriteIdx, size, mainColor, false);
			} else if (cube.shape === 'paw') {
				drawPixelTemplate(ctx, PIXEL_TEMPLATES.paw, size * 0.28, cube.color);
			} else if (cube.shape === 'single') {
				const rx = Math.max(2, size * 0.2);
				ctx.fillStyle = mainColor;
				ctx.beginPath();
				ctx.roundRect(-size / 2, -size / 2, size, size, rx);
				ctx.fill();

				if (size > 12) {
					ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
					ctx.beginPath();
					ctx.roundRect(-size * 0.34, -size * 0.34, size * 0.32, size * 0.32, rx * 0.5);
					ctx.fill();
				}
			} else if (cube.shape === 'clump') {
				drawPixelTemplate(ctx, PIXEL_TEMPLATES.clump, size * 0.45, cube.color);
			} else if (cube.shape === 'question') {
				drawPixelTemplate(ctx, PIXEL_TEMPLATES.question, size * 0.28, cube.color);
			} else if (cube.shape === 'strela') {
				drawPixelTemplate(ctx, PIXEL_TEMPLATES.strela, size * 0.34, cube.color);
			} else if (cube.shape === 'vlna') {
				drawPixelTemplate(ctx, PIXEL_TEMPLATES.vlna, size * 0.3, cube.color);
			} else if (cube.shape === 'symbol' && cube.symbol) {
				ctx.font = `700 ${Math.max(10, size * 1.15)}px Fredoka, sans-serif`;
				ctx.textAlign = 'center';
				ctx.textBaseline = 'middle';
				ctx.fillStyle = mainColor;
				ctx.fillText(cube.symbol, 0, 0);
			}

			ctx.restore();
		}

		// 5A. Additive Neon Shockwaves & Pixel Sparks
		ctx.save();
		ctx.globalCompositeOperation = 'lighter';

		for (const sw of shockwaves) {
			ctx.save();
			ctx.globalAlpha = Math.max(0, (sw.life / sw.maxLife) * 0.7);
			ctx.strokeStyle = sw.color;
			ctx.lineWidth = sw.lineWidth * (sw.life / sw.maxLife + 0.3);
			if (sw.dashed) ctx.setLineDash([14, 10]);
			ctx.translate(sw.x, sw.y);
			ctx.beginPath();
			if (sw.roundedSquare) {
				const s = sw.radius * 1.75;
				ctx.roundRect(-s / 2, -s / 2, s, s, Math.max(12, s * 0.22));
			} else {
				ctx.arc(0, 0, sw.radius, 0, Math.PI * 2);
			}
			ctx.stroke();
			ctx.restore();
		}

		for (const p of particles) {
			if (p.spriteIdx !== undefined || p.isPaw) continue; // Drawn crisp in normal blend pass below!
			let px = 0;
			let py = 0;
			let pSize = 0;

			if (p.is2D) {
				px = p.position.x;
				py = p.position.y;
				pSize = p.size * (0.4 + 0.6 * (p.life / p.maxLife));
			} else {
				const dz = p.position.z - cameraPosition.z;
				if (dz < 0.25) continue;
				const proj = FDIST / dz;
				px = cx + (p.position.x - cameraPosition.x) * proj;
				py = cy + (p.position.y - cameraPosition.y) * proj;
				pSize = proj * BASE_SIZE * p.size;
			}

			if (pSize < 0.8 || px < -60 || px > width + 60 || py < -60 || py > height + 60) continue;

			const alpha = Math.max(0, p.life / p.maxLife);
			ctx.save();
			ctx.translate(px, py);
			ctx.rotate(p.rotation);
			ctx.globalAlpha = alpha * 0.92;
			ctx.fillStyle = p.color;
			const s = Math.min(48, pSize * 1.6);
			ctx.beginPath();
			ctx.roundRect(-s / 2, -s / 2, s, s, Math.max(1.5, s * 0.24));
			ctx.fill();

			if (s > 7) {
				ctx.fillStyle = '#ffffff';
				ctx.globalAlpha = alpha * 0.55;
				const core = s * 0.42;
				ctx.beginPath();
				ctx.roundRect(-core / 2, -core / 2, core, core, Math.max(1, core * 0.2));
				ctx.fill();
			}
			ctx.restore();
		}

		ctx.restore(); // end lighter blend

		// 5B. Crisp Photo-Clear Mini Meimei Particles, Pixel Paw Prints, Comets & Rockets
		for (const p of particles) {
			if (p.spriteIdx === undefined && !p.isPaw) continue;

			let px = 0;
			let py = 0;
			let pSize = 0;

			if (p.is2D) {
				px = p.position.x;
				py = p.position.y;
				pSize = p.size * (0.55 + 0.45 * (p.life / p.maxLife));
			} else {
				const dz = p.position.z - cameraPosition.z;
				if (dz < 0.35) continue;
				const proj = FDIST / dz;
				px = cx + (p.position.x - cameraPosition.x) * proj;
				py = cy + (p.position.y - cameraPosition.y) * proj;
				pSize = Math.min(96, proj * BASE_SIZE * p.size);
			}

			if (pSize < 3 || px < -100 || px > width + 100 || py < -100 || py > height + 100) continue;

			const alpha = Math.max(0, Math.min(1, (p.life / p.maxLife) * 1.15));
			ctx.save();
			ctx.globalAlpha = alpha;
			ctx.translate(px, py);
			ctx.rotate(p.rotation);
			if (p.spriteIdx !== undefined) {
				drawMeimeiCard(ctx, p.spriteIdx, pSize, p.color, false);
			} else if (p.isPaw) {
				drawPixelTemplate(ctx, PIXEL_TEMPLATES.paw, Math.max(2, pSize * 0.26), 0);
			}
			ctx.restore();
		}

		// Střela-Meimei Comet Heads!
		for (const c of comets) {
			const angle = Math.atan2(c.vy, c.vx);
			ctx.save();
			ctx.translate(c.x, c.y);
			if (meimeiActive) {
				// Explosion Meimei flying across the sky with a slight dynamic lean!
				ctx.rotate(Math.sin(t * 14) * 0.18 + (c.vx >= 0 ? 0.14 : -0.14));
				drawMeimeiCard(ctx, c.spriteIdx, 66, BRAND_COLORS[c.colorIdx % 4], true);
			} else {
				ctx.rotate(angle);
				drawPixelTemplate(ctx, PIXEL_TEMPLATES.strela, 8.5, c.colorIdx);
			}
			ctx.restore();
		}

		// Firework Rocket Heads
		for (const r of rockets) {
			ctx.save();
			ctx.translate(r.x, r.y);
			if (meimeiActive) {
				drawMeimeiCard(ctx, r.spriteIdx, 28, BRAND_COLORS[r.colorIdx % 4], false);
			} else {
				ctx.fillStyle = '#ffffff';
				ctx.beginPath();
				ctx.roundRect(-4, -4, 8, 8, 2);
				ctx.fill();
			}
			ctx.restore();
		}

		// 6. DVD Corner-Bouncing Meimei Snow Leopard Block!
		if (bouncerEnabled && bouncer.initialized) {
			const bx = bouncer.x + bouncer.size / 2;
			const by = bouncer.y + bouncer.size / 2;
			const col = BRAND_COLORS[bouncer.colorIdx % 4];
			const s = bouncer.size;

			ctx.save();
			ctx.translate(bx, by);
			ctx.scale(bouncer.scaleX, bouncer.scaleY);

			if (meimeiActive) {
				drawMeimeiCard(ctx, bouncer.spriteIdx, s - 8, col, true);
			} else {
				ctx.fillStyle = 'rgba(12, 6, 32, 0.72)';
				ctx.beginPath();
				ctx.roundRect(-s / 2, -s / 2, s, s, 12);
				ctx.fill();

				ctx.strokeStyle = col;
				ctx.lineWidth = 3;
				ctx.setLineDash([8, 6]);
				ctx.beginPath();
				ctx.roundRect(-s / 2, -s / 2, s, s, 12);
				ctx.stroke();
				ctx.setLineDash([]);

				drawPixelTemplate(ctx, PIXEL_TEMPLATES.question, 6.8, bouncer.colorIdx);
			}

			// Signature StřelaVlna 4 mini corner blocks
			const mc = 8;
			const offs = [
				[-s / 2 - 2, -s / 2 - 2],
				[s / 2 - mc + 2, -s / 2 - 2],
				[s / 2 - mc + 2, s / 2 - mc + 2],
				[-s / 2 - 2, s / 2 - mc + 2]
			];
			for (let i = 0; i < 4; i++) {
				ctx.fillStyle = BRAND_COLORS[(bouncer.colorIdx + i) % 4];
				ctx.beginPath();
				ctx.roundRect(offs[i][0], offs[i][1], mc, mc, 2.5);
				ctx.fill();
			}

			ctx.restore();
		}

		// 7. Final 60s / 10s Edge Vignette Pulse
		if (isFinalMinute) {
			const vigAlpha = isFinalTen ? 0.22 * beatPulse : 0.09 * beatPulse;
			if (vigAlpha > 0.01) {
				ctx.save();
				ctx.strokeStyle = activeBrandColor;
				ctx.globalAlpha = vigAlpha;
				ctx.lineWidth = isFinalTen ? 26 : 14;
				ctx.strokeRect(0, 0, width, height);
				ctx.restore();
			}
		}

		ctx.restore();
	}

	let lastFrameTime = 0;
	function animationFrame(nowMs: number) {
		animationFrameId = requestAnimationFrame(animationFrame);

		const nowSec = nowMs / 1000;
		if (lastFrameTime === 0) lastFrameTime = nowSec;
		let dt = nowSec - lastFrameTime;
		lastFrameTime = nowSec;
		if (dt > 0.1) dt = 0.1;

		syncClock(false);
		updateWorld(dt);
		renderScene();
	}

	function handleMouseMove(e: MouseEvent) {
		if (width <= 0 || height <= 0) return;
		const nx = (e.clientX / width - 0.5) * 2;
		const ny = (e.clientY / height - 0.5) * 2;
		camTargetXY = { x: nx * 5.5, y: ny * 3.8 };

		if (lastMousePos && mouseTrailCooldown <= 0 && particles.length < MAX_PARTICLES) {
			const dist = Math.hypot(e.clientX - lastMousePos.x, e.clientY - lastMousePos.y);
			if (dist > 16) {
				mouseTrailCooldown = 0.032;
				const dropTinyPaw = meimeiActive && Math.random() < 0.35;
				particles.push({
					position: { x: e.clientX, y: e.clientY, z: 0 },
					velocity: {
						x: (Math.random() - 0.5) * 60,
						y: (Math.random() - 0.5) * 60 - 20,
						z: 0
					},
					life: 0.55,
					maxLife: 0.55,
					color: BRAND_COLORS[Math.floor(Math.random() * 4)],
					size: dropTinyPaw ? 11 : 5 + Math.random() * 3.5,
					rotation: (Math.random() - 0.5) * 0.8,
					rotSpeed: 4,
					is2D: true,
					gravity: 40,
					isPaw: dropTinyPaw
				});
			}
		}
		lastMousePos = { x: e.clientX, y: e.clientY };
	}

	function handleBackgroundClick(e: MouseEvent) {
		launchFirework(e.clientX, e.clientY);
	}

	function toggleFullscreen() {
		if (typeof document === 'undefined') return;
		if (!document.fullscreenElement) {
			document.documentElement.requestFullscreen?.().catch(() => {});
		} else {
			document.exitFullscreen?.().catch(() => {});
		}
	}

	function handleKeyDown(e: KeyboardEvent) {
		const target = e.target as HTMLElement | null;
		if (
			target &&
			(target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
		) {
			if (e.key === 'Escape') showSettings = false;
			return;
		}

		if (e.key === 's' || e.key === 'S') {
			showSettings = !showSettings;
		} else if (e.key === 'Escape') {
			showSettings = false;
		} else if (e.key === ' ' || e.key === 'k' || e.key === 'K') {
			e.preventDefault();
			launchFirework(
				width * (0.2 + Math.random() * 0.6),
				height * (0.18 + Math.random() * 0.42)
			);
		} else if (e.key === 'p' || e.key === 'P') {
			triggerPeekaboo(false);
		} else if (e.key === 'c' || e.key === 'C') {
			spawnComet();
		} else if (e.key === 'w' || e.key === 'W') {
			spawnDopplerWave();
		} else if (e.key === 'b' || e.key === 'B') {
			bouncerEnabled = !bouncerEnabled;
		} else if (e.key === 'g' || e.key === 'G') {
			toggleBrainrotNow();
		} else if (e.key === 'm' || e.key === 'M') {
			soundEnabled = !soundEnabled;
		} else if (e.key === 'f' || e.key === 'F') {
			toggleFullscreen();
		}
	}

	function applyQuickDemo(seconds: number) {
		const now = new Date();
		startDateVal = formatDateForInput(new Date(now.getTime() - 60 * 1000));
		endDateVal = formatDateForInput(new Date(now.getTime() + seconds * 1000));
		prevPhase = 'running';
		syncClock(false);
	}

	function shiftEndMinutes(deltaMinutes: number) {
		const currentEnd = new Date(endDateVal);
		endDateVal = formatDateForInput(new Date(currentEnd.getTime() + deltaMinutes * 60 * 1000));
		syncClock(false);
	}

	function resetOneHour() {
		const now = new Date();
		startDateVal = formatDateForInput(now);
		endDateVal = formatDateForInput(new Date(now.getTime() + 60 * 60 * 1000));
		syncClock(false);
	}
</script>

<svelte:window onkeydown={handleKeyDown} />

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<main
	bind:clientWidth={width}
	bind:clientHeight={height}
	onmousemove={handleMouseMove}
	onclick={handleBackgroundClick}
	style="--active-accent: {activeBrandColor}; --beat-scale: {1 + beatPulse * (isFinalTen ? 0.055 : 0.022)}; --px-x: {parallaxUI.x}px; --px-y: {parallaxUI.y}px;"
>
	<canvas bind:this={canvas}></canvas>

	<!-- Stealth Top-Right Presenter Controls Toggle -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="top-controls" onclick={(e) => e.stopPropagation()}>
		{#if cornerHits > 0 && bouncerEnabled}
			<div class="corner-counter" title="Počet zásahů rohu skákací Meimei">
				🐾🎯 {cornerHits}
			</div>
		{/if}
		<button
			class="icon-btn"
			class:active={brainrotVisible}
			onclick={toggleBrainrotNow}
			title="Subway Surfers Brainrot (G)"
		>
			🚇
		</button>
		<button
			class="icon-btn"
			onclick={() => triggerPeekaboo(false)}
			title="Meimei *paws at you*! (P)"
		>
			🐾
		</button>
		<button
			class="icon-btn"
			class:active={soundEnabled}
			onclick={() => (soundEnabled = !soundEnabled)}
			title="Zvukové efekty (M)"
		>
			{soundEnabled ? '🔊' : '🔇'}
		</button>
		<button class="icon-btn" onclick={toggleFullscreen} title="Celá obrazovka (F)">
			⛶
		</button>
		<button
			class="icon-btn"
			class:active={showSettings}
			onclick={() => (showSettings = !showSettings)}
			title="Nastavení odpočtu (S)"
		>
			⚙
		</button>
	</div>

	<!-- Side-Docked Subway Surfers + Opposite-Side ASMR Brainrot Overlays -->
	{#if brainrotVisible}
		<SubwaySurfersBrainrot
			side={brainrotSide}
			{beatPulse}
			{isFinalMinute}
			{isFinalTen}
			{meimeiActive}
			meimeiAvatarUrl={meimeiClassicUrl}
			accentColor={activeBrandColor}
			onCoinMilestone={handleBrainrotCoinMilestone}
			onStunt={handleBrainrotStunt}
			onDismiss={() => (brainrotOverride = false)}
		/>
		{#if asmrEnabled}
			<AsmrBrainrot
				side={asmrSide}
				{beatPulse}
				{isFinalMinute}
				accentColor={BRAND_COLORS[(beatColorIdx + 2) % 4]}
				onSatisfyingMoment={handleAsmrSatisfying}
				onClipSwitch={handleAsmrClipSwitch}
				onDismiss={() => (asmrEnabled = false)}
			/>
		{/if}
	{/if}

	<!-- Animated Viral Meimei "*paws at you*" Glass-Tap Peek-a-Boo! -->
	{#if peekaboo && meimeiActive}
		{#key peekaboo.key}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="meimei-peekaboo edge-{peekaboo.edge}"
				style="--peek-color: {peekaboo.color};"
				onclick={(e) => {
					e.stopPropagation();
					const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
					detonateFirework2D(
						rect.left + rect.width / 2,
						rect.top + rect.height / 2,
						Math.floor(Math.random() * 4),
						EXPLOSION_MEIMEI_IDX,
						true
					);
					peekaboo = null;
				}}
				title="Klikni na Meimei pro ohňostroj!"
			>
				<div class="peek-card">
					<span class="peek-corner pc1"></span>
					<span class="peek-corner pc2"></span>
					<span class="peek-corner pc3"></span>
					<span class="peek-corner pc4"></span>
					<img src={peekaboo.animUrl} alt="Meimei snow leopard paws at you" />
				</div>
				<div class="peek-bubble">
					{peekaboo.caption}
				</div>
			</div>
		{/key}
	{/if}

	<!-- Giant Expanding Ghost Number during Final 10 Seconds -->
	{#if ghostNumber}
		{#key ghostNumber.key}
			<div class="ghost-number" style="color: {activeBrandColor};">
				{ghostNumber.text}
			</div>
		{/key}
	{/if}

	<!-- Celebratory Event Toast Banner -->
	{#if bannerToast}
		{#key bannerToast.key}
			<div class="event-toast" style="--toast-color: {bannerToast.color};">
				<span class="toast-dot"></span>
				{bannerToast.text}
				<span class="toast-dot"></span>
			</div>
		{/key}
	{/if}

	<!-- Centerpiece StřelaVlna Countdown Stage -->
	<div class="stage">
		{#if brandMode !== 'minimal'}
			<div class="brand-header">
				{#if brandMode === 'strela' || brandMode === 'both'}
					<svg class="brand-emblem strela-emblem" viewBox="0 0 199 55" fill="none">
						<path
							d="M68.7455 0H39.8C37.8017 0 36.1818 1.6416 36.1818 3.6667V14.6667C36.1818 16.6917 37.8017 18.3333 39.8 18.3333H68.7455C70.7437 18.3333 72.3636 16.6917 72.3636 14.6667V3.6667C72.3636 1.6416 70.7437 0 68.7455 0Z"
							fill="#EBAD00"
						/>
						<path
							d="M50.6545 36.6667H3.61818C1.61992 36.6667 0 38.3083 0 40.3334V51.3334C0 53.3584 1.61992 55 3.61818 55H50.6545C52.6528 55 54.2727 53.3584 54.2727 51.3334V40.3334C54.2727 38.3083 52.6528 36.6667 50.6545 36.6667Z"
							fill="#EB6E00"
						/>
						<path
							d="M180.909 0C190.901 0 199 8.2081 199 18.3333V36.6667C199 46.7918 190.901 55 180.909 55H94.0763C92.078 55 90.4545 53.3548 90.4545 51.3297V3.6702C90.4545 1.6452 92.078 0 94.0763 0H180.909ZM170.945 9.1667V45.8333H179.99C184.987 45.8333 189.036 41.7292 189.036 36.6667V18.3333C189.036 13.2707 184.987 9.1667 179.99 9.1667H170.945Z"
							fill="white"
						/>
					</svg>
				{/if}

				<span class="brand-name">{headerTitle}</span>

				{#if brandMode === 'vlna' || brandMode === 'both'}
					<svg class="brand-emblem vlna-emblem" viewBox="558 0 244 112" fill="none">
						<path
							d="M642.286 0C644.737 0 646.727 2.01014 646.727 4.48437V17.9156C646.727 20.0844 648.253 21.8989 650.28 22.3125L651.168 22.4H664.468C666.918 22.4 668.909 24.4102 668.909 26.8845V40.3155C668.909 42.7898 670.9 44.8 673.35 44.8H686.65C689.1 44.8 691.091 46.8102 691.091 49.2845V62.7155C691.091 64.8843 692.617 66.6989 694.644 67.1124L695.532 67.2H708.832C711.282 67.2 713.273 69.2102 713.273 71.6845V85.1155C713.273 87.2843 714.798 89.0989 716.825 89.5124L717.714 89.6H753.196C755.646 89.6 757.636 87.5898 757.636 85.1155V71.6845C757.636 69.2102 759.627 67.2 762.077 67.2H775.377C777.828 67.2 779.818 65.1898 779.818 62.7155V49.2845C779.818 46.8102 781.808 44.8 784.259 44.8H797.559C800.01 44.8 802 46.8102 802 49.2845V62.7155C802 65.1898 800.01 67.2 797.559 67.2H784.259C781.808 67.2 779.818 69.2102 779.818 71.6845V85.1155C779.818 87.5898 777.828 89.6 775.377 89.6H762.077C759.627 89.6 757.636 91.6102 757.636 94.0845V107.516C757.636 109.99 755.646 112 753.196 112H717.714C717.411 112 717.111 111.971 716.825 111.912C714.798 111.499 713.273 109.684 713.273 107.516V94.0845C713.273 91.6102 711.282 89.6 708.832 89.6H695.532C693.082 89.6 691.091 87.5898 691.091 85.1155V71.6845C691.091 69.2102 689.1 67.2 686.65 67.2H673.35C670.9 67.2 668.909 65.1898 668.909 62.7155V49.2845C668.909 46.8102 666.918 44.8 664.468 44.8H651.168C648.718 44.8 646.727 42.7898 646.727 40.3155V26.8845C646.727 24.4102 644.737 22.4 642.286 22.4H606.804C604.354 22.4 602.364 24.4102 602.364 26.8845V40.3155C602.364 42.7898 600.373 44.8 597.923 44.8H584.623C582.172 44.8 580.182 46.8102 580.182 49.2845V62.7155C580.182 65.1898 578.191 67.2 575.741 67.2H562.441C559.991 67.2 558 65.1898 558 62.7155V49.2845C558 46.8102 559.991 44.8 562.441 44.8H575.741C578.191 44.8 580.182 42.7898 580.182 40.3155V26.8845C580.182 24.4102 582.172 22.4 584.623 22.4H597.923C600.373 22.4 602.364 20.3899 602.364 17.9156V4.48437C602.364 2.01014 604.354 0 606.804 0H642.286Z"
							fill="#EB0072"
						/>
					</svg>
				{/if}
			</div>
		{/if}

		<!-- Phase Pill Badge with Mini Meimei Avatar & Brand Blocks -->
		<div
			class="phase-pill"
			class:urgent={isFinalMinute}
			class:overdrive={isFinalTen}
			class:ended={phase === 'ended'}
		>
			<span class="mini-block b-purple"></span>
			<span class="mini-block b-pink"></span>
			{#if meimeiActive}
				<img
					class="pill-meimei"
					src={isFinalTen || phase === 'ended' ? meimeiExplosionAnimUrl : meimeiClassicUrl}
					alt="Meimei"
				/>
			{/if}
			<span class="phase-text">{phaseSubtitle}</span>
			<span class="mini-block b-orange"></span>
			<span class="mini-block b-yellow"></span>
		</div>

		<!-- Main Countdown Card -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="clock-frame"
			class:urgent={isFinalMinute}
			class:overdrive={isFinalTen}
			class:ended={phase === 'ended'}
			onclick={(e) => {
				e.stopPropagation();
				showSettings = !showSettings;
			}}
			title="Kliknutím otevřete nastavení času"
		>
			<span class="corner-cube c1"></span>
			<span class="corner-cube c2"></span>
			<span class="corner-cube c3"></span>
			<span class="corner-cube c4"></span>

			<div class="clock-digits" style="font-size: {fontSizeVal}px;">
				<!-- Hours -->
				<div class="time-group">
					{#each hoursStr.split('') as ch, idx}
						<span class="digit-slot">
							{#key digitPopKeys[idx] ?? 0}
								<span class="digit-char">{ch}</span>
							{/key}
						</span>
					{/each}
				</div>

				<!-- Pixel-Block Colon 1 -->
				<div class="pixel-colon" style="--colon-size: {Math.max(10, fontSizeVal * 0.14)}px;">
					<span class="colon-dot" style="background-color: {BRAND_COLORS[beatColorIdx % 4]};"></span>
					<span
						class="colon-dot"
						style="background-color: {BRAND_COLORS[(beatColorIdx + 1) % 4]};"
					></span>
				</div>

				<!-- Minutes -->
				<div class="time-group">
					{#each minutesStr.split('') as ch, idx}
						<span class="digit-slot">
							{#key digitPopKeys[hoursStr.length + idx] ?? 0}
								<span class="digit-char">{ch}</span>
							{/key}
						</span>
					{/each}
				</div>

				<!-- Pixel-Block Colon 2 -->
				<div class="pixel-colon" style="--colon-size: {Math.max(10, fontSizeVal * 0.14)}px;">
					<span
						class="colon-dot"
						style="background-color: {BRAND_COLORS[(beatColorIdx + 2) % 4]};"
					></span>
					<span
						class="colon-dot"
						style="background-color: {BRAND_COLORS[(beatColorIdx + 3) % 4]};"
					></span>
				</div>

				<!-- Seconds -->
				<div class="time-group seconds-group">
					{#each secondsStr.split('') as ch, idx}
						<span class="digit-slot">
							{#key digitPopKeys[hoursStr.length + 2 + idx] ?? 0}
								<span class="digit-char">{ch}</span>
							{/key}
						</span>
					{/each}
				</div>
			</div>
		</div>

		<!-- Segmented StřelaVlna Pixel-Block Progress Bar (with Meimei leading runner!) -->
		{#if showProgressBar}
			<div class="pixel-progress" aria-hidden="true">
				{#each Array(PROGRESS_SEGMENTS) as _, i}
					{@const segColor = BRAND_COLORS[i % 4]}
					{@const isFilled = i < filledSegments}
					{@const isLeading = i === filledSegments - 1 && phase !== 'ended'}
					<span
						class="prog-block"
						class:filled={isFilled}
						class:leading={isLeading}
						style="--seg-color: {segColor};"
					>
						{#if isLeading && meimeiActive}
							<img class="prog-meimei" src={meimeiClassicUrl} alt="" />
						{/if}
					</span>
				{/each}
			</div>
		{/if}

		<!-- Glassmorphic Settings & Live Show Controls Panel -->
		{#if showSettings}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div class="settings-panel" onclick={(e) => e.stopPropagation()}>
				<div class="settings-header">
					<h4>Nastavení odpočtu & Meimei efektů 🐆🐾</h4>
					<button class="close-btn" onclick={() => (showSettings = false)}>✕</button>
				</div>

				<div class="settings-grid">
					<label>
						Začátek (Start):
						<input type="datetime-local" bind:value={startDateVal} />
					</label>
					<label>
						Konec (End):
						<input type="datetime-local" bind:value={endDateVal} />
					</label>
					<label>
						Velikost písma ({fontSizeVal}px):
						<div class="range-row">
							<input type="range" min="48" max="240" bind:value={fontSizeVal} />
							<input class="num-input" type="number" min="36" max="320" bind:value={fontSizeVal} />
						</div>
					</label>
				</div>

				<div class="settings-grid">
					<label>
						Režim leoparda Meimei:
						<select bind:value={meimeiMode}>
							<option value="max">MAX MEIMEI 🐆🔥 (všude!)</option>
							<option value="mix">Mix Meimei + StřelaVlna kostky</option>
							<option value="off">Vypnuto (jen StřelaVlna kostky)</option>
						</select>
					</label>
					<label>
						Soutěž / Hlavička:
						<select bind:value={brandMode}>
							<option value="both">Pražská střela + Dopplerova vlna</option>
							<option value="strela">Pražská střela</option>
							<option value="vlna">Dopplerova vlna</option>
							<option value="minimal">Skrýt hlavičku</option>
						</select>
					</label>
					<label>
						Intenzita efektů:
						<select bind:value={intensityMode}>
							<option value="party">MEGA PÁRTY 🎉 (pro děti)</option>
							<option value="normal">Normální ⚡</option>
							<option value="chill">Klidnější ✨</option>
						</select>
					</label>
				</div>

				<div class="settings-grid">
					<label>
						Brainrot (Subway Surfers):
						<select
							bind:value={brainrotMode}
							onchange={() => {
								brainrotOverride = null;
							}}
						>
							<option value="every-2m">Každou druhou minutu 🚇 (auto)</option>
							<option value="always">Stále zapnuto 🧠🔥</option>
							<option value="off">Vypnuto</option>
						</select>
					</label>
					<label>
						Strana Subway Surfers:
						<select bind:value={brainrotSidePref}>
							<option value="alternate">Střídat vlevo / vpravo 🔄</option>
							<option value="right">Vpravo ➡️</option>
							<option value="left">Vlevo ⬅️</option>
						</select>
					</label>
					<label>
						Vlastní podnadpis (volitelné):
						<input
							type="text"
							placeholder="např. *paws at you* připravte si tužky!"
							bind:value={customLabel}
						/>
					</label>
				</div>

				<div class="toggles-row">
					<label class="checkbox-pill">
						<input type="checkbox" bind:checked={asmrEnabled} />
						<span>🎧 ASMR video (druhá strana)</span>
					</label>
					<label class="checkbox-pill">
						<input type="checkbox" bind:checked={bouncerEnabled} />
						<span>Skákací DVD Meimei (B)</span>
					</label>
					<label class="checkbox-pill">
						<input type="checkbox" bind:checked={peekabooEnabled} />
						<span>Meimei *paws at you* vykukování</span>
					</label>
					<label class="checkbox-pill">
						<input type="checkbox" bind:checked={showProgressBar} />
						<span>Pixelový progres bar</span>
					</label>
					<label class="checkbox-pill">
						<input type="checkbox" bind:checked={soundEnabled} />
						<span>Zvukové efekty (M)</span>
					</label>
				</div>

				<div class="actions-bar">
					<div class="action-group">
						<span class="group-label">Rychlý čas:</span>
						<button onclick={() => applyQuickDemo(15)}>Demo 15s 🔥</button>
						<button onclick={() => applyQuickDemo(65)}>Demo 65s</button>
						<button onclick={() => shiftEndMinutes(-1)}>-1 min</button>
						<button onclick={() => shiftEndMinutes(1)}>+1 min</button>
						<button onclick={() => shiftEndMinutes(5)}>+5 min</button>
						<button onclick={resetOneHour}>Reset 1h</button>
					</div>
					<div class="action-group">
						<span class="group-label">Spustit Meimei efekt:</span>
						<button class="fx-btn" onclick={() => triggerPeekaboo(false)}>
							🐾 Paws at you! (P)
						</button>
						<button
							class="fx-btn"
							onclick={() =>
								launchFirework(
									width * (0.25 + Math.random() * 0.5),
									height * (0.2 + Math.random() * 0.35)
								)}
						>
							🎆 Meimei ohňostroj (Space)
						</button>
						<button class="fx-btn" onclick={spawnComet}>☄️ Kometa Meimei (C)</button>
						<button class="fx-btn" onclick={spawnDopplerWave}>🌊 Vlna Meimei (W)</button>
						<button class="fx-btn" onclick={forceCornerHitDemo}>🎯 Roh!</button>
						<button class="fx-btn" onclick={toggleBrainrotNow}>🚇 Subway Surfers (G)</button>
					</div>
				</div>
			</div>
		{/if}
	</div>

	<!-- Subtle SKRAT Team Credits Easter Egg at Bottom -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="credits" onclick={(e) => e.stopPropagation()}>
		<div
			class="skrat-trigger"
			onmouseenter={() => (creditsHovered = true)}
			onmouseleave={() => (creditsHovered = false)}
		>
			<svg viewBox="0 0 842 183" fill="none" aria-label="credits to skrat team">
				<path
					d="M841.016 3.99999V39.75H787.516V179H746.516V39.75H693.266V3.99999H841.016Z"
					fill="currentColor"
				/>
				<path
					d="M506.852 179H550.602L607.102 43.25L662.852 179H707.102L629.102 3.99999H585.352L506.852 179Z"
					fill="currentColor"
				/>
				<path
					d="M411.443 121.25H387.693V179H346.693V3.99999H431.943C444.61 3.99999 455.693 6.49999 465.193 11.5C474.693 16.3333 482.027 23.25 487.193 32.25C492.36 41.25 494.943 51.5833 494.943 63.25C494.943 76.5833 491.443 88 484.443 97.5C477.61 107 467.86 113.75 455.193 117.75L504.693 179H455.943L411.443 121.25ZM454.443 63.75C454.443 55.9167 452.027 49.8333 447.193 45.5C442.527 41.1667 435.86 39 427.193 39H387.443V88.25H427.193C436.027 88.25 442.777 86.1667 447.443 82C452.11 77.6667 454.443 71.5833 454.443 63.75Z"
					fill="currentColor"
				/>
				<path
					d="M331.295 179H278.045L216.545 109.5V179H175.795V3.99999H216.545V72.5L274.045 3.99999H324.545L250.795 89.75L331.295 179Z"
					fill="currentColor"
				/>
				<path
					d="M75.75 183C61.4167 183 47.5833 180.833 34.25 176.5C21.0833 172.167 9.66667 166.083 0 158.25L21.25 128.5C36.75 140.667 54.8333 146.75 75.5 146.75C85.8333 146.75 94 145 100 141.5C106.167 138 109.25 133.25 109.25 127.25C109.25 121.583 106.417 117.167 100.75 114C95.0833 110.833 86.0833 108.583 73.75 107.25C49.9167 104.583 32.4167 99 21.25 90.5C10.25 82 4.75 69.8333 4.75 54C4.75 43.3333 7.75 33.9167 13.75 25.75C19.75 17.5833 28.1667 11.25 39 6.75001C49.8333 2.25001 62.3333 0 76.5 0C88.6667 0 100.5 1.75 112 5.24999C123.667 8.75 133.917 13.6667 142.75 20L123.5 48.75C109.833 39.25 94.75 34.5 78.25 34.5C68.0833 34.5 59.9167 36.1667 53.75 39.5C47.75 42.8333 44.75 47.3333 44.75 53C44.75 58.5 47.3333 62.75 52.5 65.75C57.8333 68.75 66.6667 71 79 72.5C102.667 75.1667 120.333 81.0833 132 90.25C143.667 99.25 149.5 111.667 149.5 127.5C149.5 138.5 146.417 148.25 140.25 156.75C134.083 165.083 125.417 171.583 114.25 176.25C103.083 180.75 90.25 183 75.75 183Z"
					fill="currentColor"
				/>
			</svg>
		</div>

		<div class="content" class:hovered={creditsHovered}>
			<h3 class="credits-title">Credits:</h3>
			<p style="transition-delay: 0.05s">
				<span class="bold">Ondřej Urban:</span> frontend developer, designer
			</p>
			<p style="transition-delay: 0.10s">
				<span class="bold">Rostislav Kozlík:</span> backend developer
			</p>
			<p style="transition-delay: 0.15s">
				<span class="bold">Šimon Vecka:</span> on-site round hardware engineer, photographer
			</p>
			<p style="transition-delay: 0.20s">
				<span class="bold">Tomáš Jodl:</span> on-site round hardware engineer, photographer
			</p>
		</div>
	</div>
</main>

<style lang="scss">
	main {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		user-select: none;
		background-color: #050212;
	}

	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		z-index: 0;
		pointer-events: none;
	}

	/* Stealth Top-Right Controls */
	.top-controls {
		position: absolute;
		top: 18px;
		right: 22px;
		z-index: 30;
		display: flex;
		align-items: center;
		gap: 8px;
		opacity: 0.18;
		transition: opacity 0.25s ease;

		&:hover,
		&:focus-within {
			opacity: 1;
		}
	}

	.corner-counter {
		font-family: 'Fredoka', sans-serif;
		font-weight: 600;
		font-size: 14px;
		color: #fff;
		background: rgba(149, 0, 235, 0.35);
		border: 1.5px dashed var(--color-yellow);
		padding: 5px 10px;
		border-radius: 6px;
		backdrop-filter: blur(6px);
	}

	.icon-btn {
		all: unset;
		cursor: pointer;
		width: 36px;
		height: 36px;
		border-radius: 8px;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 17px;
		color: #ffffff;
		background: rgba(255, 255, 255, 0.08);
		border: 1.5px solid rgba(255, 255, 255, 0.14);
		backdrop-filter: blur(6px);
		transition: all 0.2s ease;

		&:hover,
		&.active {
			background: rgba(149, 0, 235, 0.45);
			border-color: var(--color-pink);
			transform: translateY(-2px);
		}
	}

	/* Animated Viral Meimei "*paws at you*" Peek-a-Boo Overlay */
	.meimei-peekaboo {
		position: absolute;
		z-index: 22;
		display: flex;
		align-items: center;
		gap: 14px;
		cursor: pointer;

		.peek-card {
			position: relative;
			width: 158px;
			height: 158px;
			border-radius: 22px;
			padding: 6px;
			background: rgba(14, 7, 36, 0.85);
			border: 3px dashed var(--peek-color, var(--color-pink));
			box-shadow: 0 12px 36px rgba(0, 0, 0, 0.65),
				0 0 28px color-mix(in srgb, var(--peek-color, #eb0072) 55%, transparent);
			backdrop-filter: blur(8px);

			img {
				width: 100%;
				height: 100%;
				object-fit: cover;
				border-radius: 15px;
				display: block;
			}

			.peek-corner {
				position: absolute;
				width: 11px;
				height: 11px;
				border-radius: 3px;
			}
			.pc1 {
				top: -7px;
				left: -7px;
				background: var(--color-purple);
			}
			.pc2 {
				top: -7px;
				right: -7px;
				background: var(--color-pink);
			}
			.pc3 {
				bottom: -7px;
				right: -7px;
				background: var(--color-orange);
			}
			.pc4 {
				bottom: -7px;
				left: -7px;
				background: var(--color-yellow);
			}
		}

		.peek-bubble {
			max-width: 250px;
			padding: 10px 16px;
			border-radius: 12px;
			font-family: 'Fredoka', sans-serif;
			font-size: 16px;
			font-weight: 600;
			color: #ffffff;
			background: rgba(12, 5, 32, 0.88);
			border: 2px dashed var(--peek-color, var(--color-yellow));
			box-shadow: 0 8px 25px rgba(0, 0, 0, 0.55);
			backdrop-filter: blur(10px);
		}

		&.edge-bottom-left {
			bottom: 22px;
			left: 28px;
			animation: peek-up 4.2s cubic-bezier(0.2, 1.2, 0.35, 1) forwards;
		}

		&.edge-bottom-right {
			bottom: 22px;
			right: 28px;
			flex-direction: row-reverse;
			animation: peek-up 4.2s cubic-bezier(0.2, 1.2, 0.35, 1) forwards;
		}

		&.edge-left {
			left: 20px;
			top: 44%;
			animation: peek-left 4.2s cubic-bezier(0.2, 1.2, 0.35, 1) forwards;
		}

		&.edge-right {
			right: 20px;
			top: 44%;
			flex-direction: row-reverse;
			animation: peek-right 4.2s cubic-bezier(0.2, 1.2, 0.35, 1) forwards;
		}
	}

	@keyframes peek-up {
		0% {
			opacity: 0;
			transform: translateY(190px) scale(0.8) rotate(-6deg);
		}
		14% {
			opacity: 1;
			transform: translateY(0px) scale(1.03) rotate(2deg);
		}
		22% {
			transform: translateY(4px) scale(1) rotate(0deg);
		}
		85% {
			opacity: 1;
			transform: translateY(0px) scale(1) rotate(0deg);
		}
		100% {
			opacity: 0;
			transform: translateY(190px) scale(0.85) rotate(5deg);
		}
	}

	@keyframes peek-left {
		0% {
			opacity: 0;
			transform: translateX(-220px) rotate(10deg);
		}
		14% {
			opacity: 1;
			transform: translateX(0px) rotate(-2deg);
		}
		22% {
			transform: translateX(-3px) rotate(0deg);
		}
		85% {
			opacity: 1;
			transform: translateX(0px) rotate(0deg);
		}
		100% {
			opacity: 0;
			transform: translateX(-220px) rotate(-8deg);
		}
	}

	@keyframes peek-right {
		0% {
			opacity: 0;
			transform: translateX(220px) rotate(-10deg);
		}
		14% {
			opacity: 1;
			transform: translateX(0px) rotate(2deg);
		}
		22% {
			transform: translateX(3px) rotate(0deg);
		}
		85% {
			opacity: 1;
			transform: translateX(0px) rotate(0deg);
		}
		100% {
			opacity: 0;
			transform: translateX(220px) rotate(8deg);
		}
	}

	/* Giant Expanding Ghost Number (Final 10s) */
	.ghost-number {
		position: absolute;
		z-index: 2;
		font-family: 'Fredoka', sans-serif;
		font-weight: 700;
		font-size: min(55vw, 55vh);
		line-height: 1;
		pointer-events: none;
		opacity: 0;
		animation: ghost-zoom 0.95s cubic-bezier(0.16, 1, 0.3, 1) forwards;
		filter: drop-shadow(0 0 40px currentColor);
	}

	@keyframes ghost-zoom {
		0% {
			opacity: 0.52;
			transform: scale(0.45);
		}
		100% {
			opacity: 0;
			transform: scale(1.75);
		}
	}

	/* Celebratory Toast Callout */
	.event-toast {
		position: absolute;
		top: 38px;
		z-index: 25;
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 24px;
		border-radius: 10px;
		font-family: 'Fredoka', sans-serif;
		font-size: 22px;
		font-weight: 600;
		letter-spacing: 1px;
		color: #ffffff;
		background: rgba(12, 5, 32, 0.85);
		border: 2.5px dashed var(--toast-color, var(--color-pink));
		box-shadow: 0 0 28px color-mix(in srgb, var(--toast-color, #eb0072) 55%, transparent);
		backdrop-filter: blur(10px);
		pointer-events: none;
		animation: toast-pop 0.4s cubic-bezier(0.18, 1.25, 0.4, 1) forwards;

		.toast-dot {
			width: 10px;
			height: 10px;
			border-radius: 3px;
			background: var(--toast-color, var(--color-yellow));
			animation: spin-step 1s steps(4, end) infinite;
		}
	}

	@keyframes toast-pop {
		0% {
			opacity: 0;
			transform: translateY(-22px) scale(0.82);
		}
		100% {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	/* Centerpiece Stage */
	.stage {
		position: relative;
		z-index: 10;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 18px;
		transform: translate3d(calc(var(--px-x, 0px) * -0.6), calc(var(--px-y, 0px) * -0.6), 0);
	}

	.brand-header {
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 6px 18px;
		border-radius: 10px;
		background: rgba(10, 4, 28, 0.48);
		backdrop-filter: blur(6px);
		border: 1px solid rgba(255, 255, 255, 0.1);

		.brand-emblem {
			height: 24px;
			width: auto;
			filter: drop-shadow(0 0 10px rgba(235, 0, 114, 0.45));
		}

		.vlna-emblem {
			height: 28px;
		}

		.brand-name {
			font-family: 'Lexend', sans-serif;
			font-weight: 700;
			font-size: 15px;
			letter-spacing: 2.5px;
			color: rgba(248, 247, 255, 0.88);
		}
	}

	.phase-pill {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 6px 20px;
		border-radius: 8px;
		background: rgba(16, 7, 42, 0.72);
		border: 2px dashed color-mix(in srgb, var(--active-accent) 75%, white 25%);
		backdrop-filter: blur(8px);
		box-shadow: 0 0 22px color-mix(in srgb, var(--active-accent) 30%, transparent);
		transition: border-color 0.25s ease, box-shadow 0.25s ease;

		.pill-meimei {
			width: 28px;
			height: 28px;
			border-radius: 6px;
			object-fit: cover;
			border: 1.5px solid var(--active-accent);
		}

		.phase-text {
			font-family: 'Fredoka', sans-serif;
			font-weight: 600;
			font-size: 18px;
			letter-spacing: 2.5px;
			color: #ffffff;
		}

		.mini-block {
			width: 10px;
			height: 10px;
			border-radius: 2.5px;
			display: inline-block;
		}
		.b-purple {
			background: var(--color-purple);
		}
		.b-pink {
			background: var(--color-pink);
		}
		.b-orange {
			background: var(--color-orange);
		}
		.b-yellow {
			background: var(--color-yellow);
		}

		&.urgent {
			animation: urgent-pill 0.5s ease-in-out infinite alternate;
		}

		&.overdrive {
			background: rgba(235, 0, 114, 0.28);
			transform: scale(1.08);
		}

		&.ended {
			animation: outline-cycle 2s steps(1, end) infinite;
		}
	}

	@keyframes urgent-pill {
		from {
			transform: scale(1);
		}
		to {
			transform: scale(1.05);
		}
	}

	/* Main Clock Card */
	.clock-frame {
		position: relative;
		cursor: pointer;
		padding: 18px 42px;
		border-radius: 16px;
		background: linear-gradient(
			135deg,
			rgba(20, 8, 52, 0.68) 0%,
			rgba(8, 4, 24, 0.58) 100%
		);
		backdrop-filter: blur(11px);
		outline: 3.5px dashed color-mix(in srgb, var(--active-accent) 72%, transparent);
		outline-offset: 6px;
		box-shadow:
			0 12px 45px rgba(0, 0, 0, 0.6),
			0 0 42px color-mix(in srgb, var(--active-accent) 26%, transparent),
			inset 0 0 24px rgba(255, 255, 255, 0.04);
		transform: scale(var(--beat-scale, 1));
		transition:
			outline-color 0.2s ease,
			box-shadow 0.2s ease;

		&:hover {
			outline-color: #ffffff90;
		}

		&.urgent {
			outline-width: 4.5px;
			box-shadow:
				0 12px 50px rgba(0, 0, 0, 0.6),
				0 0 65px color-mix(in srgb, var(--active-accent) 48%, transparent);
		}

		&.overdrive {
			outline-width: 5.5px;
			background: linear-gradient(
				135deg,
				rgba(60, 0, 139, 0.62) 0%,
				rgba(235, 0, 114, 0.32) 100%
			);
		}

		&.ended {
			animation:
				outline-cycle 1.6s steps(1, end) infinite,
				celebration-bob 1.2s ease-in-out infinite alternate;
		}
	}

	.corner-cube {
		position: absolute;
		width: 15px;
		height: 15px;
		border-radius: 4px;
		pointer-events: none;
		box-shadow: 0 0 12px currentColor;

		&.c1 {
			top: -12px;
			left: -12px;
			background: var(--color-purple);
			color: var(--color-purple);
			animation: color-step 4s steps(1, end) infinite;
		}
		&.c2 {
			top: -12px;
			right: -12px;
			background: var(--color-pink);
			color: var(--color-pink);
			animation: color-step 4s steps(1, end) infinite -1s;
		}
		&.c3 {
			bottom: -12px;
			right: -12px;
			background: var(--color-orange);
			color: var(--color-orange);
			animation: color-step 4s steps(1, end) infinite -2s;
		}
		&.c4 {
			bottom: -12px;
			left: -12px;
			background: var(--color-yellow);
			color: var(--color-yellow);
			animation: color-step 4s steps(1, end) infinite -3s;
		}
	}

	@keyframes color-step {
		0% {
			background: var(--color-purple);
			box-shadow: 0 0 12px var(--color-purple);
		}
		25% {
			background: var(--color-pink);
			box-shadow: 0 0 12px var(--color-pink);
		}
		50% {
			background: var(--color-orange);
			box-shadow: 0 0 12px var(--color-orange);
		}
		75% {
			background: var(--color-yellow);
			box-shadow: 0 0 12px var(--color-yellow);
		}
	}

	@keyframes outline-cycle {
		0% {
			outline-color: var(--color-purple);
			border-color: var(--color-purple);
		}
		25% {
			outline-color: var(--color-pink);
			border-color: var(--color-pink);
		}
		50% {
			outline-color: var(--color-orange);
			border-color: var(--color-orange);
		}
		75% {
			outline-color: var(--color-yellow);
			border-color: var(--color-yellow);
		}
	}

	@keyframes celebration-bob {
		from {
			transform: scale(1) rotate(-0.6deg);
		}
		to {
			transform: scale(1.04) rotate(0.6deg);
		}
	}

	.clock-digits {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.14em;
		font-family: 'Fredoka', sans-serif;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		line-height: 1;
		color: #ffffff;
	}

	.time-group {
		display: flex;
		align-items: center;
	}

	.digit-slot {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 0.66em;
		text-align: center;
	}

	.digit-char {
		display: inline-block;
		text-shadow:
			calc(var(--px-x, 0px) * 0.45 + 4px) calc(var(--px-y, 0px) * 0.45 - 7px) 0px
				color-mix(in srgb, var(--active-accent) 78%, transparent),
			0 0 28px color-mix(in srgb, var(--active-accent) 52%, transparent);
		animation: digit-pop 0.34s cubic-bezier(0.2, 1.45, 0.4, 1);
	}

	.seconds-group .digit-char {
		color: #ffffff;
	}

	@keyframes digit-pop {
		0% {
			transform: translateY(-0.14em) scale(1.22);
			color: #fff6cc;
		}
		60% {
			transform: translateY(0.02em) scale(0.96);
		}
		100% {
			transform: translateY(0) scale(1);
			color: #ffffff;
		}
	}

	/* Stacked StřelaVlna Rounded-Block Colons */
	.pixel-colon {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: calc(var(--colon-size, 14px) * 1.15);
		padding-inline: 0.04em;

		.colon-dot {
			width: var(--colon-size, 14px);
			height: var(--colon-size, 14px);
			border-radius: calc(var(--colon-size, 14px) * 0.25);
			box-shadow: 0 0 12px currentColor;
			transform: scale(var(--beat-scale, 1));
			transition: background-color 0.2s ease;
		}
	}

	/* Segmented Pixel-Block Progress Bar */
	.pixel-progress {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 10px 14px;
		border-radius: 10px;
		background: rgba(10, 4, 28, 0.58);
		backdrop-filter: blur(6px);
		border: 1px solid rgba(255, 255, 255, 0.08);
	}

	.prog-block {
		position: relative;
		width: 13px;
		height: 13px;
		border-radius: 3.5px;
		background: rgba(255, 255, 255, 0.09);
		transition:
			background-color 0.3s ease,
			transform 0.3s ease,
			box-shadow 0.3s ease;

		&.filled {
			background: var(--seg-color);
			box-shadow: 0 0 10px color-mix(in srgb, var(--seg-color) 65%, transparent);
		}

		&.leading {
			transform: scale(1.3);
			animation: lead-pulse 0.8s ease-in-out infinite alternate;
		}

		.prog-meimei {
			position: absolute;
			inset: -6px;
			width: 25px;
			height: 25px;
			border-radius: 6px;
			object-fit: cover;
			border: 2px solid var(--seg-color);
			box-shadow: 0 0 10px var(--seg-color);
		}
	}

	@keyframes lead-pulse {
		from {
			transform: scale(1.08);
			filter: brightness(1);
		}
		to {
			transform: scale(1.25);
			filter: brightness(1.25);
		}
	}

	@keyframes spin-step {
		0% {
			transform: rotate(0deg);
		}
		100% {
			transform: rotate(360deg);
		}
	}

	/* Settings Drawer */
	.settings-panel {
		margin-top: 6px;
		width: min(92vw, 780px);
		max-height: 54vh;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 16px 20px;
		border-radius: 12px;
		background: rgba(14, 7, 36, 0.92);
		backdrop-filter: blur(16px);
		border: 2px dashed rgba(149, 0, 235, 0.7);
		box-shadow: 0 16px 50px rgba(0, 0, 0, 0.78);
		color: #ffffff;
		font-family: 'Lexend', sans-serif;
		z-index: 40;
	}

	.settings-header {
		display: flex;
		align-items: center;
		justify-content: space-between;

		h4 {
			margin: 0;
			font-family: 'Fredoka', sans-serif;
			font-size: 19px;
			font-weight: 600;
			color: #ffffff;
		}

		.close-btn {
			all: unset;
			cursor: pointer;
			width: 28px;
			height: 28px;
			border-radius: 6px;
			display: flex;
			align-items: center;
			justify-content: center;
			background: rgba(255, 255, 255, 0.1);
			&:hover {
				background: var(--color-pink);
			}
		}
	}

	.settings-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
		gap: 12px;

		label {
			display: flex;
			flex-direction: column;
			gap: 5px;
			font-size: 12.5px;
			font-weight: 500;
			color: rgba(248, 247, 255, 0.82);
		}

		input[type='datetime-local'],
		input[type='text'],
		.num-input,
		select {
			padding: 7px 10px;
			border-radius: 6px;
			border: 1.5px solid rgba(255, 255, 255, 0.16);
			background: rgba(255, 255, 255, 0.08);
			color: #ffffff;
			font-family: 'Lexend', sans-serif;
			font-size: 13px;
			outline: none;

			&:focus {
				border-color: var(--color-yellow);
			}
		}

		select option {
			background: #12082e;
			color: #ffffff;
		}
	}

	.range-row {
		display: flex;
		align-items: center;
		gap: 8px;

		input[type='range'] {
			flex: 1;
			accent-color: var(--color-pink);
		}

		.num-input {
			width: 68px;
		}
	}

	.toggles-row {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}

	.checkbox-pill {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		padding: 6px 12px;
		border-radius: 8px;
		background: rgba(255, 255, 255, 0.07);
		border: 1px solid rgba(255, 255, 255, 0.14);
		font-size: 13px;
		cursor: pointer;

		input {
			accent-color: var(--color-pink);
		}

		&:hover {
			border-color: var(--color-purple);
		}
	}

	.actions-bar {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding-top: 6px;
		border-top: 1px solid rgba(255, 255, 255, 0.1);
	}

	.action-group {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;

		.group-label {
			font-size: 12px;
			color: rgba(248, 247, 255, 0.65);
			margin-right: 4px;
		}

		button {
			all: unset;
			cursor: pointer;
			padding: 5px 11px;
			border-radius: 6px;
			font-size: 12.5px;
			font-weight: 500;
			background: rgba(60, 0, 139, 0.55);
			border: 1px solid rgba(149, 0, 235, 0.55);
			color: #ffffff;
			transition: all 0.15s ease;

			&:hover {
				background: var(--color-purple);
				transform: translateY(-1px);
			}

			&.fx-btn {
				background: rgba(235, 0, 114, 0.32);
				border-color: rgba(235, 110, 0, 0.65);

				&:hover {
					background: var(--color-pink);
				}
			}
		}
	}

	/* Restored SKRAT Credits Footer */
	.credits {
		user-select: none;
		position: absolute;
		bottom: 20px;
		z-index: 15;
		width: 100%;
		display: flex;
		justify-content: center;
		pointer-events: none;

		.skrat-trigger {
			pointer-events: auto;
			width: 150px;
			color: #ffffff;
			opacity: 0.05;
			cursor: pointer;
			transition:
				opacity 0.35s ease,
				color 0.35s ease;

			&:hover {
				opacity: 0.32;
				color: var(--color-yellow);
			}

			svg {
				width: 100%;
				height: auto;
				display: block;
			}
		}

		.content {
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			position: absolute;
			top: -16px;
			transform: translateY(-100%);
			gap: 8px;
			padding: 14px 24px;
			border-radius: 10px;
			transition: all 0.45s cubic-bezier(0.215, 0.61, 0.355, 1);

			h3.credits-title {
				margin: 0;
				font-family: 'Fredoka', sans-serif;
				font-size: 22px;
				font-weight: 600;
				color: var(--color-yellow);
				transform: translateY(24px);
				opacity: 0;
				transition: all 0.4s cubic-bezier(0.55, 0.055, 0.675, 0.19);
			}

			p {
				font-family: 'Fredoka', sans-serif;
				font-size: 15px;
				font-weight: 400;
				color: rgba(248, 247, 255, 0.85);
				margin: 0;
				transform: translateY(24px);
				opacity: 0;
				transition: all 0.4s cubic-bezier(0.55, 0.055, 0.675, 0.19);

				.bold {
					font-weight: 600;
					color: var(--color-pink);
				}
			}

			&.hovered {
				backdrop-filter: blur(12px);
				background-color: rgba(14, 7, 36, 0.88);
				border: 2px dashed var(--color-purple);
				box-shadow: 0 0 25px rgba(149, 0, 235, 0.45);

				p,
				h3.credits-title {
					transition: all 0.45s cubic-bezier(0.215, 0.61, 0.355, 1);
					opacity: 1;
					transform: translateY(0px);
				}
			}
		}
	}

	@media (max-width: 768px) {
		.clock-frame {
			padding: 14px 20px;
		}
		.brand-header .brand-name {
			font-size: 12px;
			letter-spacing: 1.2px;
		}
		.pixel-progress {
			gap: 3px;
			.prog-block {
				width: 8px;
				height: 8px;
			}
		}
		.meimei-peekaboo .peek-card {
			width: 110px;
			height: 110px;
		}
	}
</style>
