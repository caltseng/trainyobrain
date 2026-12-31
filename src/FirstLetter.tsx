import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ArcadePlay } from './arcade.ts';
import { CorrectCelebration } from './CorrectCelebration.tsx';
import { RetryFeedback, useWrongAnswer } from './RetryFeedback.tsx';
import { useGameClock, useGamePaused, usePracticeComplete } from './GameRules.tsx';
import { GameSoundToggle, useGameSound } from './GameSound.tsx';
import { drawFirstLetter } from './first-letter.ts';
import { advanceDelay, preventRepeatActivation, secondsLabel, timeSince } from './timing.ts';
import { focusGameControl, focusVisibleGameControl } from './focus.ts';

type Play = Omit<ArcadePlay<never>, 'settings'>;
const promptText = 'Pick the first letter or combo';

export function FirstLetter({ arcade, focusOnStart = false }: { arcade?: Play; focusOnStart?: boolean }) {
  const { play, cancel } = useGameSound();
  const gameNow = useGameClock();
  const paused = useGamePaused();
  const practiceComplete = usePracticeComplete();
  const [prompt, setPrompt] = useState(() => drawFirstLetter(new Set()));
  const [wrongAnswer, retry, clearRetry] = useWrongAnswer<string>(arcade?.onWrongAnswer);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [imageStatus, setImageStatus] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const used = useRef(new Set<string>());
  const started = useRef(0);
  const choices = useRef<HTMLDivElement>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const focusNext = useRef<'start' | 'advance' | null>(focusOnStart || arcade ? 'start' : null);
  const pressedPrompt = useRef<typeof prompt | null>(null);
  const solved = elapsed !== null;
  const ready = imageStatus !== 'loading';

  useLayoutEffect(() => {
    if (!ready) return;
    pressedPrompt.current = null;
    started.current = gameNow();
  }, [ready, gameNow]);

  useLayoutEffect(() => {
    if (!ready || paused) return;
    if (focusNext.current === 'advance') focusVisibleGameControl(choices.current, feedback.current);
    else if (focusNext.current === 'start') focusGameControl(firstChoice.current);
    focusNext.current = null;
  }, [ready, paused]);

  useLayoutEffect(() => {
    if (solved) feedback.current?.focus({ preventScroll: true });
  }, [solved]);

  useEffect(() => {
    if (paused || !solved || arcade?.finished) return;
    const timer = window.setTimeout(() => {
      cancel();
      if (arcade) used.current.add(prompt.word);
      focusNext.current = 'advance';
      setPrompt(drawFirstLetter(arcade ? used.current : new Set([prompt.word])));
      setElapsed(null);
      setRevealed(false);
      setImageStatus('loading');
    }, advanceDelay);
    return () => window.clearTimeout(timer);
  }, [paused, solved, arcade, prompt, cancel]);

  return (
    <section className="play-area first-letter" data-game="firstletter"
      aria-labelledby="first-letter-prompt" onKeyDown={preventRepeatActivation}>
      <div className="game-prompt">
        <h2 id="first-letter-prompt">{promptText}</h2>
        <GameSoundToggle />
      </div>
      <div className="first-letter-picture correct-host">
        {imageStatus === 'failed'
          ? <p className="first-letter-fallback" role="status">Picture unavailable. The word is <strong>{prompt.word}</strong>.</p>
          : <img key={prompt.word} src={`./first-letter/${prompt.word.replaceAll(' ', '-')}.svg`} width="160" height="160"
            alt="Mystery picture. Use Show word to find out what it is."
            onLoad={() => setImageStatus('loaded')} onError={() => setImageStatus('failed')} />}
        {solved && <CorrectCelebration board="firstletter" />}
      </div>
      <div className="first-letter-name">
        <button type="button" aria-disabled={imageStatus !== 'loaded'} onClick={() => {
          if (imageStatus === 'loaded') setRevealed(true);
        }}
          aria-controls="first-letter-word">Show word</button>
        <span id="first-letter-word" role="status">{revealed ? prompt.word : ''}</span>
      </div>
      <div className="frame-choices first-letter-choices" role="group" aria-label="Letter choices" ref={choices}>
        {prompt.choices.map((choice, index) => (
          <button key={index} type="button" ref={index === 0 ? firstChoice : undefined}
            disabled={!ready || solved} data-correct={solved && choice === prompt.answer}
            data-retry={wrongAnswer?.value === choice || undefined}
            onPointerDown={() => { pressedPrompt.current = prompt; }}
            onClick={(event) => {
              if (!ready || solved || paused || (event.detail !== 0 && pressedPrompt.current !== prompt)) return;
              arcade?.onAnswer(`${promptText}: ${prompt.word}`, choice, prompt.answer);
              if (choice !== prompt.answer) {
                retry(choice);
                play('retry');
                return;
              }
              clearRetry();
              const duration = timeSince(started.current, gameNow());
              setElapsed(duration);
              if (arcade) arcade.onComplete(duration);
              else practiceComplete?.();
              play('correct');
            }}>
            {choice}
          </button>
        ))}
      </div>
      <div className="frame-feedback" role="status" tabIndex={-1} ref={feedback}>
        {solved ? <><strong>Correct!</strong><span>{secondsLabel(elapsed)}</span></>
          : wrongAnswer && <RetryFeedback key={wrongAnswer.revision} />}
      </div>
    </section>
  );
}
