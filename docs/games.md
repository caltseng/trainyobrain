# TrainYoBrain game rules and design

## Shared game convention

**Every TrainYoBrain game must trigger a brief fun celebration for a correct completed answer or selection and automatically advance straight to the next problem, without a Next click.** Guard inputs during the celebration and across problem boundaries, move keyboard focus to the next problem, and honor reduced-motion preferences without removing feedback or automatic advance. Stop solve timing on success; celebration time never counts toward the next problem. When a solve beats an earlier personal best in the same category, a short crowned Headband Brain overlay with `Personal best` and the time replaces the usual celebration; the board stays put, the art is hidden from screen readers (the status text announces the best), and play advances on the usual schedule. A first-ever time is not a personal best.

Keep the play area steady when selections, answer entry, feedback, and the next problem change. Reserve room for changing controls and feedback. Keep feedback focus in the play area and move it to a visible control if one is available on automatic advance. Reveal an off-screen control only during explicit navigation, such as starting a new game.

## Design system

App styles are scoped to TrainYoBrain. [`src/game.css`](../src/game.css) defines the tokens on `<html class="tyb">`; arcade and personal-best celebration styles live in [`src/arcade-celebration.css`](../src/arcade-celebration.css). The Main Branch header uses the app's dark palette and display type in every site theme. Its Games menu stays in one header row on the lobby and games.

- **Tokens:** `--tyb-page`, `--tyb-surface`, `--tyb-ink`, `--tyb-muted`, `--tyb-border`, `--tyb-lime` (with `--tyb-on-lime` text), `--tyb-alert`, the `--tyb-display` and `--tyb-body` fonts, `--tyb-radius-s/m/l/pill`, `--tyb-gap`, `--tyb-bevel` and `--tyb-motion`.
- **One accent per game:** `data-game="grid|frame|bonds|quicksum"` on a game's play section, or on lobby art, sets `--tyb-accent`, `--tyb-accent-mid` and `--tyb-accent-deep`. Register a new game's accent there.
- **Shared patterns:** `button` (secondary), `button.primary` (lime main action), fields, `.card` panels and `details` disclosures, `.equation` prompt panels with the accent glow, pill chips (`.speed`, `.arcade-progress`), and `.tile` number buttons. A subtle shared bevel keeps actions pressable; a selected tile uses lime with a dark ring instead, so state never depends on color alone. Tiles share one corner radius, and unchosen tiles dim once a problem is solved. Wrong-answer feedback (`.try-again`) and invalid fields use `--tyb-alert`. Focus is a 3px lime outline.
- **Performance:** use no web fonts, raster art or runtime dependencies. Draw art with CSS or small inline SVG, animate only `transform` and `opacity`, and keep touch targets at least 44px. Reduced motion turns off all animation.

Numeric controls use native selection menus, opened with one tap or click. Only valid values are offered, without typed entry or a phone keyboard.

The lobby lockup and browser icon use the Headband Brain SVGs in [`public/brand/`](../public/brand/). The wordmark is outlined from [Nunito Black](https://fonts.google.com/specimen/Nunito) (SIL Open Font License); the page does not load a font. When updating the app icon, also render it at 192 × 192 onto its opaque plum background for `apple-touch-icon.png`, which is shared by the Apple touch link and home-screen manifest.

## Training Lobby

On the [TrainYoBrain home page](https://main-branch.com/trainyobrain/), swipe the illustrated hero or choose one of the four games on the shelf. With a keyboard, tab to the shelf and use the arrow keys to select a game. Choose **Regular** for continuing practice or **Arcade** for a set number of rounds, open **Settings** to adjust the selected game, then select **Let's play**.

Starting Regular play saves your selected GridSum, Ten Frame, or Number Bonds settings in this browser without resetting records. Quicksum settings last for the current game. Use **Games** to open a game directly.

[Arcade](https://main-branch.com/trainyobrain/?game=arcade) takes 1–99 rounds (default: 10). After the last answer's feedback, the summary shows the average time per question and plays one Headband Brain celebration. A run that beats the best average for the same settings shows the crowned personal-best celebration and says **Personal best!** in the heading; it does not use up the next alternating animation. **Play again** is available immediately. Completed runs in the same tab alternate animations; leaving a run early plays neither. Reduced motion shows the final pose without animation. Timing starts when each question appears and includes retries, but excludes setup and celebrations. A new run resets the timing; arcade settings and results do not overwrite practice settings or records. Use **Home** to return to the lobby or a game link to open its regular play directly.

## GridSum

Unused tiles stay selectable even when no more groups fit. Pick **Your total** above the board, next to the grouping prompt or directly below it on narrow screens. The total starts blank on each new board; its menu covers the level's possible totals without revealing the answer. Choosing a wrong answer keeps the number so it can be adjusted.

Pick the original board's grand total whenever you're ready. Grouping is optional: tiles bank as soon as the selection reaches a positive multiple of the target. For example, 9 + 6 + 5 banks 20 on a target-10 board. Optional scratch boxes to the right of each row and below each column are menus that start blank, can be cleared via their blank option, and stay available until the board is solved. The game does not check these notes. Unused tiles have no group color. Used numbers stay dimmed in their original positions, disabled, with a matching group color and label; the bank shows each group's equation and actual sum. No banked total or separate leftover-counting step is shown. The default is **Easy · With leftovers · Practice** with a target of 10. Exact groups starts with a board that can be used up completely, but both modes let you finish with whatever your choices leave. Advanced changes the group target to 20, so a group such as 6 + 6 + 8 is valid. **Sound effects** are optional and off by default.

An unfinished selection shows the addends, or just the tile count for longer selections, so players calculate the sum themselves.

Play with taps or clicks, or use Left/Right to move through all remaining tiles, Up/Down to stay in a column, and Space/Enter to pick. Hint clears the current selection and outlines a group. Undo restores the latest group to its original slots. Changing the difficulty, board mode, or play style starts a new board.

The clock counts up from the first move even in practice. A quick correct answer earns a star; there is no countdown, penalty, or loss of progress for taking longer. A correct total triggers a brief celebration and automatically starts a new board, whose clock waits for its first move. Both Practice and Timed Challenge show your previous best board time when one exists. A new board-time best plays the personal-best celebration. Board and total-answer times share personal bests across play styles, separately for each difficulty and board mode, saved alongside preferences on this device. Historical leftover-answer records remain in storage but are no longer displayed. The shared utilities in [`src/timing.ts`](../src/timing.ts) track timing and named personal-best categories.

## Ten Frame

The default is a **Ten-frame** (two rows) with **Count dots**. In Game settings you can also choose a **Five-frame** (one row) or **Missing from 5/10**. Dots always fill each row left to right, top row first. Answer buttons are 1–5 on the first row and, for ten-frame, 6–10 on the second. There is no zero option: a counting question shows at least one dot, and a missing question leaves at least one space. Counts vary without consecutive repeats. Existing scattered-layout preferences migrate to classic ten-frame counting; earlier ordered records are retained.

The timer starts when each frame appears. A correct answer briefly celebrates, shows your time and an addition fact, then automatically advances. Celebration time is not included in the next question. Reduced motion keeps the feedback and automatic advance without animated movement. A first try under three seconds earns a star. Take as many tries as you need with no countdown. A first try that beats your best plays the personal-best celebration. First-try personal bests are saved separately by frame size and question goal, alongside preferences on this device, separately from GridSum. Other controls work with touch, clicks, or Tab and Enter. While a number button has focus, press 1–9 or T for ten to answer directly; answers outside the selected frame's range are ignored.

## Number Bonds

At the direct link, press **Start** to reveal the board. Play launched from the home page begins immediately. The default is five tiles with a maximum value of 20. Select the three tiles in any order whose values satisfy `a + b = c`. All tiles start neutral; only the child's selections are highlighted. There is exactly one unordered triple of distinct positions that forms a bond.

Game settings supports **3–8 tiles**, an integer **maximum of 3–100** and a **Layout**, applied together with Apply settings. Values are distinct positive integers from 1 through that maximum. A maximum below `2 × tiles − 3` is infeasible under these rules; the chosen settings stay visible and the game explains how to change them instead of substituting a different board. Generation checks every triple, tries at most 24 randomized constructions, then uses a verified feasible construction and shuffles it. It never retries indefinitely.

Three or four tiles fit in one row. Larger boards use two rows that differ by at most one tile, so the default five tiles are arranged three above two. The **Layout** setting, on the home page and in Game settings, chooses **Rows** (the default, described above) or **Petals**, which shows every number as an upright petal spaced evenly around a decorative flower center, starting at the top and going clockwise; the center never holds a number. Layout applies in Regular and Arcade and only arranges the tiles, so both layouts share best times. Profiles saved before Layout existed load as Rows. Click, tap, or use arrows and Space/Enter to select; in Petals every arrow moves to the neighbouring petal (Right and Down clockwise, Left and Up back). Tap again to deselect. A wrong trio stays available for correction; picking an unselected tile starts a fresh trio. Correct selections celebrate briefly and advance automatically. The clock starts when the board appears and stops at success; a first-try solve under three seconds earns a star. A first-try solve that beats your best replaces the confetti with the personal-best celebration. First-try best times and settings persist locally under a separate Number Bonds key, with records separated by both tile count and maximum. There is no time limit.

## Quicksum

Add the numbers shown and choose their sum from four distinct answers. The default is **four numbers**, each between **1 and 9**; repeats are allowed. **Game settings** lets you choose 2–8 numbers and a maximum from 1–100. Apply settings to start a new problem with both changes.

Use clicks, taps, or Tab and Enter to answer. A wrong answer lets you try again without a time limit. A correct answer shows your time, celebrates briefly, and starts the next problem automatically. Quicksum does not keep personal bests.