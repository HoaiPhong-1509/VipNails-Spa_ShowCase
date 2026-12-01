export const AUDIO_SESSION_STORAGE_KEY = 'vip_realtime_audio_enabled';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readSessionAudioEnabled(storage?: StorageLike | null): boolean {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.sessionStorage
          : null;
    if (!target) return false;
    return target.getItem(AUDIO_SESSION_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeSessionAudioEnabled(
  enabled: boolean,
  storage?: StorageLike | null,
): void {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.sessionStorage
          : null;
    if (!target) return;
    target.setItem(AUDIO_SESSION_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors safely
  }
}

export interface AudioContextLike {
  state: string;
  currentTime: number;
  destination: unknown;
  resume?: () => Promise<void>;
  close?: () => Promise<void>;
  createOscillator: () => {
    type: string;
    frequency: { setValueAtTime: (value: number, time: number) => void };
    connect: (dest: unknown) => void;
    start: (time: number) => void;
    stop: (time: number) => void;
  };
  createGain: () => {
    gain: {
      setValueAtTime: (value: number, time: number) => void;
      exponentialRampToValueAtTime: (value: number, time: number) => void;
    };
    connect: (dest: unknown) => void;
  };
}

export class RealtimeAudioPlayer {
  private ctx: AudioContextLike | null = null;
  private readonly createContext: () => AudioContextLike | null;

  constructor(createContext?: () => AudioContextLike | null) {
    this.createContext =
      createContext ??
      (() => {
        if (typeof window === 'undefined') return null;
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return null;
        return new AudioCtx() as unknown as AudioContextLike;
      });
  }

  private getOrCreateContext(): AudioContextLike | null {
    if (!this.ctx) {
      this.ctx = this.createContext();
    }
    return this.ctx;
  }

  /**
   * Call inside a user gesture (e.g. toggling Sound notifications ON)
   * so the browser unlocks AudioContext under autoplay policy.
   */
  unlock(): void {
    try {
      const ctx = this.getOrCreateContext();
      if (!ctx) return;
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      // Fail-safe: never throw out of user gesture
    }
  }

  private playSineTone(frequencyHz: number): void {
    try {
      const ctx = this.getOrCreateContext();
      if (!ctx) return;

      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        void ctx.resume().catch(() => {});
      }

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(frequencyHz, now);

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.18);
    } catch {
      // Audio failure must never disrupt event processing
    }
  }

  playCheckInTone(): void {
    this.playSineTone(880);
  }

  playBookingTone(): void {
    this.playSineTone(1046.5);
  }

  close(): void {
    try {
      if (this.ctx && typeof this.ctx.close === 'function') {
        void this.ctx.close().catch(() => {});
      }
    } catch {
      // Ignore cleanup errors
    } finally {
      this.ctx = null;
    }
  }
}

