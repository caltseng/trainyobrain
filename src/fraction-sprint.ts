import { isKey } from './guards.ts';
import { shuffle } from './shuffle.ts';

export const fractionLevels = {
  easy: { label: 'Easy', hint: 'Like denominators' },
  medium: { label: 'Medium', hint: 'Unlike denominators' },
  hard: { label: 'Hard', hint: 'Unlike denominators and mixed numbers' },
} as const;
export type FractionLevel = keyof typeof fractionLevels;
export const defaultFractionLevel: FractionLevel = 'easy';
export const isFractionLevel = (value: unknown): value is FractionLevel => isKey(value, fractionLevels);
export const fractionArcadeCategory = (level: FractionLevel) => `fraction:${level}`;

export type Fraction = Readonly<{ numerator: number; denominator: number }>;
type Expression = { left: Fraction; right: Fraction; operator: '+' | '-' };

const like = [[3, 3], [4, 4], [5, 5], [6, 6], [8, 8], [10, 10]];
const unlike = [[2, 3], [2, 4], [2, 5], [3, 6], [4, 6], [3, 8], [4, 8], [5, 10], [6, 8]];

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function reduced(numerator: number, denominator: number): Fraction {
  const divisor = gcd(Math.abs(numerator), denominator);
  return { numerator: numerator / divisor, denominator: denominator / divisor };
}

export function fractionParts({ numerator, denominator }: Fraction) {
  return { whole: Math.floor(numerator / denominator), remainder: numerator % denominator, denominator };
}

export function fractionLabel(value: Fraction) {
  const { whole, remainder, denominator } = fractionParts(value);
  if (!remainder) return String(whole);
  return `${whole ? `${whole} and ` : ''}${remainder} over ${denominator}`;
}

export function expressionLabel({ left, right, operator }: Expression) {
  return `${fractionLabel(left)} ${operator === '+' ? 'plus' : 'minus'} ${fractionLabel(right)}`;
}

export function generateFractionSprint(level: FractionLevel, previous?: Expression, random = Math.random) {
  const pairs = level === 'easy' ? like : unlike;
  const [a, b] = pairs[Math.floor(random() * pairs.length)];
  const operand = (denominator: number, whole = 0) => ({
    numerator: whole * denominator + 1 + Math.floor(random() * (denominator - 1)),
    denominator,
  });
  const mixed = level === 'hard' && random() < .5;
  let left = operand(a, mixed ? 1 + Math.floor(random() * 2) : 0);
  let right = operand(b, mixed && random() < .5 ? 1 + Math.floor(random() * 2) : 0);
  let operator: Expression['operator'] = random() < .5 ? '+' : '-';
  const orderOperands = () => {
    if (operator === '-' && left.numerator * right.denominator < right.numerator * left.denominator) {
      [left, right] = [right, left];
    }
  };
  orderOperands();
  if (previous && operator === previous.operator && (expressionLabel({ left, right, operator }) === expressionLabel(previous)
    || (operator === '+' && expressionLabel({ left: right, right: left, operator }) === expressionLabel(previous)))) {
    operator = operator === '+' ? '-' : '+';
    orderOperands();
  }

  const denominator = left.denominator * right.denominator / gcd(left.denominator, right.denominator);
  const leftUnits = left.numerator * (denominator / left.denominator);
  const rightUnits = right.numerator * (denominator / right.denominator);
  const units = operator === '+' ? leftUnits + rightUnits : leftUnits - rightUnits;
  const answer = reduced(units, denominator);
  const choices = [answer];
  const rawUnits = operator === '+' ? left.numerator + right.numerator : Math.abs(left.numerator - right.numerator);
  const candidates = [
    reduced(rawUnits, left.denominator + right.denominator),
    reduced(operator === '+' ? Math.abs(leftUnits - rightUnits) : leftUnits + rightUnits, denominator),
    reduced(units - 1, denominator),
    reduced(units + 1, denominator),
    reduced(units + 2, denominator),
    reduced(units + 3, denominator),
  ];
  for (const candidate of candidates) {
    if (candidate.numerator >= 0 && !choices.some(({ numerator, denominator }) =>
      numerator === candidate.numerator && denominator === candidate.denominator)) choices.push(candidate);
    if (choices.length === 4) break;
  }
  return { left, right, operator, answer, choices: shuffle(choices, random) };
}
