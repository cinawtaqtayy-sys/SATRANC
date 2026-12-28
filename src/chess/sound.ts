import type { SoundPack } from './types';

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let unlockBound = false;
let activeSoundPack: SoundPack = 'wood';

export const SOUND_PACK_META: Record<SoundPack, { label: string }> = {
  wood: { label: 'Ahşap' },
  arcade: { label: 'Atari' },
  minimal: { label: 'Sakin' },
  crystal: { label: 'Kristal' },
};

export function setActiveSoundPack(pack: SoundPack): void {
  activeSoundPack = pack;
}

export function getActiveSoundPack(): SoundPack {
  return activeSoundPack;
}

function ensureGraph(ctx: AudioContext): GainNode {
  if (masterGain && masterGain.context === ctx) {
    return masterGain;
  }
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-16, ctx.currentTime);
  compressor.knee.setValueAtTime(18, ctx.currentTime);
  compressor.ratio.setValueAtTime(3.2, ctx.currentTime);
  compressor.attack.setValueAtTime(0.004, ctx.currentTime);
  compressor.release.setValueAtTime(0.14, ctx.currentTime);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(1.15, ctx.currentTime);

  gain.connect(compressor);
  compressor.connect(ctx.destination);
  masterGain = gain;
  return gain;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Unlocks Web Audio immediately on the first pointer/key gesture
 * so smartboards and mobile browsers play the very first piece move.
 */
export function unlockAudio(): void {
  if (typeof window === 'undefined') return;
  const doUnlock = () => {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    try {
      const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore unlock errors
    }
    window.removeEventListener('pointerdown', doUnlock, true);
    window.removeEventListener('keydown', doUnlock, true);
    unlockBound = false;
  };

  if (!unlockBound) {
    unlockBound = true;
    window.addEventListener('pointerdown', doUnlock, true);
    window.addEventListener('keydown', doUnlock, true);
  }
}

/**
 * Generates a short filtered noise burst for realistic wooden transient clicks.
 */
function playNoiseBurst(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  duration: number,
  centerFreq: number,
  q: number,
  gainPeak: number
) {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    const env = Math.exp(-i / (sampleCount * 0.24));
    data[i] = (Math.random() * 2 - 1) * env;
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(centerFreq, startTime);
  filter.Q.setValueAtTime(q, startTime);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(Math.max(0.0001, gainPeak), startTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  noise.start(startTime);
}

/**
 * Weighted wooden piece impact with hollow board resonance + crisp top tap.
 */
function playWoodPiece(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  baseFreq: number,
  gainPeak: number,
  duration: number
) {
  const jitter = 0.94 + Math.random() * 0.12;
  const f = baseFreq * jitter;

  // Main wooden body thud
  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(f * 1.25, startTime);
  body.frequency.exponentialRampToValueAtTime(f * 0.42, startTime + duration);

  bodyGain.gain.setValueAtTime(0.0001, startTime);
  bodyGain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.005);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  body.connect(bodyGain);
  bodyGain.connect(dest);
  body.start(startTime);
  body.stop(startTime + duration + 0.02);

  // Subtle hollow wooden table resonance
  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(f * 0.58, startTime);
  sub.frequency.exponentialRampToValueAtTime(f * 0.3, startTime + duration * 1.25);
  subGain.gain.setValueAtTime(0.0001, startTime);
  subGain.gain.linearRampToValueAtTime(gainPeak * 0.44, startTime + 0.007);
  subGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 1.25);
  sub.connect(subGain);
  subGain.connect(dest);
  sub.start(startTime);
  sub.stop(startTime + duration * 1.32);

  // Crisp wood contact snap
  playNoiseBurst(ctx, dest, startTime, 0.028, f * 5.6, 2.0, gainPeak * 0.85);
}

function playTone(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  freq: number,
  type: OscillatorType,
  gainPeak: number,
  duration: number,
  endFreq?: number
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration);
  }
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(
    Math.max(0.0001, gainPeak),
    startTime + 0.012
  );
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.025);
}

export type SoundEvent =
  | 'select'
  | 'pickup'
  | 'move'
  | 'capture'
  | 'castle'
  | 'check'
  | 'checkmate'
  | 'promote'
  | 'brilliant'
  | 'great'
  | 'gambit'
  | 'blunder'
  | 'annotation'
  | 'illegal'
  | 'start'
  | 'tick'
  | 'victory'
  | 'defeat'
  | 'draw'
  | 'gameOver';

const PIECE_PITCH: Record<'p' | 'n' | 'b' | 'r' | 'q' | 'k', number> = {
  p: 1.16,
  n: 1.04,
  b: 1.0,
  r: 0.89,
  q: 0.83,
  k: 0.78,
};

export function playChessSound(
  event: SoundEvent,
  muted: boolean,
  volume = 0.78,
  pieceType?: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'
): void {
  if (muted || volume <= 0.001) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const dest = ensureGraph(ctx);
  const v = Math.max(0, Math.min(1, volume));
  const w = pieceType ? PIECE_PITCH[pieceType] : 1;
  const now = ctx.currentTime + 0.004;
  const pack = activeSoundPack;

  // Alternate sound packs for core piece interaction cues
  if (pack === 'arcade') {
    if (event === 'select' || event === 'annotation') {
      playTone(ctx, dest, now, 660, 'square', 0.06 * v, 0.04, 880);
      return;
    }
    if (event === 'pickup') {
      playTone(ctx, dest, now, 440, 'square', 0.065 * v, 0.045, 587);
      return;
    }
    if (event === 'move') {
      playTone(ctx, dest, now, 320 * w, 'square', 0.085 * v, 0.075, 220 * w);
      return;
    }
    if (event === 'capture') {
      playTone(ctx, dest, now, 520 * w, 'sawtooth', 0.1 * v, 0.055, 210 * w);
      playTone(ctx, dest, now + 0.045, 190 * w, 'square', 0.1 * v, 0.085, 95);
      return;
    }
    if (event === 'castle') {
      playTone(ctx, dest, now, 330, 'square', 0.08 * v, 0.055, 440);
      playTone(ctx, dest, now + 0.065, 440, 'square', 0.085 * v, 0.075, 554);
      return;
    }
    if (event === 'check') {
      playTone(ctx, dest, now, 587, 'square', 0.1 * v, 0.07);
      playTone(ctx, dest, now + 0.065, 880, 'square', 0.11 * v, 0.13);
      return;
    }
    if (event === 'illegal') {
      playTone(ctx, dest, now, 180, 'sawtooth', 0.1 * v, 0.09, 95);
      return;
    }
  } else if (pack === 'minimal') {
    if (event === 'select' || event === 'pickup' || event === 'annotation') {
      playTone(ctx, dest, now, 520, 'sine', 0.045 * v, 0.045, 500);
      return;
    }
    if (event === 'move') {
      playTone(ctx, dest, now, 280 * w, 'sine', 0.12 * v, 0.095, 195 * w);
      return;
    }
    if (event === 'capture') {
      playTone(ctx, dest, now, 380 * w, 'sine', 0.14 * v, 0.11, 165 * w);
      playTone(ctx, dest, now + 0.03, 560 * w, 'sine', 0.06 * v, 0.08, 420 * w);
      return;
    }
    if (event === 'castle') {
      playTone(ctx, dest, now, 260, 'sine', 0.1 * v, 0.08, 220);
      playTone(ctx, dest, now + 0.08, 330, 'sine', 0.1 * v, 0.1, 290);
      return;
    }
    if (event === 'check') {
      playTone(ctx, dest, now, 440, 'sine', 0.12 * v, 0.22);
      playTone(ctx, dest, now + 0.07, 554.37, 'sine', 0.1 * v, 0.25);
      return;
    }
  } else if (pack === 'crystal') {
    if (event === 'select' || event === 'pickup' || event === 'annotation') {
      playTone(ctx, dest, now, 1046.5, 'sine', 0.055 * v, 0.08);
      return;
    }
    if (event === 'move') {
      playTone(ctx, dest, now, 523.25 * w, 'sine', 0.11 * v, 0.13);
      playTone(ctx, dest, now, 1046.5 * w, 'sine', 0.04 * v, 0.1);
      return;
    }
    if (event === 'capture') {
      playTone(ctx, dest, now, 659.25 * w, 'sine', 0.13 * v, 0.18);
      playTone(ctx, dest, now + 0.025, 987.77 * w, 'sine', 0.09 * v, 0.2);
      playTone(ctx, dest, now + 0.04, 1567.98 * w, 'sine', 0.05 * v, 0.16);
      return;
    }
    if (event === 'castle') {
      playTone(ctx, dest, now, 523.25, 'sine', 0.1 * v, 0.14);
      playTone(ctx, dest, now + 0.085, 659.25, 'sine', 0.11 * v, 0.18);
      playTone(ctx, dest, now + 0.085, 1318.5, 'sine', 0.045 * v, 0.14);
      return;
    }
    if (event === 'check') {
      playTone(ctx, dest, now, 880, 'sine', 0.11 * v, 0.24);
      playTone(ctx, dest, now + 0.06, 1318.5, 'sine', 0.09 * v, 0.28);
      playTone(ctx, dest, now + 0.06, 1760, 'sine', 0.05 * v, 0.22);
      return;
    }
  }

  switch (event) {
    case 'select':
      playNoiseBurst(ctx, dest, now, 0.018, 1450, 2.8, 0.16 * v);
      playTone(ctx, dest, now, 520, 'sine', 0.055 * v, 0.032, 410);
      break;

    case 'pickup':
      // Light wooden lift sound when dragging a piece off the board
      playNoiseBurst(ctx, dest, now, 0.022, 1850, 2.2, 0.19 * v);
      playTone(ctx, dest, now, 320, 'triangle', 0.075 * v, 0.045, 480);
      break;

    case 'move':
      playWoodPiece(ctx, dest, now, 190 * w, 0.42 * v, 0.095);
      break;

    case 'capture':
      // Distinct clack of two wooden pieces + firmer table drop weighted by piece type
      playNoiseBurst(ctx, dest, now, 0.024, 2100 * w, 2.5, 0.4 * v);
      playWoodPiece(ctx, dest, now, 310 * w, 0.36 * v, 0.068);
      playWoodPiece(ctx, dest, now + 0.036, 152 * w, 0.52 * v, 0.125);
      break;

    case 'castle':
      // King placement followed by rook double-tap
      playWoodPiece(ctx, dest, now, 175, 0.38 * v, 0.085);
      playNoiseBurst(ctx, dest, now + 0.06, 0.032, 950, 1.5, 0.1 * v);
      playWoodPiece(ctx, dest, now + 0.115, 220, 0.42 * v, 0.09);
      break;

    case 'check':
      playWoodPiece(ctx, dest, now, 228, 0.4 * v, 0.088);
      playTone(ctx, dest, now + 0.04, 659.25, 'triangle', 0.18 * v, 0.24, 587.33);
      playTone(ctx, dest, now + 0.11, 880, 'sine', 0.13 * v, 0.28, 783.99);
      break;

    case 'promote':
      playWoodPiece(ctx, dest, now, 212, 0.35 * v, 0.075);
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        playTone(
          ctx,
          dest,
          now + 0.04 + idx * 0.058,
          f,
          'triangle',
          0.17 * v,
          0.28
        );
      });
      break;

    case 'checkmate':
      // Heavy wooden final strike + resonant triumphant chord
      playWoodPiece(ctx, dest, now, 148, 0.56 * v, 0.14);
      playNoiseBurst(ctx, dest, now, 0.032, 2200, 2.2, 0.42 * v);
      [261.63, 392.0, 493.88, 523.25, 659.25].forEach((f, idx) => {
        playTone(ctx, dest, now + 0.05 + idx * 0.06, f, 'triangle', 0.16 * v, 0.65);
        playTone(ctx, dest, now + 0.05 + idx * 0.06, f * 2, 'sine', 0.05 * v, 0.45);
      });
      break;

    case 'brilliant':
      // Bright sparkling chime for Chess.com-style Brilliant (!!) moves
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
        playTone(ctx, dest, now + idx * 0.05, f, 'sine', 0.14 * v, 0.42);
        playTone(ctx, dest, now + idx * 0.05, f * 0.5, 'triangle', 0.06 * v, 0.34);
      });
      break;

    case 'great':
      // Clean uplifting two-note chime for Great (!) moves
      playTone(ctx, dest, now, 587.33, 'sine', 0.12 * v, 0.24);
      playTone(ctx, dest, now + 0.065, 880.0, 'sine', 0.13 * v, 0.32);
      break;

    case 'gambit':
      // Dramatic plucked fifth + shimmer for recognized gambits & traps
      playTone(ctx, dest, now, 220.0, 'triangle', 0.17 * v, 0.28, 218.0);
      playTone(ctx, dest, now + 0.055, 329.63, 'triangle', 0.15 * v, 0.3);
      playTone(ctx, dest, now + 0.11, 440.0, 'sine', 0.14 * v, 0.36);
      playTone(ctx, dest, now + 0.11, 659.25, 'sine', 0.07 * v, 0.32);
      break;

    case 'blunder':
      // Soft muted descending wood-bell cue for blunders (??)
      playTone(ctx, dest, now, 220.0, 'triangle', 0.13 * v, 0.16, 185.0);
      playTone(ctx, dest, now + 0.085, 164.81, 'triangle', 0.12 * v, 0.22, 130.81);
      break;

    case 'annotation':
      // Subtle crisp tap for right-click tactical arrows/rings
      playNoiseBurst(ctx, dest, now, 0.015, 2200, 3.4, 0.11 * v);
      playTone(ctx, dest, now, 680, 'sine', 0.04 * v, 0.03, 760);
      break;

    case 'illegal':
      playTone(ctx, dest, now, 150, 'triangle', 0.2 * v, 0.085, 105);
      playTone(ctx, dest, now + 0.072, 118, 'triangle', 0.17 * v, 0.095, 88);
      break;

    case 'start':
      playWoodPiece(ctx, dest, now, 165, 0.3 * v, 0.085);
      playTone(ctx, dest, now + 0.045, 392.0, 'triangle', 0.14 * v, 0.2);
      playTone(ctx, dest, now + 0.115, 523.25, 'triangle', 0.16 * v, 0.3);
      break;

    case 'tick':
      playNoiseBurst(ctx, dest, now, 0.016, 2500, 4.0, 0.15 * v);
      playTone(ctx, dest, now, 980, 'sine', 0.05 * v, 0.025);
      break;

    case 'victory':
    case 'gameOver':
      [392.0, 493.88, 587.33, 783.99].forEach((f, idx) => {
        playTone(ctx, dest, now + idx * 0.085, f, 'triangle', 0.18 * v, 0.56);
        playTone(ctx, dest, now + idx * 0.085, f * 2, 'sine', 0.07 * v, 0.42);
      });
      break;

    case 'defeat':
      [392.0, 349.23, 311.13, 261.63].forEach((f, idx) => {
        playTone(ctx, dest, now + idx * 0.1, f, 'triangle', 0.17 * v, 0.42);
      });
      break;

    case 'draw':
      [392.0, 440.0, 523.25].forEach((f, idx) => {
        playTone(ctx, dest, now + idx * 0.09, f, 'sine', 0.14 * v, 0.45);
      });
      break;
  }
}
