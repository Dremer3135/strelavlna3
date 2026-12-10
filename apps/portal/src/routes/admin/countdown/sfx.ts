// Synthesized Web Audio API sound effects & pixel-art templates for the StřelaVlna countdown.
// Muted by default so it never surprises presenters; zero external audio files required.

export const BRAND_COLORS = ['#9500EB', '#EB0072', '#EB6E00', '#EBAD00'] as const;
export const BRAND_BLUE = '#3c008b';
export const BRAND_LIGHTBLUE = '#003F88';

// Authentic StřelaVlna pixel-block templates (inspired by blocks_clumped.svg, questionmark_*.svg, strela.svg, vlna.svg)
export const PIXEL_TEMPLATES = {
	// blocks_clumped.svg (4x2 staggered)
	clump: [
		[0, 2, 0, 0],
		[3, 0, 1, 0]
	],
	// questionmark_*.svg (4x7)
	question: [
		[0, 1, 1, 0],
		[1, 0, 0, 1],
		[0, 0, 0, 1],
		[0, 0, 1, 0],
		[0, 1, 0, 0],
		[0, 0, 0, 0],
		[0, 1, 0, 0]
	],
	// strela.svg inspired pixel dart
	strela: [
		[0, 1, 0, 1, 1, 0],
		[0, 0, 0, 1, 0, 1],
		[1, 1, 0, 1, 1, 0]
	],
	// vlna.svg inspired pixel wave
	vlna: [
		[0, 0, 1, 1, 0, 0, 0, 0],
		[0, 1, 0, 0, 1, 0, 0, 1],
		[1, 0, 0, 0, 0, 1, 1, 0]
	],
	// StřelaVlna pixel toe-beans paw print for Meimei "*paws at you*"!
	paw: [
		[0, 1, 0, 2, 0],
		[3, 0, 0, 0, 4],
		[0, 1, 2, 1, 0],
		[1, 2, 3, 2, 1]
	]
} as const;

export const STEM_SYMBOLS = ['π', '∑', 'Δ', 'λ', '√', '∞', 'Ω', 'φ', '∫', '?!', '★'] as const;

class CountdownAudio {
	private ctx: AudioContext | null = null;
	public enabled = false;

	private ensureContext(): AudioContext | null {
		if (!this.enabled || typeof window === 'undefined') return null;
		if (!this.ctx) {
			const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
			if (AudioCtx) {
				this.ctx = new AudioCtx();
			}
		}
		if (this.ctx && this.ctx.state === 'suspended') {
			this.ctx.resume().catch(() => {});
		}
		return this.ctx;
	}

	private tone(
		freq: number,
		duration: number,
		type: OscillatorType = 'triangle',
		volume = 0.08,
		delay = 0,
		slideTo?: number
	) {
		const ctx = this.ensureContext();
		if (!ctx) return;

		const now = ctx.currentTime + delay;
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();

		osc.type = type;
		osc.frequency.setValueAtTime(freq, now);
		if (slideTo !== undefined) {
			osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
		}

		gain.gain.setValueAtTime(0.0001, now);
		gain.gain.linearRampToValueAtTime(volume, now + 0.008);
		gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

		osc.connect(gain);
		gain.connect(ctx.destination);

		osc.start(now);
		osc.stop(now + duration + 0.02);
	}

	playTick(secondsLeft: number) {
		if (!this.enabled) return;
		if (secondsLeft <= 10 && secondsLeft > 0) {
			// Escalating hype beep in final 10 seconds
			const pitch = 520 + (10 - secondsLeft) * 45;
			this.tone(pitch, 0.14, 'square', 0.07, 0, pitch * 1.12);
			this.tone(pitch * 0.5, 0.16, 'triangle', 0.08, 0);
		} else if (secondsLeft > 0 && secondsLeft % 60 === 0) {
			// Minute milestone chord
			this.tone(523.25, 0.18, 'triangle', 0.07, 0);
			this.tone(659.25, 0.18, 'triangle', 0.07, 0.06);
			this.tone(783.99, 0.25, 'triangle', 0.08, 0.12);
		} else {
			// Subtle soft woodblock-like synth tick
			const notes = [330, 392, 440, 493.88];
			const f = notes[Math.abs(secondsLeft) % 4];
			this.tone(f, 0.06, 'sine', 0.035, 0, f * 0.7);
		}
	}

	playBounce() {
		if (!this.enabled) return;
		this.tone(280 + Math.random() * 120, 0.07, 'sine', 0.03, 0, 480);
	}

	playCornerJackpot() {
		if (!this.enabled) return;
		const arp = [523.25, 659.25, 783.99, 1046.5, 1318.5];
		arp.forEach((n, i) => {
			this.tone(n, 0.22, 'square', 0.06, i * 0.065);
			this.tone(n * 0.5, 0.24, 'triangle', 0.06, i * 0.065);
		});
	}

	playFirework() {
		if (!this.enabled) return;
		const base = 360 + Math.random() * 260;
		this.tone(base, 0.16, 'sine', 0.05, 0, base * 1.8);
		this.tone(base * 1.5, 0.2, 'triangle', 0.04, 0.05, base * 0.6);
	}

	playPawTap() {
		if (!this.enabled) return;
		// Cute chirpy meow + double glass-tap boop
		this.tone(580, 0.14, 'sine', 0.05, 0, 860);
		this.tone(860, 0.18, 'triangle', 0.045, 0.11, 520);
		this.tone(240, 0.05, 'sine', 0.04, 0.28, 160);
		this.tone(260, 0.05, 'sine', 0.04, 0.42, 170);
	}

	playCoin(combo = 0) {
		if (!this.enabled) return;
		// Crisp Subway Surfers-style coin pickup ping with rising combo pitch
		const pitch = 920 + Math.min(combo, 12) * 38;
		this.tone(pitch, 0.06, 'sine', 0.032, 0);
		this.tone(pitch * 1.33, 0.09, 'triangle', 0.036, 0.035);
	}

	playBrainrotEnter() {
		if (!this.enabled) return;
		// Energetic subway-whistle + arcade power-up arpeggio
		this.tone(440, 0.08, 'square', 0.045, 0);
		this.tone(554.37, 0.08, 'square', 0.045, 0.06);
		this.tone(659.25, 0.09, 'square', 0.05, 0.12);
		this.tone(880, 0.18, 'triangle', 0.06, 0.18, 1174.66);
	}

	playSurfBoost() {
		if (!this.enabled) return;
		// Hoverboard / jetpack whoosh chime
		this.tone(320, 0.16, 'sawtooth', 0.035, 0, 960);
		this.tone(640, 0.14, 'triangle', 0.04, 0.06, 1280);
	}

	playAsmrPop(step = 0) {
		if (!this.enabled) return;
		// Soft rounded silicone pop-it / bubble pop
		const base = 340 + (step % 8) * 42;
		this.tone(base, 0.055, 'sine', 0.035, 0, base * 1.9);
	}

	playAsmrCrunch() {
		const ctx = this.ensureContext();
		if (!ctx) return;
		// Short bandpass-filtered white noise burst for crisp soap / kinetic sand slicing
		const dur = 0.085;
		const sampleCount = Math.floor(ctx.sampleRate * dur);
		const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
		const data = buffer.getChannelData(0);
		for (let i = 0; i < sampleCount; i++) {
			const env = 1 - i / sampleCount;
			data[i] = (Math.random() * 2 - 1) * env * env;
		}
		const src = ctx.createBufferSource();
		src.buffer = buffer;

		const filter = ctx.createBiquadFilter();
		filter.type = 'bandpass';
		filter.frequency.value = 1800 + Math.random() * 1400;
		filter.Q.value = 1.6;

		const gain = ctx.createGain();
		gain.gain.value = 0.05;

		src.connect(filter);
		filter.connect(gain);
		gain.connect(ctx.destination);
		src.start();
	}

	playFinaleFanfare() {
		if (!this.enabled) return;
		const melody = [
			{ f: 523.25, d: 0.15, t: 0 },
			{ f: 659.25, d: 0.15, t: 0.12 },
			{ f: 783.99, d: 0.15, t: 0.24 },
			{ f: 1046.5, d: 0.45, t: 0.36 }
		];
		for (const m of melody) {
			this.tone(m.f, m.d, 'square', 0.08, m.t);
			this.tone(m.f * 0.5, m.d + 0.08, 'triangle', 0.09, m.t);
		}
	}
}

export const sfx = new CountdownAudio();
