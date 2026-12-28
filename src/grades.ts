import type { GameId } from './arcade-stats.ts';

export const grades = ['Pre-K', 'Kindergarten', 'First Grade', 'Second Grade', 'Adult'] as const;
export type Grade = typeof grades[number];

export function isGrade(value: unknown): value is Grade {
  return grades.some((grade) => grade === value);
}

export const gradeSuggestions: Record<Grade, readonly GameId[]> = {
  'Pre-K': ['missing', 'firstletter', 'frame', 'bonds'],
  Kindergarten: ['firstletter', 'missing', 'frame', 'bonds'],
  'First Grade': ['bonds', 'quicksum', 'wordmix', 'grid'],
  'Second Grade': ['quicksum', 'grid', 'wordmix', 'bonds'],
  Adult: ['grid', 'multiply', 'quicksum', 'wordmix', 'bonds'],
};
