# Repository instructions

## Deliver changes through pull requests

- Work on a topic branch, never directly on `main`. A task that changes files is finished only when the branch is pushed and a pull request targets `main`. Push follow-up commits to the open PR for that branch instead of opening a duplicate.
- When choosing a new branch, use a short, descriptive lowercase kebab-case topic name (for example, `fix/gridsum-answer-picker`), not an opaque ID alone. Add a short suffix if needed for uniqueness. Keep existing branches and use the branch already provisioned by automation.
- Keep unrelated tasks in separate branches and PRs. In a shared checkout, preserve other work and stage only the files for your task.
- `main` requires the **Build and test** check. Run the checks that fit the change (see [Test](README.md#test)) and report their results and limits in the PR description.
- A commit, a pushed branch, an open PR, a merge, a published release and a main-branch.com deployment are different states. Describe the one you verified. Commit sources, not `dist/` or release archives.

## Game rules

- Follow the [shared game convention](docs/games.md#shared-game-convention) and the [design system](docs/games.md#design-system): celebrate a correct answer briefly, advance automatically, keep the play area steady, honor reduced motion, keep 44px touch targets and use no web fonts, raster art or runtime dependencies.
- Keep internal navigation and asset references used by the site relative to the page or asset that uses them, so the same build works at the standalone site root and at `/trainyobrain/` on Main Branch and GitHub Pages. Preserve intentional absolute public URLs in canonical links, Open Graph and Twitter sharing metadata, and crawler metadata (sitemap entries and the `Sitemap` directive in `robots.txt`).
- Saved records and settings live in players' browsers. Never rename storage keys or change the saved record format without migrating existing data, and keep rollbacks to earlier builds safe.
- For Practice persistence changes, apply the ownership and retry review criteria in the [Practice runtime plan](docs/practice-runtime-plan.md#prevent-the-regression).
- No filler on the surface: keep instructions and explanations out of the play area unless the game needs them.

## UI changes

- Check UI changes in real browsers at 1440 × 900, 1227 × 870 at 1.5 scale and phone widths (390 and 320 px), with visible native scrollbars. Include before and after screenshots in the PR. Check touch access, keyboard focus visibility and order, and that the page never scrolls horizontally.
- Keep desktop chrome above the game to about 15% of the viewport height.
- The Main Branch header and site themes are added by caltseng/churchtree; check them there, not here.
