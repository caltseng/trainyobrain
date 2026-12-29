import { fractionParts, type Fraction } from './fraction-sprint.ts';

export function FractionNotation({ value }: { value: Fraction }) {
  const { whole, remainder, denominator } = fractionParts(value);
  return <span className="fraction-notation" aria-hidden="true">
    {(whole > 0 || remainder === 0) && <span>{whole}</span>}
    {remainder > 0 && <span className="fraction-stack"><span>{remainder}</span><span>{denominator}</span></span>}
  </span>;
}
