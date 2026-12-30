import { shuffle } from './shuffle.ts';

export const picturePickCategory = 'picturepick';
export const picturePickPracticeRounds = 10;
export const picturePickChoiceCounts = [2, 3, 4] as const;
export type PicturePickChoices = typeof picturePickChoiceCounts[number];
export const defaultPicturePickChoices: PicturePickChoices = 4;

export function isPicturePickChoices(value: unknown): value is PicturePickChoices {
  return picturePickChoiceCounts.some((count) => count === value);
}

export function picturePickArcadeCategory(choices: PicturePickChoices) {
  return choices === 4 ? picturePickCategory : `${picturePickCategory}:${choices}`;
}

const pictures = {
  Animals: {
    cat: 'A pet with pointed ears, whiskers, and a long tail.',
    elephant: 'A large gray animal with wide ears and a long trunk.',
    frog: 'A green animal with a wide mouth and bulging eyes.',
    butterfly: 'An insect with antennae and two pairs of broad, colorful wings.',
    crab: 'A sea animal with a round body, many legs, and two claws.',
    horse: 'A four-legged animal with hooves, a mane, and a long face.',
  },
  Food: {
    apple: 'A round fruit with a dip at the top and a short stem.',
    banana: 'A long curved yellow fruit.',
    carrot: 'A tapered orange root with leafy greens at the top.',
    grapes: 'A bunch of small round fruits hanging from one stem.',
    cheese: 'A yellow wedge with round holes in it.',
    corn: 'Rows of yellow kernels on a cob wrapped in green leaves.',
  },
  Transport: {
    bicycle: 'Two wheels connected by a frame with pedals and handlebars.',
    bus: 'A long road vehicle with a row of passenger windows.',
    helicopter: 'An aircraft with a large spinning blade above its cabin.',
    ambulance: 'An emergency vehicle with a medical symbol and roof lights.',
    sailboat: 'A hull with a tall mast and two sails.',
  },
  'Everyday things': {
    book: 'Pages bound together inside a cover.',
    clock: 'A round face with hands pointing toward the hours.',
    umbrella: 'A curved handle beneath a canopy that keeps rain off.',
    scissors: 'Two crossing blades with finger loops for cutting.',
    key: 'A small metal object with teeth that fit into a lock.',
    hammer: 'A long handle with a heavy striking head.',
  },
  'Play and music': {
    balloon: 'An inflated oval tied to a dangling string.',
    drum: 'A round instrument with a stretched top that you strike.',
    guitar: 'A string instrument with a long neck and a waisted body.',
    kite: 'A shape with a trailing tail that flies on a string.',
    doll: 'A small toy shaped like a person.',
  },
};

const groups = Object.entries(pictures).map(([category, entries]) =>
  Object.entries(entries).map(([word, description]) => ({ category, word, description })));
const bank = groups.flatMap((group) => group.map((picture) => ({ picture, group })));

export function picturePickSet(rounds: number, random = Math.random, choiceCount: PicturePickChoices = defaultPicturePickChoices) {
  let deck: typeof bank = [];
  return Array.from({ length: rounds }, (_, index) => {
    if (index % bank.length === 0) {
      const last = deck.at(-1);
      deck = shuffle([...bank], random);
      if (deck[0] === last) [deck[0], deck[1]] = [deck[1], deck[0]];
    }
    const { picture, group } = deck[index % bank.length];
    const distractors = shuffle(group.filter(({ word }) => word !== picture.word), random).slice(0, choiceCount - 1);
    return { ...picture, choices: shuffle([picture.word, ...distractors.map(({ word }) => word)], random) };
  });
}
