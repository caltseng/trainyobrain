import { Fragment, useState } from 'react';
import { averageTime, describeCategory, gameIds, gameNames, loadArcadeHistory, resetArcadeHistory, usualTime } from './arcade-stats.ts';
import { secondsLabel } from './timing.ts';
import { PlayerTag } from './PlayerProfiles.tsx';
import { currentPlayer } from './players.ts';

const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function ArcadeStats() {
  const [{ history, warning }, setHistory] = useState(() => loadArcadeHistory());
  const [resetting, setResetting] = useState(false);
  const [resetMessage, setResetMessage] = useState('');
  async function resetStats() {
    const name = currentPlayer()?.name;
    const question = name
      ? `Reset ${name}'s arcade stats? This permanently deletes ${name}'s finished runs and arcade best times in this browser. Regular-play records, settings and other players' stats stay.`
      : 'Reset arcade stats? This permanently deletes finished runs and arcade best times in this browser. Regular-play records and settings will stay.';
    if (!window.confirm(question)) return;
    setResetting(true);
    setResetMessage('');
    const result = await resetArcadeHistory();
    if (!result.warning) setHistory(loadArcadeHistory());
    setResetMessage(result.warning || 'Arcade stats reset.');
    setResetting(false);
  }
  const categories = Object.entries(history?.categories ?? {}).flatMap(([key, stats]) => {
    const description = describeCategory(key);
    return description ? [{ key, stats, ...description }] : [];
  });

  return (
    <section className="stats-page" aria-labelledby="stats-heading">
      <header className="stats-header">
        <h2 id="stats-heading">Arcade Stats</h2>
        <PlayerTag className="stats-player" />
        <a className="stats-link" href="./">Back to Home</a>
      </header>
      <button type="button" onClick={resetStats} disabled={resetting || (history !== null && categories.length === 0)}>
        {resetting ? 'Resetting stats...' : 'Reset stats'}
      </button>
      {resetMessage && <p role="status">{resetMessage}</p>}
      {warning ? <p role="status">{warning}</p> : (
        <>
          <p className="stats-explainer">Usual time is the median of up to 10 recent run averages for the same settings.</p>
          <div className="stats-games">
            {gameIds.map((game) => {
              const groups = categories.filter((category) => category.game === game);
              return (
                <section className="card stats-game" data-game={game} key={game} aria-labelledby={`stats-${game}`}>
                  <h3 id={`stats-${game}`}>{gameNames[game]}</h3>
                  {groups.length === 0 ? <p>Play an arcade run to start your stats!</p> : (
                    <>
                      <p>Runs finished: <strong>{groups.reduce((total, { stats }) => total + stats.count, 0)}</strong></p>
                      {groups.map(({ key, label, stats }, index) => {
                        const recent = history?.recent.filter((run) => run.category === key) ?? [];
                        const content = (
                          <>
                            <dl className="stats-times">
                              <div><dt>Runs with these settings</dt><dd>{stats.count}</dd></div>
                              <div><dt>Usual time per question</dt><dd>{secondsLabel(usualTime(stats.recentAverages))}</dd></div>
                              <div><dt>Best average per question</dt><dd>{secondsLabel(stats.bestAverage)}</dd></div>
                              <div><dt>Fastest single question</dt><dd>{secondsLabel(stats.fastestQuestion)}</dd></div>
                            </dl>
                            {recent.length > 0 && (
                              <>
                                <h4>Recent runs</h4>
                                <ul className="stats-recent">
                                  {recent.map(({ id, date, times }) => (
                                    <li key={id}>
                                      <time dateTime={new Date(date).toISOString()}>{dateLabel.format(date)}</time>
                                      <span>{times.length} {times.length === 1 ? 'round' : 'rounds'} / {secondsLabel(averageTime(times))} per question</span>
                                    </li>
                                  ))}
                                </ul>
                              </>
                            )}
                          </>
                        );
                        return groups.length === 1 ? (
                          <Fragment key={key}><p className="stats-settings">{label}</p>{content}</Fragment>
                        ) : (
                          <details className="stats-group" key={key} open={index === 0}>
                            <summary>{label}</summary>
                            {content}
                          </details>
                        );
                      })}
                    </>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
