# TrainYoBrain game rules and design

See the [Practice save and runtime plan](practice-runtime-plan.md) for proposed changes and where to stop.

## Shared game convention

**Every TrainYoBrain game must trigger a brief fun celebration for a correct completed answer or selection and automatically advance straight to the next problem, without a Next click.** The shared effect draws a lap of light around the play area, stamps a check as the lap closes, and lets Headband Brain peek over the board. It clears before the next problem. Guard inputs during the celebration and across problem boundaries, move keyboard focus to the next problem, and honor reduced-motion preferences without removing feedback or automatic advance. Stop solve timing on success; celebration time never counts toward the next problem. When a solve beats an earlier personal best in the same category, a short crowned Headband Brain overlay with `Personal best` and the time replaces the usual celebration; the board stays put, the art is hidden from screen readers (the status text announces the best), and play advances on the usual schedule. A first-ever time is not a personal best.

Center the play area in the viewport, with records and settings panels below it. Keep the play area steady when selections, answer entry, feedback, and the next problem change. Reserve room for changing controls and feedback. On automatic advance, move focus from the feedback to a control fully within the visible viewport, including when zoomed, without scrolling. Leave focus alone if the player has moved it, or if no next control is visible. Reveal an off-screen control only during explicit navigation, such as starting a new game. In Quicksum, WordMix, First Letter, and Picture Pick, the Arcade summary follows the same rule: focus can move from feedback to the visible heading, or stay on Sound if the summary's Sound switch is visible.

Show **Try again!** with a small circled exclamation mark after a wrong answer. Mark the last attempted choice, picker, or submitted group without identifying individual parts of a wrong group. Only the icon wiggles, and it stays still with reduced motion. The existing retry sound plays once per attempt when sound is on. Clear the cue when the answer is edited or the puzzle advances.

Games share the 900 ms advance delay with the final Arcade summary, and suppress repeated Enter and Space keydowns in the play area. Both behaviors are defined in [`src/timing.ts`](../src/timing.ts).

Use the game catalog in [`src/arcade-stats.ts`](../src/arcade-stats.ts) for display names and `?game=` slugs in application code. Keep the static links in [`index.html`](../index.html) in sync for Main Branch's release step.

## Design system

App styles are scoped to TrainYoBrain. [`src/game.css`](../src/game.css) defines the tokens on `<html class="tyb">`; arcade and personal-best celebration styles live in [`src/arcade-celebration.css`](../src/arcade-celebration.css). The Main Branch header uses the app's dark palette and display type in every site theme. Neither the standalone site nor the Main Branch header shows a row of game links: the lobby shows the TrainYoBrain lockup, games return to it with **Quit**, and Stats with **Back to Home**. The page title stays available to screen readers.

- **Tokens:** `--tyb-page`, `--tyb-surface`, `--tyb-ink`, `--tyb-muted`, `--tyb-border`, `--tyb-lime` (with `--tyb-on-lime` text), `--tyb-alert`, the `--tyb-display` and `--tyb-body` fonts, `--tyb-radius-s/m/l/pill`, `--tyb-gap`, `--tyb-bevel` and `--tyb-motion`.
- **One accent per game:** `data-game="grid|frame|bonds|quicksum|wordmix|missing|firstletter|multiply"` on a game's play section, or on lobby art, sets `--tyb-accent`, `--tyb-accent-mid` and `--tyb-accent-deep`. Register a new game's accent there.
- **Shared patterns:** `button` (secondary), `button.primary` (lime main action), fields, `.card` panels and `details` disclosures, `.equation` prompt panels with the accent glow, speed chips (`.speed`), and `.tile` number buttons. A subtle shared bevel keeps actions pressable; a selected tile uses lime with a dark ring instead, so state never depends on color alone. Tiles share one corner radius, and unchosen tiles dim once a problem is solved. Wrong-answer feedback (`.try-again`) and invalid fields use `--tyb-alert`. Focus is a 3px lime outline.
- **Arcade progress:** A shared track moves the brain mascot toward the finish as rounds are completed. Runs of up to 12 rounds show individual segments; longer runs show a continuous bar. The compact count and live status report progress without relying on color.
- **Performance:** use no web fonts, raster art or runtime dependencies. Draw art with CSS or small inline SVG, animate only `transform` and `opacity`, and keep touch targets at least 44px. Reduced motion turns off all animation.

Numeric controls use native selection menus, opened with one tap or click. Only valid values are offered, without typed entry or a phone keyboard.

The lobby lockup and browser icon use the Headband Brain SVGs in [`public/brand/`](../public/brand/). The wordmark is outlined from [Nunito Black](https://fonts.google.com/specimen/Nunito) (SIL Open Font License); the page does not load a font. When updating the app icon, also render it at 192 × 192 onto its opaque plum background for `apple-touch-icon.png`, which is shared by the Apple touch link and home-screen manifest.

## Training Lobby

**How to play** shows the selected game's rules without starting a round. The same help is available while playing, including from direct game links. Close it with **Close** or Escape to return to play. Time spent reading does not count toward your score, and the next round or Arcade summary waits until you close help.

The help dialog shows written rules only, with no gameplay demo. The lobby hero shows still game artwork by default; **Animated game previews** under **Settings → Display options** plays the selected game's artwork once, without sound, unless reduced motion is on. The picker thumbnails stay static. The GIFs in [`public/gameplay/`](../public/gameplay/) illustrate the README only.

**Quit** sits beside **How to play** while playing, in Arcade, Practice and direct game links. It asks for confirmation first, with **Keep playing** focused. **Keep playing** or Escape returns to the same problem with focus back on **Quit**. **Quit game** returns to the lobby on the same host without changing the player, settings or records, and a quit Arcade run is never recorded. Quit is disabled once an Arcade run's last round is answered. Both dialogs pause the same game clock in `GameWithRules` ([`src/GameRules.tsx`](../src/GameRules.tsx)), so time spent in either never counts.

Pick a game on the [TrainYoBrain home page](https://main-branch.com/trainyobrain/). **Quicksum** comes first in the default order and is selected by default. With a keyboard, tab to the picker and use the arrow keys to select a game. Adjustable games offer **Easy**, **Medium**, and **Hard**; settings between presets show **Custom difficulty**. The lobby summarizes the selected preset and the number of rounds in **Arcade** (the default mode). Open **Customize** for individual game settings, **Practice**, or to change the Arcade round count. Practice is unlimited except for [Picture Pick](#picture-pick), which ends after a 10-picture set. For **Most played**, Practice counts once per visit after the first solve, or after the first completed set in Picture Pick. The lobby sound toggle is beside **Menu**, after the filter button (a funnel) that opens **All**, **Numbers** and **Reading**. Choosing one, Escape, Enter, or a tap elsewhere closes the filters.

Difficulty presets save only the selected game's difficulty fields. In **Customize**, **Done** saves changes for the current player; **Cancel** and Escape discard them. Select **Let's play** to start with the displayed configuration. Direct game links use the same game settings. Add `?game=grid-sum`, `?game=ten-frame`, `?game=number-bonds`, `?game=quicksum`, `?game=wordmix`, `?game=missing-number` or `?game=first-letter` to the address to open a game directly. The **Menu** button (three lines) beside the TrainYoBrain lockup holds **Stats**, **About & contact** (a short description, contact email, and GitHub links), and **Feedback and requests** (opens a new issue on GitHub). Escape, Tab past the last link, or a click elsewhere closes the menu.

When adding a game to the catalog, register its defaults and validator in [`src/player-settings.ts`](../src/player-settings.ts), using `null` if it has no settings. Use that store for lobby edits and `useGameSettings` for any in-game editor. Keep run state and records out of the settings store. Existing GridSum, Ten Frame and Number Bonds saves are read as fallbacks without migrating or rewriting their old keys.

Short sound effects accompany play and celebrations in every game. In GridSum, Number Bonds, and WordMix, the pitch rises as you add tiles and drops when you remove them. Arcade finishes and animation replays play a fanfare, with a higher ending for a personal best. Sound defaults to on. The speaker icon in the lobby, during play, and on the Arcade summary toggles sound for all games and remembers each player's choice in this browser. Opening a page doesn't play a sound.

### Players

Several people can share one browser, each with their own settings, personal bests, and arcade stats. A personal best belongs to the game and settings it was earned on; times from different games are never compared. The button beside the tagline shows an add-player icon at first; afterwards it shows the current player's Headband Brain badge and name, and opens the player list in a dialog over the lobby, so the page below never moves. Close the dialog with the cross, Escape or by choosing a player, and focus returns to the button. Choosing an existing player takes two taps: the button, then the name. New players type a name (up to 20 characters, shown as plain text). Up to eight players fit in one browser.

New players can open **Headband color** to preview and choose a look, or leave it on **Auto** for the usual assignment. For an existing player, use the palette icon next to their name and save the new look. Colors are paired with symbols (star, moon, lightning bolt, heart, flower, or diamond) so color isn't the only visual cue. The badge and arcade progress runner use the saved look. Changing it does not switch players or change their names, settings, or times.

The player list uses a pencil to rename, a bin to remove, a check to save and a cross to cancel. The **Add player** button keeps its label beside a plus icon. Each icon-only button keeps its name for screen readers and as a tooltip. Renaming keeps the player's times; removal asks for confirmation and erases only that player's times and stats. Players and their times stay in this browser. Stats and practice links put opaque player and run IDs in the page address, never names, grades or records.

To add the first player, type a name in the Players dialog and select **Add player**. To add another, select **Add a player** to open the form first. A name made only of spaces cannot be saved.

When the first player is added and settings or times are already saved in this browser, the app asks whether that player keeps the saved data or starts fresh. Saved data is never moved: a player who keeps it uses the original storage keys, and every other player's data is stored under keys scoped by a generated player id (not the name), so an older build still reads the original data after a rollback. A guest already playing in another tab can still save if the first player starts fresh; if the first player keeps the saved data, the guest sees a save warning instead of writing into that player's records.

Each tab keeps its own player, including after a reload or a link such as **Stats** or **Back to Home**, so switching in another tab never moves this tab or a game in progress. A Guest tab also stays on Guest after someone starts a fresh profile in another tab. A new tab starts with the player chosen most recently; saving is refused (with the usual save warning) if the player was removed in another tab. Games, the arcade summary, and **Stats** show the player's badge and name; personal-best messages and the crowned celebration name the player, because each player chases only their own bests. On the Arcade summary, **Switch player** opens the player picker. The next player can select **Same game** to set up that title with their own saved settings, or **Choose a game** to return to their lobby. Closing the picker without switching keeps the finished run on screen.

**Stats** opens **My progress** (`?view=stats`) at **All games**, or at the game and run requested by a finish-screen link. Use the **Game** dropdown or a Game mix slice to filter across **Overview**, **Progress**, and **History**. **Clear game filter** returns to **All games**. Both Stats pages show the number of questions solved, saved runs, and first-try accuracy for the selected scope. The first-try chart shows up to seven saved runs at the selected run's exact settings; bars represent accuracy, not speed. Best saved scores rank by the fraction correct, then by the number of questions on a tie. Unknown first-try results stay unknown and do not count toward accuracy or best scores. Runs over 12 questions use a compact score track.

Each player's Arcade history keeps the **10 latest unstarred runs plus all starred runs** across games. Removing a star asks for confirmation if it would delete the run. If older saved history exceeds the limit, open **Review older runs before updating** to view or star runs before **Update saved history** permanently removes the rest outside the limit. **Reset stats** in Parent clears the selected player's Arcade history, including stars and older saved runs, without changing Practice records or settings.
Runs cleared by an older build's reset do not return from its leftover star list when you upgrade.

If the browser cannot read older history, Arcade warns when it cannot save a new run without losing an existing one.

Progress, streaks, and **Games by day** use retained runs in the selected game scope. Streaks count consecutive local days ending today or yesterday. Click a date or choose **Games by day** for totals and answer review; **Earlier day**, **Later day**, and **Pick a date** switch days. Date links (`day=YYYY-MM-DD`) survive reload and Back/Forward. Parent stats also show timing and same-settings best times. Switching players in Stats does not change the lobby player.

[Arcade](https://main-branch.com/trainyobrain/?game=arcade) takes 1–99 rounds (default: 5 for GridSum, 10 for the other games). After the last answer's feedback, the summary shows the average time per question and plays one Headband Brain celebration. A run that beats the best average for the same settings shows the crowned personal-best celebration and says **Personal best!** in the heading; it does not use up the next alternating animation. Tap or click the illustration, or focus **Replay animation** and press Enter or Space, to restart the same celebration without changing the result or rotation. **Play again** immediately starts a fresh run with the same game, settings and rounds; **Pick another game** returns to the lobby. Other completed runs in the same tab alternate animations; leaving a run early plays neither. Reduced motion shows the final pose without a replay control. Timing starts when each question appears and includes retries, but excludes setup and celebrations. A new run resets the timing; Arcade results do not overwrite Practice records. Use **Quit** (after confirming) to return to the lobby, or a direct game link to open its Practice mode.

## GridSum

On phones, the clock and sound toggle share one row with the best-time note when shown. The Arcade progress track stays above the play area.

Above the board, **Add up every tile.** sits beside the raised lime **Pick the answer** button, with the quieter hint **Lock in 10s to help.** (or the level's actual group target). The difficulty and board mode stay in Game settings rather than the play area. The button stays the same raised lime throughout the puzzle. Unused tiles stay selectable even when no more groups fit. You can pick an answer at any time, without grouping first. When no more groups fit, the button comes into view if needed. The whole button opens the device's native number menu. A pick from the menu checks immediately; with the menu closed, use Enter or leave the field to check a number reached through the keyboard. The menu starts blank, covers the level's possible totals without revealing the answer, and keeps a wrong answer selected so you can adjust it.

Pick the original board's grand total whenever you're ready. The prompt and feedback stay beside the answer button on phones and desktops; on screens 360 pixels wide or narrower, the button sits just below the prompt. Grouping is optional: tiles bank as soon as the selection reaches a positive multiple of the target. For example, 9 + 6 + 5 banks 20 on a target-10 board. Unused tiles have no group color. Used tiles stay in place, disabled. Their G-number, color, and edge style match the group bank, which shows each group's equation and actual sum. No banked total or separate leftover-counting step is shown. The default is **Easy · With leftovers · Practice** with a target of 10. Exact groups starts with a board that can be used up completely, but both modes let you finish with whatever your choices leave. Advanced changes the group target to 20, so a group such as 6 + 6 + 8 is valid.

An unfinished selection shows the addends, or just the tile count for longer selections, so players calculate the sum themselves.

Play with taps or clicks, or use Left/Right to move through all remaining tiles, Up/Down to stay in a column, and Space/Enter to pick. Hint clears the current selection and outlines a group. Undo restores the latest group to its original slots. Changing the difficulty, board mode, or play style starts a new board.

The clock counts up from the first move even in practice. A quick correct answer earns a star; there is no countdown, penalty, or loss of progress for taking longer. A correct total triggers a brief celebration and automatically starts a new board, whose clock waits for its first move. Both Practice and Timed Challenge show your previous best board time when one exists. A new board-time best plays the personal-best celebration. Board and total-answer times share personal bests across play styles, separately for each difficulty and board mode, saved alongside preferences on this device. Historical leftover-answer records remain in storage but are no longer displayed. The shared utilities in [`src/timing.ts`](../src/timing.ts) track timing and named personal-best categories.

## Ten Frame

The default is a **Ten-frame** (two rows) with **Count dots**. In Game settings you can also choose a **Five-frame** (one row) or **Missing from 5/10**. Missing questions show green dashed outlines in the empty spaces. With forced colors, filled dots use solid outlines while empty markers stay dashed. Dots always fill each row left to right, top row first. Answer buttons are 1–5 on the first row and, for ten-frame, 6–10 on the second. There is no zero option: a counting question shows at least one dot, and a missing question leaves at least one space. Counts vary without consecutive repeats. Existing scattered-layout preferences migrate to classic ten-frame counting; earlier ordered records are retained.

The timer starts when each frame appears. A correct answer briefly celebrates, shows your time and an addition fact, then automatically advances. Celebration time is not included in the next question. Reduced motion keeps the feedback and automatic advance without animated movement. A first try under three seconds earns a star. Take as many tries as you need with no countdown. A first try that beats your best plays the personal-best celebration. First-try personal bests are saved separately by frame size and question goal, alongside preferences on this device, separately from GridSum. Other controls work with touch, clicks, or Tab and Enter. While a number button has focus, press 1–9 or T for ten to answer directly; answers outside the selected frame's range are ignored.

## Missing Number

Count from 1 to 10 and pick one of three answers to fill the middle tile: in **3, \_, 5**, pick **4**. A wrong answer lets you try the same puzzle again. Play in Practice, choose a round count in Arcade, or open `?game=missing-number` directly. Completed Arcade runs appear in Stats under **Numbers 1 to 10**.

## Array Multiply

Count the rows and the dots in each row. Fill the two factor slots in either order, then choose the total. For two rows with three dots each, both **2 × 3 = 6** and **3 × 2 = 6** work. The number buttons are sorted from smallest to largest and stay in place for the whole puzzle. You can use a number more than once when it fits. Try again without losing a correct choice. A completed equation briefly celebrates before the next array appears.

With sound on, the first and second accepted factors play rising notes, regardless of the order you pick them.

**Max number** sets the largest factor in Practice and Arcade: **5** by default, **9**, or **12**. The total can be larger than the maximum (up to 144). **Answer choices** sets the bank size to **5**, **6** (the default), or **8**; a saved 4-choice setting now plays with 5. Both settings are saved per player. Arcade compares records with the same maximum and bank size, existing records count as five-choice runs, and earlier 4-choice records stay separate. Use the lobby or open `?game=array-multiply` for Practice. Choices work with touch, clicks, or Tab and Enter.

## Fraction Sprint

Add or subtract the fractions and pick one of four answers using touch, clicks, or Tab and Enter. For example, **1/4 + 2/4 = 3/4**. Answers are in simplest form, with mixed numbers for results above one that have a fractional part. Subtraction never gives a negative result. A wrong answer lets you retry; a correct answer briefly celebrates before the next problem.

**Easy** uses like denominators, **Medium** uses unlike denominators, and **Hard** mixes unlike-denominator problems with mixed-number problems. Difficulty is saved per player. Launch from the lobby for untimed **Practice** or a set of **Arcade** rounds; neither mode has a per-question countdown. Arcade records your average time and personal bests separately for each difficulty. Open `?game=fraction-sprint` to jump straight to Practice setup.

## Number Bonds

At the direct link, press **Start** to reveal the board. Play launched from the home page begins immediately. The default is five tiles with a maximum value of 10. Select the three tiles in any order whose values satisfy `a + b = c`. All tiles start neutral; only the child's selections are highlighted. There is exactly one unordered triple of distinct positions that forms a bond.

If saved settings cannot make a board, the lobby stays open instead of starting Arcade. Open **Customize**, choose fewer tiles or a higher maximum, and select **Done** before playing. Nothing is changed until you save.

Game settings supports **3–8 tiles**, an integer **maximum of 3–100** and a **Layout**, applied together with Apply settings. **Maximum number** offers quick choices of **10**, **20** and **50**; **Custom** reveals a picker for any maximum from 3 to 100, and a saved maximum outside the quick choices opens with Custom selected. Values are distinct positive integers from 1 through that maximum. A maximum below `2 × tiles − 3` is infeasible under these rules; the chosen settings stay visible and the game explains how to change them instead of substituting a different board. Generation checks every triple, tries at most 24 randomized constructions, then uses a verified feasible construction and shuffles it. It never retries indefinitely.

Three or four tiles fit in one row. Larger boards use two rows that differ by at most one tile, so the default five tiles are arranged three above two. The **Layout** setting, on the home page and in Game settings, chooses **Rows** (described above) or **Petals** (the default), which shows every number as an upright petal spaced evenly around a decorative flower center, starting at the top and going clockwise; the center never holds a number. Layout applies in Practice and Arcade and only arranges the tiles, so both layouts share best times. Profiles saved before Layout existed load as Rows. Click, tap, or use arrows and Space/Enter to select; in Petals every arrow moves to the neighbouring petal (Right and Down clockwise, Left and Up back). Tap again to deselect. A wrong trio stays available for correction; picking an unselected tile starts a fresh trio. Correct selections celebrate briefly and advance automatically. The clock starts when the board appears and stops at success; a first-try solve under three seconds earns a star. A first-try solve that beats your best plays the personal-best celebration instead. First-try best times persist separately from settings, with records separated by both tile count and maximum. There is no time limit.

## Quicksum

Add the numbers shown and choose their sum from four distinct answers. The default is **three numbers**, each between **1 and 9**; repeats are allowed. **Game settings** lets you choose 2–8 numbers and a maximum from 1–100. Apply settings to start a new problem with both changes.

In both Arcade and Practice, the **Hard** preset gives you four numbers, each from 1 to 20. The limit applies to each number, not the sum.

Use clicks, taps, or Tab and Enter to answer. A wrong answer lets you try again without a time limit. A correct answer shows your time, celebrates briefly, and starts the next problem automatically. Quicksum does not keep personal bests.

## WordMix

Click, tap, or use Tab and Enter to put the letter tiles into the slots from left to right. Select **Hint** to reveal the clue. Each tile can be used once, even if another tile shows the same letter. **Undo** puts the last letter back; **Clear** puts all the letters back. A full word is checked right away. A correct word shows your time, celebrates briefly, and advances automatically.

**Max letters** is a cap from 3 to 7 (default 5), not an exact length. Puzzles use familiar words, and every clue points to the intended word even when a different word can be spelled with the same letters. For example, **PAT** and **TAP** share tiles but have different clues. WordMix works without an internet connection once loaded. Each round within an Arcade run uses a different answer, even at 99 rounds with a cap of 3 letters. A new run can reuse words from earlier runs. Arcade results stay in this browser and are grouped by the selected cap.

## First Letter

Open `?game=first-letter` for Practice, or choose Practice or Arcade from the lobby. Look at the picture and pick the letter or letter combo its name starts with: **C** for cat, **Tr** for trumpet, **Sh** for ship, or **Th** for thumb. An incorrect answer leaves the picture in place so you can try again. A correct answer advances to a new picture.

**Show word** reveals the picture's name and announces it to screen readers without a network service. Picture names are hidden at the start of each round. Arcade draws from 250 pictures without repeats and saves results in this browser. Pictures are bundled with the game; see the [illustration credits](../public/first-letter/credits.md).

## Picture Pick

Open `?game=picture-pick` for a 10-picture untimed Practice set, or select Arcade and a round count from the lobby. Choose the word that matches the picture. Wrong choices allow a retry; only the first choice counts toward the score. Arcade also records time and shows the first submitted word and correct word in Stats.

Choose **Easy** (2 word choices), **Medium** (3), or **Hard** (4) using the shared lobby difficulty picker or **Customize**. In Practice, **Game settings** also lets you change difficulty and start a fresh set. The choice is saved per player. Existing four-choice settings and scores remain Hard, and Arcade records compare runs at the same choice count.

The 28 pictures span animals, food, transport, everyday things, and play and music. Pictures are shuffled without repeats until the bank is exhausted, and the word choices are shuffled each round. Descriptive alt text gives a clue without naming the answer. Picture Pick reuses the bundled [First Letter illustrations](../public/first-letter/credits.md).