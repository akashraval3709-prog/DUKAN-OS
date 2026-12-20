// Lightweight Web Audio API scanner beep + haptic feedback (no external audio files)
let audioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!audioCtx) {
    audioCtx = new AudioCtx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function beep(ctx, freq, startOffset, duration, volume = 0.14, type = 'sine') {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(volume, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration);
}

export function playScanFeedback(kind = 'success', enabled = true) {
  if (enabled) {
    try {
      const ctx = getAudioContext();
      if (ctx) {
        if (kind === 'success') {
          beep(ctx, 1320, 0, 0.085, 0.14, 'triangle');
          beep(ctx, 1760, 0.075, 0.09, 0.1, 'sine');
        } else if (kind === 'warn') {
          beep(ctx, 520, 0, 0.14, 0.13, 'sawtooth');
        } else if (kind === 'error') {
          beep(ctx, 320, 0, 0.11, 0.14, 'square');
          beep(ctx, 250, 0.13, 0.14, 0.14, 'square');
        }
      }
    } catch {
      // Audio playback blocked or unsupported
    }
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      if (kind === 'success') navigator.vibrate(45);
      else if (kind === 'warn') navigator.vibrate([70, 40, 70]);
      else navigator.vibrate([120, 50, 120]);
    }
  } catch {
    // Vibration unsupported
  }
}
