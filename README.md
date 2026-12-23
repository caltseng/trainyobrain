# <img src="public/brand/trainyobrain-icon.svg" alt="" width="44"> TrainYoBrain

TrainYoBrain is a free set of browser games for kids learning to add and work with numbers.

**[Play TrainYoBrain](https://main-branch.com/trainyobrain/)**

![TrainYoBrain home with GridSum and Arcade selected and five rounds shown](docs/screenshots/home.jpg)

## Games

Pick a game on the home page and select **Let's play** to start Arcade, or choose **Regular** for ongoing practice. Use **Games** to jump directly into a game's regular mode.

### [GridSum](https://main-branch.com/trainyobrain/?game=grid-sum)

Add up every number on the board and choose the sum from the native **Your total** menu. Scratch-note menus can be set or cleared directly. To make the addition easier, you can group tiles into 10s (20s on Advanced), but you don't have to group them all.

![GridSum number board with an 8 selected and the Your total picker above it](docs/screenshots/gridsum.jpg)

### [Ten Frame](https://main-branch.com/trainyobrain/?game=ten-frame)

Count the dots in a frame of five or ten spaces and select the matching number. Switch to **Missing from 5/10** to count empty spaces instead.

![Ten Frame asking how many dots are in a two-row frame, with answer buttons from 1 to 10](docs/screenshots/ten-frame.jpg)

### [Number Bonds](https://main-branch.com/trainyobrain/?game=number-bonds)

Pick three tiles in any order: two numbers and the number they add up to. There's only one matching trio on each board. Under **Layout**, choose **Rows** or **Petals**, which arranges the numbers like the petals of a flower.

![Number Bonds board with five tiles and one selected](docs/screenshots/number-bonds.jpg)

### [Quicksum](https://main-branch.com/trainyobrain/?game=quicksum)

Add the numbers shown and pick the right sum from four choices. If you miss, try again; there's no time limit.

![Quicksum showing 6 plus 3 plus 4 plus 1 and four answer choices](docs/screenshots/quicksum.jpg)

### [Arcade](https://main-branch.com/trainyobrain/?game=arcade)

GridSum starts at 5 rounds; other games start at 10. Pick 1 to 99 rounds for each game, and the lobby remembers each choice until you leave the page. **Play again** uses the same round count. Finish the run to see your average time per question and one of six rotating celebrations. Beating your best average at the same settings shows a crowned Headband Brain instead.

![Arcade finish showing one completed Quicksum round, its average time, and the Headband Brain lifting a barbell](docs/screenshots/arcade-finish.jpg)

Open **Stats** from the lobby or arcade summary to see finished runs, usual time per question, best run average, and fastest single question for each game. Times are compared only at the same difficulty settings. Usual time is the median of up to the last 10 run averages at those settings. Recent runs show their date and length. The most recent 30 runs have full details, and older runs still count toward totals and all-time bests. Stats stay in this browser and are separate from regular play records. **Reset stats** asks for confirmation before deleting arcade runs and best times; regular-play records and settings stay unchanged.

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

The browser tests use Microsoft Edge by default. To use Chromium instead, run `npx playwright install chromium` and set `PLAYWRIGHT_CHANNEL=chromium` in your environment, as in [CI](.github/workflows/ci.yml). Tests play all four games at desktop and phone sizes, serve the build at `/trainyobrain/`, and save screenshots in `.tmp/browser-check/`. To test the live site instead, run `npm run test:browser -- https://main-branch.com`.

To regenerate these six README images, run `npm run build` followed by `node browser/screenshots.cjs` with the same browser setup. The script plays the built app in a fresh browser context with sample puzzles and writes to `docs/screenshots/`, outside `dist/`.

## Build and deploy

`npm run build` writes a portable static site to `dist/`; `npm run preview` serves it locally. All build URLs are relative, and the app needs no API, accounts, or external runtime dependencies.

Each passing `main` commit publishes an immutable [`build-<commit>` release](https://github.com/caltseng/trainyobrain/releases). The [publish workflow](.github/workflows/publish.yml) attaches the tested `trainyobrain-<commit>.tar.gz` archive and its `.sha256` checksum. Run `sha256sum -c` on the downloaded checksum file beside its archive before extracting the build.

This repository does not deploy the live site. [Churchtree](https://github.com/caltseng/churchtree) currently builds its own copy, adds the Main Branch header, and deploys to `/trainyobrain/`. To ship or roll back a change on the live site, bring it across to churchtree or revert it there, then deploy churchtree. Keep browser storage compatible with the previous build.
