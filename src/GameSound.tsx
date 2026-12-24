import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { SoundToggle } from './GameSettings.tsx';
import { readProfile, saveSoundPreference } from './profile.ts';

const cues = {
  tile: [],
  retry: [392, 330],
  group: [523, 659],
  correct: [523, 659, 784],
  victory: [523, 659, 784, 1047, [523, 659, 784, 1047]],
  arcadeBest: [523, 659, 784, 1047, 1319, [523, 784, 1047, 1568]],
  best: [523, 659, 784, 1047],
};
type Cue = keyof typeof cues;
type PlayOptions = { alreadyUnlocked?: boolean; tile?: number | 'deselect' };

function tileNote(tile: NonNullable<PlayOptions['tile']>) {
  if (tile === 'deselect') return 392;
  // Keep climbing on long GridSum chains without pushing the pitch too high.
  return [523, 659, 784][tile - 1] ?? 784 + Math.round(784 * (tile - 3) / (tile + 3));
}

function stopCue(audio: { output: GainNode | null; request: number }) {
  audio.request++;
  audio.output?.disconnect();
  audio.output = null;
}

const SoundContext = createContext<{
  enabled: boolean;
  warning: string;
  changeSound: (enabled: boolean) => void;
  prepare: () => void;
  play: (cue: Cue, options?: PlayOptions) => void;
  cancel: () => void;
  release: () => void;
  reset: () => void;
} | null>(null);

export function GameSoundProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabled] = useState(() => readProfile().preferences.sound);
  const [warning, setWarning] = useState('');
  const soundOn = useRef(enabled);
  const audio = useRef<{ context: AudioContext | null; output: GainNode | null; request: number }>({
    context: null, output: null, request: 0,
  });
  const cancel = useCallback(() => stopCue(audio.current), []);

  const release = useCallback(() => {
    const current = audio.current;
    cancel();
    const { context } = current;
    current.context = null;
    if (context && context.state !== 'closed') {
      void context.close().catch((error: unknown) => console.warn('Could not close game audio.', error));
    }
  }, [cancel]);
  useEffect(() => release, [release]);

  const play = useCallback(async (cue?: Cue, { alreadyUnlocked, tile }: PlayOptions = {}) => {
    if (!soundOn.current) return;
    const current = audio.current;
    if (cue) cancel();
    // Don't queue an unplayable cue for the next gesture (the Arcade summary is delayed).
    if (current.context?.state !== 'running' &&
        (alreadyUnlocked || (navigator.userActivation && !navigator.userActivation.isActive))) return;
    const request = current.request;
    try {
      const context = (current.context ??= new AudioContext());
      if (context.state !== 'running') await context.resume();
      if (!cue || current.request !== request || context.state !== 'running') return;
      const output = context.createGain();
      current.output = output;
      output.connect(context.destination);
      const start = context.currentTime;
      const notes = tile === undefined ? cues[cue] : [tileNote(tile), ...cues[cue]];
      notes.forEach((step, index) => {
        const when = start + 0.1 * index;
        const frequencies = typeof step === 'number' ? [step] : step;
        const isTile = tile !== undefined && index === 0;
        const duration = isTile ? 0.1 : frequencies.length > 1 ? 0.38 : 0.18;
        frequencies.forEach((note, voice) => {
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.frequency.value = note;
          gain.gain.setValueAtTime(0.001, when);
          gain.gain.exponentialRampToValueAtTime(isTile ? 0.08 : 0.16 / frequencies.length, when + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, when + duration - 0.01);
          oscillator.connect(gain).connect(output);
          oscillator.start(when);
          oscillator.stop(when + duration);
          if (index === notes.length - 1 && voice === frequencies.length - 1) {
            oscillator.onended = () => {
              if (current.output !== output) return;
              output.disconnect();
              current.output = null;
            };
          }
        });
      });
    } catch (error) {
      if (current.request !== request) return;
      console.warn('Could not play game audio.', error);
      setWarning('Sound is unavailable in this browser.');
    }
  }, [cancel]);
  const prepare = useCallback(() => { void play(); }, [play]);

  function changeSound(next: boolean) {
    soundOn.current = next;
    setEnabled(next);
    setWarning(saveSoundPreference(next));
    if (next) void play();
    else cancel();
  }

  function reset() {
    release();
    const next = readProfile().preferences.sound;
    soundOn.current = next;
    setEnabled(next);
    setWarning('');
  }

  return (
    <SoundContext.Provider value={{ enabled, warning, changeSound, prepare, play, cancel, release, reset }}>
      {children}
    </SoundContext.Provider>
  );
}

export function useGameSound() {
  const sound = useContext(SoundContext);
  if (!sound) throw new Error('GameSoundProvider is missing.');
  return sound;
}

export function GameSoundToggle() {
  const { enabled, changeSound } = useGameSound();
  return <SoundToggle enabled={enabled} onChange={changeSound} />;
}

export function GameSoundWarning() {
  const { warning } = useGameSound();
  return warning ? <p className="lobby-save-warning" role="status">{warning}</p> : null;
}
