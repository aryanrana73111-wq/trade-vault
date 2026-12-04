/**
 * TradeVault Celebration Audio Engine
 * Uses Web Audio API for short, professional success chimes and winner celebration fanfare.
 * No external network audio dependencies.
 */

const STORAGE_KEY = 'tradevault_celebration_sound';
const WINNER_SOUND_KEY = 'tradevault_winner_celebration_sound';

export function isCelebrationSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const val = localStorage.getItem(STORAGE_KEY);
  return val === null ? true : val === 'true';
}

export function setCelebrationSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, String(enabled));
}

export function isWinnerCelebrationSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const val = localStorage.getItem(WINNER_SOUND_KEY);
  if (val !== null) return val === 'true';
  return isCelebrationSoundEnabled();
}

export function setWinnerCelebrationSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(WINNER_SOUND_KEY, String(enabled));
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Plays a short, uplifting, professional 4-note chord chime (C5 -> E5 -> G5 -> C6).
 * Safe, subtle, harmonic, ~0.9s duration.
 */
export function playTradeSaveChime(): void {
  if (!isCelebrationSoundEnabled()) return;

  if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    const notes = [
      { freq: 523.25, start: 0, duration: 0.7, gain: 0.10 },
      { freq: 659.25, start: 0.08, duration: 0.75, gain: 0.12 },
      { freq: 783.99, start: 0.16, duration: 0.85, gain: 0.14 },
      { freq: 1046.50, start: 0.24, duration: 1.0, gain: 0.15 }
    ];

    notes.forEach(({ freq, start, duration, gain }) => {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + start);

      gainNode.gain.setValueAtTime(0, now + start);
      gainNode.gain.linearRampToValueAtTime(gain, now + start + 0.04);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(now + start);
      osc.stop(now + start + duration + 0.05);
    });
  } catch {
    // Autoplay or audio permission restrictions handled gracefully
  }
}

/**
 * Plays a tasteful, warm victorious fanfare chime when a verified Final Winner is crowned.
 * Respects mute preference, prefers-reduced-motion, and browser autoplay policies.
 * Returns true if audio playback started, false if muted or blocked by autoplay policy.
 */
export async function playWinnerCelebrationFanfare(forcePlay = false): Promise<boolean> {
  if (!forcePlay && !isWinnerCelebrationSoundEnabled()) return false;

  if (
    !forcePlay &&
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return false;
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }

    if (ctx.state !== 'running') {
      return false;
    }

    const now = ctx.currentTime;

    // Warm triumphant arpeggio + resolved major-9 chord: G4 -> C5 -> E5 -> G5 -> B5 -> C6
    const notes: { freq: number; start: number; duration: number; gain: number; type: OscillatorType }[] = [
      { freq: 392.0, start: 0.0, duration: 0.55, gain: 0.08, type: 'triangle' },
      { freq: 523.25, start: 0.1, duration: 0.7, gain: 0.10, type: 'sine' },
      { freq: 659.25, start: 0.2, duration: 0.85, gain: 0.11, type: 'sine' },
      { freq: 783.99, start: 0.3, duration: 1.0, gain: 0.12, type: 'sine' },
      { freq: 987.77, start: 0.42, duration: 1.1, gain: 0.09, type: 'sine' },
      { freq: 1046.5, start: 0.52, duration: 1.45, gain: 0.14, type: 'triangle' },
      // Soft harmonic bass anchor
      { freq: 261.63, start: 0.52, duration: 1.35, gain: 0.06, type: 'sine' },
    ];

    notes.forEach(({ freq, start, duration, gain, type }) => {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);

      gainNode.gain.setValueAtTime(0, now + start);
      gainNode.gain.linearRampToValueAtTime(gain, now + start + 0.04);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(now + start);
      osc.stop(now + start + duration + 0.06);
    });

    return true;
  } catch {
    return false;
  }
}
