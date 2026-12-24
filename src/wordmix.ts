import { shuffle } from './shuffle.ts';
import { moreWordMixWords } from './wordmix-words.ts';

export const minWordLength = 3;
export const maxWordLength = 7;
export const defaultWordMixMaximum = 5;

const words = [
  ...moreWordMixWords,
  ['ANT', 'A tiny insect that lives in a colony'],
  ['CAT', 'A pet that purrs'],
  ['CUP', 'You drink from it'],
  ['DOG', 'A pet that barks'],
  ['EGG', 'A chick hatches from it'],
  ['FOX', 'A wild animal with a bushy tail'],
  ['HAT', 'You wear it on your head'],
  ['MAP', 'Shows where places are'],
  ['MOON', 'Earth\'s neighbor in the night sky'],
  ['OWL', 'A bird that hoots'],
  ['PAT', 'Touch gently with a flat hand'],
  ['PIG', 'A farm animal that oinks'],
  ['SUN', 'The star that lights up our day'],
  ['TAP', 'A light knock, like a finger on a window'],
  ['TOY', 'Something you play with'],
  ['BALL', 'A round thing to roll or throw'],
  ['BEAR', 'A big furry animal that can growl'],
  ['BELL', 'It rings when you shake it'],
  ['BOAT', 'Carries people across water'],
  ['BOOK', 'You turn its pages to read'],
  ['CAKE', 'A sweet treat that can hold birthday candles'],
  ['DUCK', 'A bird that quacks'],
  ['FISH', 'An animal with fins and gills'],
  ['FROG', 'It hops, croaks, and starts life as a tadpole'],
  ['KITE', 'It flies on a string'],
  ['LEAF', 'A flat green part of a plant'],
  ['RAIN', 'Drops of water falling from clouds'],
  ['SNOW', 'White flakes that fall on cold days'],
  ['APPLE', 'A crisp fruit with a core'],
  ['BREAD', 'You put sandwich fillings between slices of it'],
  ['CHAIR', 'A seat for one person, usually with a back'],
  ['CLOUD', 'A white or gray shape floating in the sky'],
  ['DRUMS', 'Instruments you can play by hitting them with sticks'],
  ['GRASS', 'The short green plants that make up a lawn'],
  ['HORSE', 'A farm animal with a mane that people ride'],
  ['LEMON', 'A yellow fruit with sour juice'],
  ['PLANT', 'A living thing with roots and leaves'],
  ['SHEEP', 'A farm animal with wool'],
  ['SNAKE', 'A long animal that slithers'],
  ['SPOON', 'A tool you use to eat soup'],
  ['TRAIN', 'It runs on tracks and can pull many cars'],
  ['WATER', 'The clear liquid you can drink'],
  ['BANANA', 'A long fruit with a yellow peel'],
  ['BASKET', 'A container woven from strips or twigs'],
  ['CARROT', 'An orange root you can eat'],
  ['FLOWER', 'The part of a plant that blooms'],
  ['KITTEN', 'A baby cat'],
  ['PENCIL', 'You write with it and can erase its marks'],
  ['PEPPER', 'A spice that goes next to the salt'],
  ['RABBIT', 'An animal with long ears that hops'],
  ['TURTLE', 'A slow animal with a shell on its back'],
  ['WINDOW', 'A glass opening you can look through'],
  ['BALLOON', 'A rubber party decoration filled with air'],
  ['CHICKEN', 'A farm bird that clucks'],
  ['DOLPHIN', 'An ocean animal that breathes air and often jumps from the water'],
  ['GIRAFFE', 'A tall spotted animal with a long neck'],
  ['PENGUIN', 'A bird that swims and waddles but does not fly'],
  ['POPCORN', 'A snack made from corn that puffs up when heated'],
  ['PUMPKIN', 'A large orange fruit you can carve'],
  ['RAINBOW', 'An arc of colors you may see after rain'],
  ['SPIDER', 'A small animal with eight legs that can spin a web'],
  ['TEACHER', 'A person who helps students learn'],
] as const;

export function validWordMixMaximum(maximum: number) {
  return Number.isInteger(maximum) && maximum >= minWordLength && maximum <= maxWordLength;
}

function answerKey(word: string) {
  return word.trim().toUpperCase();
}

function drawWordMix(maximum: number, excluded: ReadonlySet<string>, random: () => number) {
  if (!validWordMixMaximum(maximum)) throw new RangeError('Invalid WordMix maximum');
  const eligible = words.filter(([word]) => word.length <= maximum && !excluded.has(answerKey(word)));
  if (!eligible.length) throw new RangeError('No unused WordMix words for this maximum');
  const [word, clue] = eligible[Math.floor(random() * eligible.length)];
  const letters = shuffle(Array.from(word, (_, index) => index), random).map((index) => word[index]);
  if (letters.join('') === word) {
    const different = letters.findIndex((letter) => letter !== letters[0]);
    [letters[0], letters[different]] = [letters[different], letters[0]];
  }
  return { word, clue, letters };
}

export function generateWordMix(maximum: number, previous?: string, random = Math.random) {
  return drawWordMix(maximum, new Set(previous === undefined ? [] : [answerKey(previous)]), random);
}

export function drawWordMixArcade(maximum: number, used: readonly string[] = [], random = Math.random) {
  const puzzle = drawWordMix(maximum, new Set(used.map(answerKey)), random);
  return { puzzle, used: [...used, puzzle.word] };
}
