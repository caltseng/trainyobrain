import { useState } from 'react';

export function useWrongAnswer<T>(onWrongAnswer?: () => void) {
  const [attempt, setAttempt] = useState<{ value: T; revision: number }>();
  function retry(value: T) {
    onWrongAnswer?.();
    setAttempt((previous) => ({ value, revision: (previous?.revision ?? 0) + 1 }));
  }
  return [attempt, retry, () => setAttempt(undefined)] as const;
}

export function RetryFeedback() {
  return <span className="try-again">
    <svg className="retry-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
      <circle cx="8" cy="8" r="7" />
      <path d="M8 4.5v4M8 11.25v.25" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
    Try again!
  </span>;
}
