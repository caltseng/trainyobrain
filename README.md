# TrainYoBrain

## Shared game convention

**Every TrainYoBrain game must trigger a brief fun celebration for a correct completed answer or selection and automatically advance straight to the next problem, without a Next click.** Guard inputs during the celebration and across problem boundaries, move keyboard focus to the next problem, and honor reduced-motion preferences without removing feedback or automatic advance. Stop solve timing on success; celebration time never counts toward the next problem.

Keep the play area steady when selections, answer entry, feedback, and the next problem change. Reserve room for changing controls and feedback. Keep feedback focus in the play area and move it to a visible control if one is available on automatic advance. Reveal an off-screen control only during explicit navigation, such as starting a new game.

## Design system

All styles live in `src/game.css` and apply only inside this app. The page's `<html class="tyb">` holds the tokens; the Main Branch header uses the app's dark palette and display type in every site theme. Its Games menu stays in one header row on the lobby and games.

- **Tokens:** `--tyb-page`, `--tyb-surface`, `--tyb-ink`, `--tyb-muted`, `--tyb-border`, `--tyb-lime` (with `--tyb-on-lime` text), `--tyb-alert`, the `--tyb-display` and `--tyb-body` fonts, `--tyb-radius-s/m/l/pill`, `--tyb-gap`, `--tyb-bevel` and `--tyb-motion`.
- **One accent per game:** `data-game="grid|frame|bonds|quicksum"` on a game's play section, or on lobby art, sets `--tyb-accent`, `--tyb-accent-mid` and `--tyb-accent-deep`. Register a new game's accent there.
- **Shared patterns:** `button` (secondary), `button.primary` (lime main action), fields, `.card` panels and `details` disclosures, `.equation` prompt panels with the accent glow, pill chips (`.speed`, `.arcade-progress`), and `.tile` number buttons. A subtle shared bevel keeps actions pressable; a selected tile uses lime with a dark ring instead, so state never depends on color alone. Tiles share one corner radius, and unchosen tiles dim once a problem is solved. Wrong-answer feedback (`.try-again`) and invalid fields use `--tyb-alert`. Focus is a 3px lime outline.
- **Performance:** use no web fonts, raster art or runtime dependencies. Draw art with CSS or small inline SVG, animate only `transform` and `opacity`, and keep touch targets at least 44px. Reduced motion turns off all animation.

All numeric controls use the shared digit-wheel picker: swipe vertically or tap the neighboring digits, or focus a wheel and use the arrow keys. The controls do not accept typed text or open a phone keyboard; out-of-range values are visibly invalid and cannot be submitted or applied.

## Training Lobby

On the [TrainYoBrain home page](https://main-branch.com/trainyobrain/), swipe the illustrated hero or choose one of the four games on the shelf. With a keyboard, tab to the shelf and use the arrow keys to select a game. Choose **Regular** for continuing practice or **Arcade** for a set number of rounds, open **Settings** to adjust the selected game, then select **Let's play**. The header's **Games** menu gives you direct links to each game.

Starting Regular play saves your selected GridSum, Ten Frame, or Number Bonds settings in this browser without resetting records. Quicksum settings last for the current game.

Arcade takes 1–99 rounds (default: 10). After the last answer's feedback, the summary shows the average time per question and plays one Headband Brain celebration. **Play again** is available immediately. Completed runs in the same tab alternate animations; leaving a run early plays neither. Reduced motion shows the final pose without animation. Timing starts when each question appears and includes retries, but excludes setup and celebrations. A new run resets the timing; arcade settings and results do not overwrite practice settings or records. Use **Home** to return to the lobby or a game link to open its regular play directly.

Open **Stats** from the lobby or arcade summary to see finished runs, usual time per question, best run average, and fastest single question for each game. Times are compared only at the same difficulty settings. Every run contributes one average regardless of its length; usual time is the median of up to the last 10 averages at those settings. Recent runs show their date and length. The most recent 30 runs have full details, and older runs still count toward totals and all-time bests. Stats stay in this browser and are separate from regular play records.

## GridSum

Unused tiles stay selectable even when no more groups fit. Pick **Your total** above the board, next to the grouping prompt or directly below it on narrow screens. The total starts at zero on each new board, and its wheel count is set by difficulty. Choosing a wrong answer keeps the number so it can be adjusted.

TrainYoBrain's first game is a number-bonds puzzle for ages 5–8. Pick the original board's grand total whenever you're ready. Grouping is optional: tiles bank as soon as the selection reaches a positive multiple of the target. For example, 9 + 6 + 5 banks 20 on a target-10 board. Optional scratch boxes to the right of each row and below each column open the same picker, start blank, can be cleared, and stay available until the board is solved. The game does not check these notes. Unused tiles have no group color. Used numbers stay dimmed in their original positions, disabled, with a matching group color and label; the bank shows each group's equation and actual sum. No banked total or separate leftover-counting step is shown. The default is **Easy · With leftovers · Practice** with a target of 10. Exact groups starts with a board that can be used up completely, but both modes let you finish with whatever your choices leave. Advanced changes the group target to 20, so a group such as 6 + 6 + 8 is valid.

An unfinished selection shows the addends, or just the tile count for longer selections, so players calculate the sum themselves.

Play with taps or clicks, or use Left/Right to move through all remaining tiles, Up/Down to stay in a column, and Space/Enter to pick. Hint clears the current selection and outlines a group. Undo restores the latest group to its original slots. Changing the difficulty, board mode, or play style starts a new board.

The clock counts up from the first move even in practice. A quick correct answer earns a star; there is no countdown, penalty, or loss of progress for taking longer. A correct total triggers a brief celebration and automatically starts a new board, whose clock waits for its first move. Timed Challenge puts your previous best board time in view as a goal. Board and total-answer times share personal bests across play styles, separately for each difficulty and board mode, saved alongside preferences on this device. Historical leftover-answer records remain in storage but are no longer displayed. The exercise-independent utilities in `src/timing.ts` take a start time and a named record category so new TrainYoBrain games can use the same timing and personal-best rules with their own categories.

## Ten Frame

Choose **Ten Frame** from the game switcher or open [the exercise directly](https://main-branch.com/trainyobrain/?game=ten-frame). In Game settings choose a **Five-frame** (one row) or **Ten-frame** (two rows), and either **Count dots** or **Missing from 5/10**. Dots always fill the top row left-to-right, then the bottom row. Answer buttons are 1–5 on the first row and, for ten-frame, 6–10 on the second. There is no zero option: counting questions show 1–5/10 dots, and missing questions show 0–4/9 dots. Counts vary without consecutive repeats. Existing scattered-layout preferences migrate to classic ten-frame counting; earlier ordered records are retained.

The timer starts when each frame appears. A correct answer briefly celebrates, shows your time and an addition fact, then automatically advances. Celebration time is not included in the next question. Reduced motion keeps the feedback and automatic advance without animated movement. A first try under three seconds earns a star. Take as many tries as you need with no countdown. First-try personal bests are saved separately by frame size and question goal, alongside preferences on this device, separately from GridSum. Other controls work with touch, clicks, or Tab and Enter. While a number button has focus, press 1–9 or T for ten to answer directly; answers outside the selected frame's range are ignored.

## Number Bonds

Choose **Number Bonds** from the game switcher or [open it directly](https://main-branch.com/trainyobrain/?game=number-bonds). Press Start to show five tiles by default, with a maximum of 20. Select the three tiles in any order whose values satisfy `a + b = c`. All tiles start neutral; only the child's selections are highlighted. There is exactly one unordered triple of distinct positions that forms a bond.

Game settings supports **3–8 tiles** and an integer **maximum of 3–100**, applied together with Apply settings. Values are distinct positive integers from 1 through that maximum. A maximum below `2 × tiles − 3` is infeasible under these rules; the chosen settings stay visible and the game explains how to change them instead of substituting a different board. Generation checks every triple, tries at most 24 randomized constructions, then uses a verified feasible construction and shuffles it. It never retries indefinitely.

Three or four tiles fit in one row. Larger boards use two rows that differ by at most one tile, so the default five tiles are arranged three above two. Click, tap, or use arrows and Space/Enter to select. Tap again to deselect. A wrong trio stays available for correction; picking an unselected tile starts a fresh trio. Correct selections celebrate briefly and advance automatically. The clock starts when the board appears and stops at success; a first-try solve under three seconds earns a star. First-try best times and settings persist locally under a separate Number Bonds key, with records separated by both tile count and maximum. There is no time limit.

## Quicksum

Choose **Quicksum** from the game switcher or [open it directly](https://main-branch.com/trainyobrain/?game=quicksum). Add the numbers shown and choose their sum from four distinct answers. The default is **four numbers**, each between **1 and 9**; repeats are allowed. **Game settings** lets you choose 2–8 numbers and a maximum from 1–100. Apply settings to start a new problem with both changes.

Use clicks, taps, or Tab and Enter to answer. A wrong answer lets you try again without a time limit. A correct answer shows your time, celebrates briefly, and starts the next problem automatically.

## Set up and develop

Use Node.js 24 or later. From the repository root:

```sh
npm ci
npm run dev
```

`npm run dev` serves the app with live reload. The lobby lockup and browser icon use the supplied Headband Brain SVGs in [`public/brand/`](public/brand/). The wordmark is outlined from [Nunito Black](https://fonts.google.com/specimen/Nunito) (SIL Open Font License); the page does not load a font. When updating the app icon, also render it at 192 × 192 onto its opaque plum background for `apple-touch-icon.png`, which is shared by the Apple touch link and home-screen manifest.

## Test

```sh
npm test               # unit tests in test/
npm run check          # type checking
npm run build          # portable static site in dist/
npx playwright install chromium
npm run test:browser   # browser play for all four games on desktop and phone
```

`npm run build` makes a portable static site in `dist/`; `npm run preview` serves it locally. Every URL in the build is relative, so it works unchanged at any path, including `/trainyobrain/`. The game has no API, accounts, or external runtime dependencies.

The browser checks serve `dist/` at `/trainyobrain/` and play every game at 1440 × 900 and 1227 × 870 on desktop and 390 × 844 and 320 × 740 on touch phones. They use Microsoft Edge by default; set `PLAYWRIGHT_CHANNEL=chromium` to use Playwright's Chromium, as CI does. Screenshots go to `.tmp/browser-check/`. To check the live site instead, pass its origin: `npm run test:browser -- https://main-branch.com`. Checks for the Main Branch header and site themes live in caltseng/churchtree, which adds that header.

The [CI workflow](.github/workflows/ci.yml) runs all of these on every pull request and every push to `main` and reports one check, **Build and test**, which `main` requires.

## Releases and main-branch.com

Each push to `main` that passes **Build and test** publishes one GitHub release named `build-<commit>`. The [publish workflow](.github/workflows/publish.yml) attaches the exact build that CI tested as `trainyobrain-<commit>.tar.gz` and its SHA-256 checksum as `trainyobrain-<commit>.tar.gz.sha256`, and names the source commit in the release notes. A commit that fails publishes nothing. The repository has GitHub's immutable releases turned on, so once published a release's files and tag cannot change, and the workflow never replaces an existing release. Releases are not deleted, so any build stays downloadable at the same URL. Find them on the [releases page](https://github.com/caltseng/trainyobrain/releases).

To verify and unpack a build:

```sh
sha256sum -c trainyobrain-<commit>.tar.gz.sha256
mkdir trainyobrain && tar -xzf trainyobrain-<commit>.tar.gz -C trainyobrain
```

This repository does not deploy anything itself. caltseng/churchtree is the only publisher of main-branch.com and serves TrainYoBrain at [main-branch.com/trainyobrain/](https://main-branch.com/trainyobrain/) with the Main Branch header; math.main-branch.com forwards there. The address does not change, so records and settings saved in players' browsers carry over.

How a merge here reaches main-branch.com:

- **Today:** churchtree still builds TrainYoBrain from its own copy of this code. A change merged here goes live only once the same change is brought across to churchtree and churchtree's site workflow deploys it.
- **Once churchtree switches to these releases:** churchtree pins one `build-<commit>` release. Its site build downloads that archive, checks the SHA-256, unpacks it at `/trainyobrain/`, adds the header, runs its header and theme checks and deploys. A merge here goes live when a churchtree change moves the pin to its release and deploys.

**Roll back:**

- **Today:** revert the change in churchtree's copy and let churchtree's site workflow deploy the revert. Also revert it here so the two copies stay the same.
- **Once churchtree uses these releases:** pin churchtree to an earlier `build-<commit>` release and deploy churchtree. The old build is still published and unchanged. To fix forward instead, revert the change here; the passing revert publishes a new release to pin.

Saved records and settings stay in players' browsers either way, so a rollback must not change storage keys or saved record formats.