# TrainYoBrain

## Make 10!

TrainYoBrain's first game is a number-bonds puzzle for ages 5–8. Pick tiles anywhere to make a ten, count the ten tokens, add the leftover tiles, and type the grand total. The default is **Easy · Tens and Leftovers · Practice**. Perfect Tens starts with a board that can be used up completely, but both modes let you finish with whatever your choices leave. Advanced changes the target and token value to 20.

Play with taps or clicks, or use Left/Right to move through all remaining tiles, Up/Down to stay in a column, and Space/Enter to pick. Hint clears the current selection and outlines a group. Undo restores the latest group to its original slots, including while you are working on either answer. Changing the difficulty, board mode, or play style starts a new board.

The clock counts up from the first move even in practice. A quick correct answer earns a star; there is no countdown, penalty, or loss of progress for taking longer. Timed Challenge puts your previous best board time in view as a goal. Board times and both answer times share personal bests across play styles, separately for each difficulty and board mode, saved alongside preferences on this device. The exercise-independent utilities in `src/timing.ts` take a start time and a named record category so new TrainYoBrain games can use the same timing and personal-best rules with their own categories.

## Ten Frame

Choose **Ten Frame** from the game switcher or open [the exercise directly](https://main-branch.com/trainyobrain/?game=ten-frame). Press **Start**, then pick the number of dots in the two rows of five. Each new frame shows up to ten dots, either filling rows from left to right or scattered. After a correct answer, outlined dots and an addition fact show how many more make ten.

The timer starts when each frame appears. A correct answer shows your time; a first try under three seconds earns a star. Take as many tries as you need with no countdown. First-try personal bests for in-order and scattered frames and the layout preference stay on this device, separately from Make 10! Other controls work with touch, clicks, or Tab and Enter. While a number button has focus, press 0–9 or T for ten to answer directly.

## Run and test

Use Node.js 24+. In this directory:

```sh
npm ci
npm run dev
npm test
npm run check
```

`npm run build` makes a portable static site in `dist/`; `npm run preview` serves it locally. Deploy those files together at any path. The game uses relative bundles and has no API, accounts, or external runtime dependencies.

## Main Branch publishing

From the [repository root](../../README.md), run `npm ci --prefix trainyobrain/make-10`, then `npm run build -- --with-trainyobrain`. This produces the branded route in `dist/trainyobrain/`; the dependency-free root build without that flag omits the app. The route's sharing metadata lives in `site.config.json` under `optionalPages`. With root Playwright dependencies and a browser available, `npm run test:make-10` runs unit tests, type checking, and browser checks for both games against that build.

The [site workflow](../../.github/workflows/site.yml) uses this same flag to build, test and publish [main-branch.com/trainyobrain/](https://main-branch.com/trainyobrain/) from `main`. To verify the deployed route with the same desktop and phone checks, run `node app/standalone/test-make-10.cjs https://main-branch.com` from the repository root.
