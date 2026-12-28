export const missingNumberCategory = 'missing:1-10';

export function generateMissingNumber(previous?: { start: number }, random = Math.random) {
  const starts = Array.from({ length: 8 }, (_, index) => index + 1).filter((start) => start !== previous?.start);
  const start = starts[Math.floor(random() * starts.length)];
  const answer = start + 1;
  const distractors = Array.from({ length: 10 }, (_, index) => index + 1)
    .filter((number) => number < start || number > start + 2);
  const choices = distractors.splice(Math.floor(random() * distractors.length), 1);
  choices.push(distractors[Math.floor(random() * distractors.length)]);
  const correctIndex = Math.floor(random() * (choices.length + 1));
  choices.splice(correctIndex, 0, answer);
  return { start, answer, correctIndex, choices };
}
