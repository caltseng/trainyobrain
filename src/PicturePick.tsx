import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ArcadePlay } from './arcade.ts';
import { CorrectCelebration } from './CorrectCelebration.tsx';
import { useGameClock, useGamePaused, usePracticeComplete } from './GameRules.tsx';
import { GameSoundToggle, useGameSound } from './GameSound.tsx';
import { PicturePickSettings } from './GameSettings.tsx';
import { picturePickPracticeRounds, picturePickSet, type PicturePickChoices } from './picture-pick.ts';
import { RetryFeedback, useWrongAnswer } from './RetryFeedback.tsx';
import { advanceDelay, preventRepeatActivation, timeSince } from './timing.ts';
import { useGameSettings } from './use-game-settings.ts';
import { focusGameControl, focusVisibleGameControl, isInGameViewport } from './focus.ts';

type Play = Omit<ArcadePlay<never>, 'settings'>;

export function PicturePick({ arcade, initialSettings, rounds = picturePickPracticeRounds, focusOnStart = false }: {
  arcade?: ArcadePlay<PicturePickChoices>;
  initialSettings?: PicturePickChoices;
  rounds?: number;
  focusOnStart?: boolean;
}) {
  const preferences = useGameSettings('picturepick');
  const [choiceCount, setChoiceCount] = useState(arcade?.settings ?? initialSettings ?? preferences.value);
  const [draft, setDraft] = useState(choiceCount);
  const { cancel } = useGameSound();
  return <>
    <PictureSet key={choiceCount} arcade={arcade} rounds={rounds} choiceCount={choiceCount} focusOnStart={focusOnStart} />
    {!arcade && <aside className="side">
      <details className="card">
        <summary>Game settings</summary>
        <form className="settings" onSubmit={(event) => {
          event.preventDefault();
          if (preferences.save(() => draft)) return;
          cancel();
          setChoiceCount(draft);
        }}>
          <PicturePickSettings value={draft} onChange={setDraft} />
          <button type="submit">Apply settings</button>
        </form>
      </details>
    </aside>}
    {preferences.warning && <p role="status">{preferences.warning}</p>}
  </>;
}

function PictureSet({ arcade, rounds, choiceCount, focusOnStart }: {
  arcade?: Play;
  rounds: number;
  choiceCount: PicturePickChoices;
  focusOnStart: boolean;
}) {
  const [pictures, setPictures] = useState(() => picturePickSet(rounds, Math.random, choiceCount));
  const [index, setIndex] = useState(0);
  const [firstTries, setFirstTries] = useState(0);
  const [replaying, setReplaying] = useState(false);
  const practiceComplete = usePracticeComplete();
  const heading = useRef<HTMLHeadingElement>(null);
  const replay = useRef<HTMLButtonElement>(null);
  const focusSummary = useRef(false);

  useLayoutEffect(() => {
    if (index !== pictures.length) return;
    if (focusSummary.current) {
      if (isInGameViewport(heading.current)) heading.current.focus({ preventScroll: true });
      else focusGameControl(replay.current);
    }
    focusSummary.current = false;
  }, [index, pictures.length]);

  const complete = index === pictures.length;
  return (
    <section className={complete ? 'card arcade-panel arcade-summary' : 'play-area picture-pick'} data-game="picturepick"
      aria-labelledby={complete ? 'picture-pick-summary' : 'picture-pick-prompt'} onKeyDown={preventRepeatActivation}>
      <div className="game-prompt">
        {complete
          ? <h2 id="picture-pick-summary" ref={heading} tabIndex={-1}>Practice complete!</h2>
          : <h2 id="picture-pick-prompt">What is in the picture?</h2>}
        <GameSoundToggle />
      </div>
      {complete ? <>
        <p>Correct on the first try: <strong>{firstTries} of {pictures.length}</strong></p>
        <div className="arcade-summary-actions">
          <button type="button" className="primary" ref={replay} onClick={() => {
            setPictures(picturePickSet(rounds, Math.random, choiceCount));
            setFirstTries(0);
            setReplaying(true);
            setIndex(0);
          }}>Play again</button>
        </div>
      </> : <PictureRound prompt={pictures[index]} arcade={arcade}
        focusOnStart={focusOnStart || replaying} progress={arcade ? undefined : `${index + 1} of ${pictures.length}`}
        onSolved={(firstTry) => {
          if (arcade) return;
          if (firstTry) setFirstTries((count) => count + 1);
          if (index + 1 === pictures.length) practiceComplete?.();
        }}
        onAdvance={(heldFeedbackFocus) => {
          if (index + 1 === pictures.length) focusSummary.current = heldFeedbackFocus;
          setIndex(index + 1);
        }} />}
    </section>
  );
}

function PictureRound({ prompt, arcade, focusOnStart, progress, onSolved, onAdvance }: {
  prompt: ReturnType<typeof picturePickSet>[number];
  arcade?: Play;
  focusOnStart: boolean;
  progress?: string;
  onSolved: (firstTry: boolean) => void;
  onAdvance: (heldFeedbackFocus: boolean) => void;
}) {
  const { play, cancel } = useGameSound();
  const gameNow = useGameClock();
  const paused = useGamePaused();
  const [wrongAnswer, retry, clearRetry] = useWrongAnswer<string>(arcade?.onWrongAnswer);
  const [imageStatus, setImageStatus] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const [solved, setSolved] = useState(false);
  const choices = useRef<HTMLDivElement>(null);
  const firstChoice = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const started = useRef(0);
  const pendingFocus = useRef<'start' | 'advance' | null>(focusOnStart ? 'start' : null);
  const pressed = useRef(false);
  const ready = imageStatus !== 'loading';
  const finished = arcade?.finished;

  const timed = Boolean(arcade);
  useLayoutEffect(() => {
    if (ready && timed) started.current = gameNow();
  }, [ready, timed, gameNow]);

  useLayoutEffect(() => {
    if (!ready || paused) return;
    if (pendingFocus.current === 'advance') focusVisibleGameControl(choices.current, feedback.current);
    else if (pendingFocus.current === 'start') focusGameControl(firstChoice.current);
    pendingFocus.current = null;
  }, [ready, paused]);

  useLayoutEffect(() => {
    if (solved) feedback.current?.focus({ preventScroll: true });
  }, [solved]);

  useEffect(() => {
    if (!solved || paused || finished) return;
    const timer = window.setTimeout(() => {
      cancel();
      pendingFocus.current = 'advance';
      pressed.current = false;
      setImageStatus('loading');
      setSolved(false);
      onAdvance(document.activeElement === feedback.current);
    }, advanceDelay);
    return () => window.clearTimeout(timer);
  }, [solved, paused, finished, onAdvance, cancel]);

  return (
    <>
      {progress && <p className="picture-pick-progress">Picture {progress}</p>}
      <div className="first-letter-picture picture-pick-image correct-host">
        {imageStatus === 'failed'
          ? <p id="picture-pick-description" className="first-letter-fallback" role="status">Picture unavailable. {prompt.description}</p>
          : <img key={prompt.word} id="picture-pick-description" src={`./first-letter/${prompt.word}.svg`} width="240" height="240" alt={prompt.description}
            onLoad={() => setImageStatus('loaded')} onError={() => setImageStatus('failed')} />}
        {solved && <CorrectCelebration board="picturepick" />}
      </div>
      <div className="frame-choices picture-pick-choices" role="group" aria-label="Word choices" ref={choices}>
        {prompt.choices.map((choice, choiceIndex) =>
          <button key={choice} type="button" ref={choiceIndex === 0 ? firstChoice : undefined}
            aria-describedby={choiceIndex === 0 ? 'picture-pick-description' : undefined}
            disabled={!ready || solved} data-correct={solved && choice === prompt.word}
            data-retry={wrongAnswer?.value === choice || undefined}
            onPointerDown={() => { pressed.current = true; }}
            onClick={(event) => {
              const activated = event.detail === 0 || pressed.current;
              pressed.current = false;
              if (!ready || solved || paused || !activated) return;
              arcade?.onAnswer(prompt.description, choice, prompt.word);
              if (choice !== prompt.word) {
                retry(choice);
                play('retry');
                return;
              }
              onSolved(!wrongAnswer);
              clearRetry();
              setSolved(true);
              arcade?.onComplete(timeSince(started.current, gameNow()));
              play('correct');
            }}>{choice}</button>)}
      </div>
      <div className="frame-feedback" role="status" tabIndex={-1} ref={feedback}>
        {solved ? <strong>Correct!</strong> : wrongAnswer && <RetryFeedback key={wrongAnswer.revision} />}
      </div>
    </>
  );
}
