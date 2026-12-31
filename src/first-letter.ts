import { firstLetterWords } from './first-letter-words.ts';
import { shuffle } from './shuffle.ts';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
// Put longer openings first so, for example, strawberry uses Str rather than St.
const openingCombos: readonly string[] = [
  'Scr', 'Shr', 'Spl', 'Spr', 'Squ', 'Str', 'Thr',
  'Bl', 'Br', 'Ch', 'Cl', 'Cr', 'Dr', 'Fl', 'Fr', 'Gl', 'Gr', 'Ph', 'Pl', 'Pr',
  'Sh', 'Sk', 'Sl', 'Sm', 'Sn', 'Sp', 'St', 'Sw', 'Th', 'Tr', 'Tw', 'Wh',
];
export const firstLetterCategory = 'firstletter';

export function drawFirstLetter(excluded: ReadonlySet<string>, random = Math.random) {
  const available = firstLetterWords.filter(([word]) => !excluded.has(word));
  if (!available.length) throw new RangeError('No unused First Letter pictures');
  const [word, ambiguousInitials = ''] = available[Math.floor(random() * available.length)];
  const combo = openingCombos.find((opening) => word.startsWith(opening.toLowerCase()));
  const answer = combo ?? word[0].toUpperCase();
  const blockedInitials = new Set([answer[0], ...ambiguousInitials]);
  const distractors = shuffle(combo ? [...openingCombos] : [...alphabet], random).filter((choice) => {
    const initial = choice[0];
    if (blockedInitials.has(initial)) return false;
    blockedInitials.add(initial);
    return true;
  });
  return { word, answer, choices: shuffle([answer, ...distractors.slice(0, 2)], random) };
}
