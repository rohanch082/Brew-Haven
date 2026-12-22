/** Small Web Audio chime used for new-order alerts on the staff screen. */

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (audioContext) return audioContext;
  try {
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioContext = new Ctor();
    return audioContext;
  } catch {
    return null;
  }
}

/** Call from a user gesture so browsers allow the alert tone later. */
export function primeChime(): void {
  const context = getAudioContext();
  if (!context) return;
  if (context.state === 'suspended') {
    void context.resume().catch(() => undefined);
  }
}

/** Plays a gentle three-note "ding-dong" chime. Fails silently if audio is unavailable. */
export function playChime(): void {
  const context = getAudioContext();
  if (!context) return;
  try {
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    const start = context.currentTime + 0.04;
    const notes = [
      { frequency: 659.25, at: 0 },
      { frequency: 880, at: 0.16 },
      { frequency: 1046.5, at: 0.32 },
    ];
    notes.forEach(({ frequency, at }) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start + at);
      gain.gain.exponentialRampToValueAtTime(0.2, start + at + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 0.55);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start + at);
      oscillator.stop(start + at + 0.6);
    });
  } catch {
    /* Audio is a nice-to-have; never block order handling because of it. */
  }
}
