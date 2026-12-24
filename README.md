# <img src="public/brand/trainyobrain-icon.svg" alt="" width="44"> TrainYoBrain

**[Play TrainYoBrain](https://main-branch.com/trainyobrain/)**

Five free browser games help kids count dots, see how numbers fit together, practice addition, and spell words.

## Choose how to play

Pick a game in the lobby, choose a mode, then select **Let's play**.

- **Arcade**: Choose 1 to 99 rounds. Finish the run to see your average time per question and a celebration. Beat your previous best average at the same settings to see a crowned Headband Brain.
- **Practice**: Play at your own pace without a fixed round count. The site's **Games** menu also takes you directly to a game's Practice mode.

![TrainYoBrain lobby with game cards, the Practice and Arcade choices, and a Let's play button](docs/screenshots/home.jpg)

*Example lobby: Quicksum selected for a ten-round Arcade run.*

## Games

### [GridSum](https://main-branch.com/trainyobrain/?game=grid-sum)

Add every tile on the board and pick the answer under **Your total**. You can group tiles into multiples of 10 (20 on **Advanced**) to make the addition easier.

![GridSum number grid with the top-left 8 selected and the Your total menu above it](docs/screenshots/gridsum.jpg)

### [Ten Frame](https://main-branch.com/trainyobrain/?game=ten-frame)

Count the dots in a five- or ten-frame. Choose **Missing from 5/10** to count the empty spaces instead.

![Ten Frame puzzle with six dots in ten spaces and answer buttons from 1 to 10](docs/screenshots/ten-frame.jpg)

### [Number Bonds](https://main-branch.com/trainyobrain/?game=number-bonds)

Find the one trio that fits: two numbers and their sum. Pick them in any order. The game starts in **Petals**; use **Layout** to switch to **Rows**.

![Number Bonds puzzle with five numbered petals arranged around a circle and the 4 petal selected](docs/screenshots/number-bonds.jpg)

*Default setup: five tiles in the Petals layout, with values up to 10.*

### [Quicksum](https://main-branch.com/trainyobrain/?game=quicksum)

Add the numbers shown and pick the sum from four choices. Try again if you miss; there's no time limit.

![Quicksum showing 6 plus 3 plus 4 and four answer choices](docs/screenshots/quicksum.jpg)

### [WordMix](https://main-branch.com/trainyobrain/?game=wordmix)

Read the clue and put the mixed-up letters in order. Use **Undo** or **Clear** to make another try. **Max letters** lets you choose a cap of 3–7 letters; shorter words can still appear. Arcade stats are tracked separately for each cap.

## Replay and track your progress

After an Arcade run, choose **Play again** to start another run with the same game, settings, and round count, or **Pick another game** to return to the lobby. Select the celebration to replay just the animation if motion is enabled.

![Arcade complete screen with Headband Brain lifting a barbell and an average of 0.2 seconds per question](docs/screenshots/arcade-finish.jpg)

*Example finish: one completed Quicksum round.*

Open [**Stats**](https://main-branch.com/trainyobrain/?view=stats) from the lobby's **Menu** button or the finish screen to see completed runs, usual and best averages, and your fastest single answer. Times are grouped by game and challenge settings. Older runs still count toward totals and bests after they leave the recent runs list. Arcade stats stay in this browser and are separate from Practice records. **Reset stats** asks for confirmation before deleting arcade runs and best times; Practice records, settings and other players' stats stay unchanged.

### Players

Sharing a browser? Use the button beside "Small games. Big play." to add players, so each person keeps their own settings, bests and stats. Each player gets a Headband Brain badge with a color and a symbol. Choosing a player takes two taps, and the arcade summary offers **Next player** for taking turns. Times saved before players existed can go to the first player or stay put. Players and their times stay on this device. See [docs/games.md](docs/games.md#players) for details.

## Set up and develop

Use Node.js 24 or later. Run these commands from the repository root:

```sh
npm ci
npm run dev
```

See the [shared game rules, design system, and detailed game behavior](docs/games.md).

## Test

```sh
npm test
npm run check
npm run build
npm run test:browser
```

The browser tests use Microsoft Edge by default. To use Chromium instead, run `npx playwright install chromium` and set `PLAYWRIGHT_CHANNEL=chromium` in your environment, as in [CI](.github/workflows/ci.yml). Tests play all five games at desktop and phone sizes, serve the build at `/trainyobrain/`, and save screenshots in `.tmp/browser-check/`. To test the live site instead, run `npm run test:browser -- https://main-branch.com`.

Run `npm run test:browser -- --hosting-only` after building to check startup, assets, and deep links at both `/` and `/trainyobrain/`. To check a deployed build, append its full app URL, including its subpath if it has one.

To regenerate these six README images, run `npm run build` followed by `node browser/screenshots.cjs` with the same browser setup. The script plays the built app in a fresh browser context with sample puzzles and writes to `docs/screenshots/`, outside `dist/`.

## Build and deploy

`npm run build` writes a portable static site to `dist/`; `npm run preview` serves it locally. All build URLs are relative, and the app needs no API, accounts, or external runtime dependencies.

Each passing `main` commit publishes an immutable [`build-<commit>` release](https://github.com/caltseng/trainyobrain/releases). The [publish workflow](.github/workflows/publish.yml) attaches the tested `trainyobrain-<commit>.tar.gz` archive and its `.sha256` checksum. Run `sha256sum -c` on the downloaded checksum file beside its archive before extracting the build.

The [Pages workflow](.github/workflows/pages.yml) deploys the tested build from `main` to GitHub Pages. If deployment fails, rerun the failed Pages jobs while that commit is still the tip of `main` and its artifacts are available. If the artifacts have expired, rerun CI for the current `main` commit to regenerate them.

GitHub Pages is a separate host, not a redirect or replacement for Main Branch. Each origin keeps its own browser data: settings, records, and Arcade stats do not transfer between hosts. `trainyobrain.com` is planned as the standalone address; the play links above stay on Main Branch until the new address works over HTTPS.

[Churchtree's site workflow](https://github.com/caltseng/churchtree/actions/workflows/site.yml) continues to consume the published releases. It verifies the archive and tests it with the Main Branch header before deploying to `/trainyobrain/`. If the newest build fails the TrainYoBrain site checks, the workflow tries the currently deployed build instead.

To roll back on Main Branch, set Churchtree's `TRAINYOBRAIN_COMMIT` repository variable to the full commit SHA of a known-good published build and run its site workflow on `main`. Clear the variable to resume automatic updates. Keep browser storage compatible with the previous build.
