import type { CSSProperties } from 'react';

export function Celebration() {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 24 }, (_, index) => (
        <i key={index} style={{ '--i': index } as CSSProperties} />
      ))}
    </div>
  );
}
