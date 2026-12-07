import type { SoundEvent } from './settings';

interface Tone {
	frequency: number;
	/** 指定すると終わりへ向けて周波数を滑らせる */
	to?: number;
	start?: number;
	duration: number;
	type?: OscillatorType;
	gain: number;
}

function tone(ctx: AudioContext, out: AudioNode, spec: Tone) {
	const t = ctx.currentTime + (spec.start ?? 0);
	const osc = ctx.createOscillator();
	const env = ctx.createGain();
	osc.type = spec.type ?? 'sine';
	osc.frequency.setValueAtTime(spec.frequency, t);
	if (spec.to) osc.frequency.exponentialRampToValueAtTime(spec.to, t + spec.duration);
	// exponentialRamp は0へ向かえないので、ごく小さい値を下限にする。
	env.gain.setValueAtTime(0.0001, t);
	env.gain.exponentialRampToValueAtTime(spec.gain, t + 0.005);
	env.gain.exponentialRampToValueAtTime(0.0001, t + spec.duration);
	osc.connect(env).connect(out);
	osc.start(t);
	osc.stop(t + spec.duration + 0.02);
}

/** 基音に弱い倍音を重ねたベル風の音。 */
function bell(
	ctx: AudioContext,
	out: AudioNode,
	frequency: number,
	start: number,
	duration: number,
) {
	const gain = 0.25;
	tone(ctx, out, { frequency, start, duration, gain });
	tone(ctx, out, {
		frequency: frequency * 2.01,
		start,
		duration: duration * 0.6,
		gain: gain * 0.35,
	});
	tone(ctx, out, {
		frequency: frequency * 3.02,
		start,
		duration: duration * 0.3,
		gain: gain * 0.15,
	});
}

/** 効果音。計画時に試聴して選んだ合成音（design.md）。 */
export function playEffect(ctx: AudioContext, out: AudioNode, event: SoundEvent) {
	switch (event) {
		case 'notify':
			bell(ctx, out, 784, 0, 0.35);
			bell(ctx, out, 1175, 0.08, 0.45);
			return;
		case 'post':
			tone(ctx, out, { frequency: 600, to: 1200, duration: 0.14, type: 'triangle', gain: 0.35 });
			return;
		case 'react':
			tone(ctx, out, { frequency: 500, to: 900, duration: 0.08, gain: 0.4 });
			tone(ctx, out, { frequency: 900, to: 700, start: 0.08, duration: 0.12, gain: 0.3 });
			return;
		case 'feed':
			tone(ctx, out, { frequency: 1320, duration: 0.06, gain: 0.25 });
			tone(ctx, out, { frequency: 1760, start: 0.06, duration: 0.09, gain: 0.2 });
			return;
	}
}
