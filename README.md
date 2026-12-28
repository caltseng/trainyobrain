# <img src="public/brand/trainyobrain-icon.svg" alt="" width="44"> TrainYoBrain

**[Play TrainYoBrain](https://trainyobrain.com/)**

TrainYoBrain makes free, focused educational games that help kids practice important skills, without the fluff or the high price tag. [Feedback and feature requests](https://github.com/caltseng/trainyobrain/issues) are welcome.

You can also [play on Main Branch](https://main-branch.com/trainyobrain/). Player profiles, settings, and records are saved in your browser and don't transfer between sites.

## Choose how to play

Pick a game in the lobby, choose a mode, then select **Let's play**.

When adding or editing a player, choose a grade for suggested games and starting settings, choose **Adult** for more challenging puzzles, or leave it on **General**. The game picker shows the last game played alongside suggestions, and **See all** opens the full catalog. Settings you change are saved for that player and take precedence over grade defaults.

When you keep earlier guest data, some older saves include difficulty settings even if you never changed them. To use the Adult Number Bonds challenge instead of an older saved difficulty, select **8 tiles** and a maximum of **50** in the game's **Settings**. This keeps your earlier scores.

- **Practice**: Play at your own pace without a fixed round count. Direct game links such as `?game=quicksum` open Practice directly.
- **Arcade**: Choose a round count, then finish the run to see your average time per question. Beat your best average at the same settings to earn a crown.

<img src="docs/screenshots/home.jpg" width="280" alt="TrainYoBrain lobby with Quicksum selected and Practice and Arcade mode choices">

## Games

- [**GridSum**](https://trainyobrain.com/?game=grid-sum): Add every tile and choose the sum with **Pick the answer**. Group tiles into multiples of 10 (20 on **Advanced**) to make the addition easier.
- [**Ten Frame**](https://trainyobrain.com/?game=ten-frame): Count dots in a five- or ten-frame, or count empty spaces in **Missing from 5** or **Missing from 10**.
- [**Missing Number**](https://trainyobrain.com/?game=missing-number): Count from 1 to 10 and choose the number that fills the blank.
- [**Array Multiply**](https://trainyobrain.com/?game=array-multiply): Count the rows and the dots per row, pick the factors in either order, then pick the total.
- [**Number Bonds**](https://trainyobrain.com/?game=number-bonds): Pick two numbers and their sum, in any order. Start with **Petals** or switch to **Rows**.
- [**Quicksum**](https://trainyobrain.com/?game=quicksum): Add the numbers and choose the sum. If you miss, try again.
- [**WordMix**](https://trainyobrain.com/?game=wordmix): Put the mixed-up letters in order. Use **Hint** to reveal the clue, or **Undo** or **Clear** to make another try. **Max letters** lets you choose a cap of 3–7 letters; shorter words can still appear. Arcade stats are tracked separately for each cap.
- [**First Letter**](https://trainyobrain.com/?game=first-letter): Look at a picture and pick the letter its name starts with. Use **Show word** for a hint. The game includes 200 pictures and never repeats one during an Arcade run.

<img src="docs/screenshots/ten-frame.jpg" width="280" alt="Ten Frame puzzle with dots in a two-row grid and numbered answer buttons">
<img src="docs/screenshots/wordmix.jpg" width="280" alt="WordMix puzzle with scrambled letter tiles, empty answer slots, and a revealed clue">

More screenshots: [GridSum](docs/screenshots/gridsum.jpg), [Number Bonds](docs/screenshots/number-bonds.jpg), [Quicksum](docs/screenshots/quicksum.jpg), and [Arcade finish](docs/screenshots/arcade-finish.jpg).

## Replay and track your progress

After an Arcade run, choose **Play again** to keep the same settings or **Pick another game** to return to the lobby.

Open [**Stats**](https://trainyobrain.com/?view=stats) from the lobby's **Menu** or the Arcade finish screen. Choose a game and settings to see your fastest and typical averages, fastest question, and run count for those settings. With two recent runs, select a bar to inspect its rounds and times. **About these stats** explains the averages. Stats stay in this browser and are separate from Practice records.

On your first lobby visit, you can choose a nickname, headband, or grade, or play as a guest. These choices stay in your browser. Sharing a browser? Add [player profiles](docs/games.md#players) to keep everyone's settings and records separate. Use **Switch player** after an Arcade run to take turns.

The picker shows up to four games on phones and five on desktop. **See all** opens the full catalog in its usual order; **Show less** returns to the compact row without changing your game.

On phones, the selected game's name and **Let's play** stay at the bottom of the lobby while you browse games or adjust settings.

**Most played** is on by default and can be turned off under **Menu → Feature flights**. The compact row starts in catalog order and personalizes after three sessions in the past 28 days. Each finished Arcade run counts once. Practice counts once when you solve your first puzzle after entering from the lobby or a direct game link; additional puzzles before leaving don't count again. The setting and recent plays stay in this browser, separately for each player and the guest.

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

The browser tests use Microsoft Edge by default. To use Chromium instead, run `npx playwright install chromium` and set `PLAYWRIGHT_CHANNEL=chromium` in your environment, as in [CI](.github/workflows/ci.yml). Tests play all games at desktop and phone sizes, serve the build at `/trainyobrain/`, and save screenshots in `.tmp/browser-check/`. To test the live site instead, run `npm run test:browser -- https://main-branch.com`.

Run `npm run test:browser -- --hosting-only` after building to check startup, assets, and deep links at both `/` and `/trainyobrain/`. To check a deployed build, append its full app URL, including its subpath if it has one.

To refresh the screenshots, run `npm run build` followed by `node browser/screenshots.cjs` with the same browser setup. The script writes sample gameplay to `docs/screenshots/`, outside `dist/`.

## Build and deploy

`npm run build` writes a portable static site to `dist/`; `npm run preview` serves it locally. App URLs are relative, and the app needs no API, accounts, or external runtime dependencies. Social preview metadata uses absolute URLs on the standalone domain so crawlers can fetch the homepage and its share image.

The Stats chart bundles Graphiti from the checked-in tarball. It is pinned to [the upstream build](https://github.com/caltseng/graphiti/actions/runs/51501133875) by commit and lockfile integrity. To update it, verify the new build artifact against its `provenance.json` and update the tarball, manifest, and lockfile together.

Each passing `main` commit publishes an immutable [`build-<commit>` release](https://github.com/caltseng/trainyobrain/releases). The [publish workflow](.github/workflows/publish.yml) attaches the tested `trainyobrain-<commit>.tar.gz` archive and its `.sha256` checksum. Run `sha256sum -c` on the downloaded checksum file beside its archive before extracting the build.

The [Pages workflow](.github/workflows/pages.yml) deploys the tested build from `main` to GitHub Pages. If deployment fails, rerun the failed Pages jobs while that commit is still the tip of `main` and its artifacts are available. If the artifacts have expired, rerun CI for the current `main` commit to regenerate them.

GitHub Pages serves the standalone site at [trainyobrain.com](https://trainyobrain.com/) over HTTPS. Main Branch remains a separate deployment.

The searchable game guides live under `public/games/`. When adding a guide, link it from the homepage and list its absolute standalone URL in `public/sitemap.xml`. Guide navigation and Play links stay relative so the same release works under `/trainyobrain/`. The existing `?game=` URLs still play directly and share the homepage canonical.

[Churchtree's site workflow](https://github.com/caltseng/churchtree/actions/workflows/site.yml) continues to consume the published releases. It verifies the archive and tests it with the Main Branch header before deploying to `/trainyobrain/`. If the newest build fails the TrainYoBrain site checks, the workflow tries the currently deployed build instead.

To roll back on Main Branch, set Churchtree's `TRAINYOBRAIN_COMMIT` repository variable to the full commit SHA of a known-good published build and run its site workflow on `main`. Clear the variable to resume automatic updates. Keep browser storage compatible with the previous build.
