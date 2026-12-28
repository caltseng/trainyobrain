import { firstLetterWords } from './first-letter-words.ts';
import { shuffle } from './shuffle.ts';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const firstLetterCategory = 'firstletter';

export function drawFirstLetter(excluded: ReadonlySet<string>, random = Math.random) {
  const available = firstLetterWords.filter(([word]) => !excluded.has(word));
  if (!available.length) throw new RangeError('No unused First Letter pictures');
  const [word, ambiguousInitials = ''] = available[Math.floor(random() * available.length)];
  const answer = word[0].toUpperCase();
  const distractors = shuffle([...alphabet].filter((letter) => letter !== answer && !ambiguousInitials.includes(letter)), random);
  return { word, answer, choices: shuffle([answer, ...distractors.slice(0, 2)], random) };
}
