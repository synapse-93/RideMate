"use client";

interface WebkitWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

let audioCtx: AudioContext | null = null;
let ringIntervalId: ReturnType<typeof setInterval> | null = null;
let vibrateIntervalId: ReturnType<typeof setInterval> | null = null;
let isRinging = false;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (audioCtx) return audioCtx;
  const Ctor =
    window.AudioContext ?? (window as WebkitWindow).webkitAudioContext;
  if (!Ctor) return null;
  audioCtx = new Ctor();
  return audioCtx;
}

/**
 * Unlocks Web Audio on the first user gesture so incoming SOS calls can ring immediately.
 */
export async function unlockAudio(): Promise<boolean> {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    return ctx.state === "running";
  } catch {
    return false;
  }
}

function playDualToneBurst(ctx: AudioContext): void {
  const now = ctx.currentTime;

  // WhatsApp-call style double pulse cadence (440Hz + 523.25Hz warm chord)
  const pulses = [0, 0.36];
  for (const offset of pulses) {
    const start = now + offset;
    const stop = start + 0.28;

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const gain = ctx.createGain();

    oscA.type = "sine";
    oscB.type = "sine";
    oscA.frequency.setValueAtTime(440, start);
    oscB.frequency.setValueAtTime(523.25, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.15, stop - 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, stop);

    oscA.connect(gain);
    oscB.connect(gain);
    gain.connect(ctx.destination);

    oscA.start(start);
    oscB.start(start);
    oscA.stop(stop);
    oscB.stop(stop);
  }
}

function triggerVibrationPattern(): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate([450, 200, 450, 900]);
    } catch {
      // Ignore unsupported vibration calls
    }
  }
}

/**
 * Starts a looping WhatsApp-call-style ringtone + vibration pattern.
 * Returns `true` if audio is actively playing, `false` if browser autoplay blocked it.
 */
export async function startSosRingtone(): Promise<boolean> {
  const ctx = getOrCreateAudioContext();
  let audioRunning = false;

  if (ctx) {
    try {
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      audioRunning = ctx.state === "running";
    } catch {
      audioRunning = false;
    }
  }

  if (isRinging) {
    return audioRunning;
  }
  isRinging = true;

  if (ctx && audioRunning) {
    playDualToneBurst(ctx);
  }
  triggerVibrationPattern();

  ringIntervalId = setInterval(() => {
    if (!isRinging) return;
    if (ctx && ctx.state === "running") {
      playDualToneBurst(ctx);
    }
  }, 2200);

  vibrateIntervalId = setInterval(() => {
    if (!isRinging) return;
    triggerVibrationPattern();
  }, 2200);

  return audioRunning;
}

export function stopSosRingtone(): void {
  isRinging = false;
  if (ringIntervalId !== null) {
    clearInterval(ringIntervalId);
    ringIntervalId = null;
  }
  if (vibrateIntervalId !== null) {
    clearInterval(vibrateIntervalId);
    vibrateIntervalId = null;
  }
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore
    }
  }
}

/**
 * Plays a gentle, short double-beep scooter chime for the subtle header logo Easter egg.
 */
export async function playHornEasterEgg(): Promise<void> {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    for (const offset of [0, 0.16]) {
      const start = now + offset;
      const stop = start + 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(offset === 0 ? 587.33 : 783.99, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, stop);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(stop);
    }
  } catch {
    // Ignore unsupported audio contexts
  }
}

/**
 * Plays a crisp, pleasant two-note chime when a standard ride/message/SOS notification arrives.
 */
export async function playNotificationChime(urgent = false): Promise<void> {
  const ctx = getOrCreateAudioContext();
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.vibrate === "function"
  ) {
    try {
      navigator.vibrate(urgent ? [180, 90, 220] : [60]);
    } catch {
      // Ignore
    }
  }
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    const notes = urgent ? [659.25, 880, 659.25] : [523.25, 659.25];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.11;
      const stop = start + 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(urgent ? 0.14 : 0.09, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, stop);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(stop);
    });
  } catch {
    // Ignore
  }
}
