# TrainYoBrain

## Make 10!

TrainYoBrain's first game is a number-bonds puzzle for ages 5–8. Pick tiles anywhere to make a ten, then type the original board's grand total when no more groups fit. Unused tiles have no group color. Used numbers stay dimmed in their original positions, disabled, with a matching group color and label; the bank retains each group's component numbers. No banked total or separate leftover-counting step is shown. The default is **Easy · Tens and Leftovers · Practice**. Perfect Tens starts with a board that can be used up completely, but both modes let you finish with whatever your choices leave. Advanced changes the group target to 20.

Play with taps or clicks, or use Left/Right to move through all remaining tiles, Up/Down to stay in a column, and Space/Enter to pick. Hint clears the current selection and outlines a group. Undo restores the latest group to its original slots, including while you are working on either answer. Changing the difficulty, board mode, or play style starts a new board.

The clock counts up from the first move even in practice. A quick correct answer earns a star; there is no countdown, penalty, or loss of progress for taking longer. A correct total triggers a brief celebration and automatically starts a new board, whose clock waits for its first move. Timed Challenge puts your previous best board time in view as a goal. Board and total-answer times share personal bests across play styles, separately for each difficulty and board mode, saved alongside preferences on this device. Historical leftover-answer records remain in storage but are no longer displayed. The exercise-independent utilities in `src/timing.ts` take a start time and a named record category so new TrainYoBrain games can use the same timing and personal-best rules with their own categories.

## Ten Frame

Choose **Ten Frame** from the game switcher or open [the exercise directly](https://main-branch.com/trainyobrain/?game=ten-frame). In Game settings choose a **Five-frame** (one row) or **Ten-frame** (two rows), and either **Count dots** or **Missing from 5/10**. Dots always fill the top row left-to-right, then the bottom row. Answer buttons are 1–5 on the first row and, for ten-frame, 6–10 on the second. There is no zero option: counting questions show 1–5/10 dots, and missing questions show 0–4/9 dots. Counts vary without consecutive repeats. Existing scattered-layout preferences migrate to classic ten-frame counting; earlier ordered records are retained.

The timer starts when each frame appears. A correct answer briefly celebrates, shows your time and an addition fact, then automatically advances. Celebration time is not included in the next question. Reduced motion keeps the feedback and automatic advance without animated movement. A first try under three seconds earns a star. Take as many tries as you need with no countdown. First-try personal bests are saved separately by frame size and question goal, alongside preferences on this device, separately from Make 10! Other controls work with touch, clicks, or Tab and Enter. While a number button has focus, press 1–9 or T for ten to answer directly; answers outside the selected frame's range are ignored.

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
