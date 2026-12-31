const assert = require('node:assert/strict');
const path = require('node:path');

const statsKey = 'trainyobrain.arcade-stats.v1';
const rosterKey = 'trainyobrain.players.v1';
const id = (number) => number.toString(16).padStart(32, '0');
const rocket = { id: 'a'.repeat(32), name: 'Rocket', look: 0, existing: true };
const tiger = { id: 'b'.repeat(32), name: 'Tiger', look: 1, existing: false };
const owl = { id: 'd'.repeat(32), name: 'Owl', look: 2, existing: false };
const tigerKey = `trainyobrain.player.${tiger.id}.arcade-stats.v1`;
const tigerStars = `trainyobrain.player.${tiger.id}.arcade-stars.v1`;
const grid = { level: 'easy', mode: 'leftovers', timed: true };
const tigerPractice = [
  [`trainyobrain.player.${tiger.id}.make-10.v1`, JSON.stringify({
    preferences: { ...grid, sound: true }, records: { boards: 1, groups: 3, best: { 'easy:leftovers:board': 800 } },
  })],
  [`trainyobrain.player.${tiger.id}.game-settings.v1`, JSON.stringify({ mode: 'regular', rounds: {}, games: { grid } })],
];
const category = 'quicksum:2:9';
const runs = Array.from({ length: 12 }, (_, index) => {
  const settings = index === 1 ? 'quicksum:2:20' : index === 7 ? 'frame:5:count' : category;
  return { id: id(index + 1), date: Date.UTC(2026, 11, 10 + index, 20), category: settings,
    times: [(index + 1) * 500], ...(index === 7
      ? { firstTries: [false], answers: [[{ prompt: 'Count the dots', submitted: '4', correct: '5' }]] }
      : {}) };
});
const categories = Object.fromEntries([...new Set(runs.map((run) => run.category))].map((settings) => {
  const times = runs.filter((run) => run.category === settings).map((run) => run.times[0]);
  return [settings, { count: times.length, bestAverage: times[0], fastestQuestion: times[0], recentAverages: times }];
}));
const legacy = JSON.stringify({ categories, recent: runs.slice().reverse() });

async function checkOwnership(page, home) {
  const url = `${home}?view=stats&audience=grownups&tab=History`;
  await page.goto(url);
  const setRoster = (value) => page.evaluate(([key, value]) => localStorage.setItem(key, value), [rosterKey, value]);
  const roster = JSON.stringify({ players: [rocket], current: rocket.id });
  await setRoster(roster);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [statsKey, legacy]);
  const snapshot = () => page.evaluate(() => Object.keys(localStorage).sort().map((key) => [key, localStorage.getItem(key)]));
  const reset = page.getByRole('button', { name: 'Reset stats', exact: true });
  const update = page.getByRole('button', { name: 'Update saved history' });
  const review = page.getByText('Review older runs before updating', { exact: true });
  const warning = page.getByRole('status').filter({ hasText: 'player ownership could not be verified' });

  await page.reload();
  await review.click();
  assert.equal(await reset.isEnabled(), true);
  assert.equal(await update.isEnabled(), true);
  await setRoster('{broken');
  const before = await snapshot();
  await update.click();
  await warning.waitFor();
  assert.deepEqual(await snapshot(), before, 'a stale retention control leaves all storage intact');
  page.once('dialog', (dialog) => dialog.accept());
  await reset.click();
  await warning.waitFor();
  assert.deepEqual(await snapshot(), before, 'a stale reset leaves all storage intact');
  await page.reload();
  await warning.waitFor();
  assert.equal(await page.locator('#stats-player-name').textContent(), 'Unverified player');
  assert.equal(await reset.isDisabled(), true);
  await review.click();
  assert.equal(await update.isDisabled(), true);
  const stars = page.locator('.stats-star');
  assert.equal(await stars.count(), 10);
  assert.equal(await page.locator('.stats-star[aria-disabled="true"]').count(), 10);
  assert.deepEqual(await snapshot(), before, 'opening Stats with an unreadable roster leaves all storage intact');

  await setRoster(JSON.stringify({ players: [{ ...rocket, id: 'invalid' }, tiger, owl], current: tiger.id }));
  await page.goto(home);
  const damaged = await snapshot();
  await page.locator('#player-toggle').click();
  await page.locator(`[data-player="${owl.id}"] .player-choice`).click();
  await page.locator('#player-toggle').filter({ hasText: owl.name }).waitFor();
  assert.deepEqual(await snapshot(), damaged, 'switching players leaves the damaged roster and claimed history intact');
  await page.goto(url);
  await warning.waitFor();
  assert.equal(await reset.isDisabled(), true);

  await page.goto(`${home}?view=stats&player=guest&run=${runs.at(-1).id}`);
  await page.getByRole('status').filter({ hasText: 'This player is no longer available.' }).waitFor();
  assert.deepEqual(await snapshot(), damaged, 'an explicit Guest link cannot use or change history with unverified ownership');

  await page.evaluate(([key, value]) => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(key, value);
  }, [statsKey, legacy]);
  await page.goto(url);
  assert.equal(await page.locator('#stats-player-name').textContent(), 'Guest');
  await review.click();
  await setRoster(JSON.stringify({ players: [tiger], current: tiger.id }));
  const changed = await snapshot();
  const stale = page.getByRole('status').filter({ hasText: 'The saved player list changed.' });
  await update.click();
  await stale.waitFor();
  assert.deepEqual(await snapshot(), changed, 'a valid roster change blocks retention even when Guest still owns the records');
  page.once('dialog', (dialog) => dialog.accept());
  await reset.click();
  await stale.waitFor();
  assert.deepEqual(await snapshot(), changed, 'a valid roster change also blocks a stale Guest reset');
  await page.evaluate((key) => localStorage.removeItem(key), rosterKey);
  await page.reload();
  page.once('dialog', (dialog) => dialog.accept());
  await reset.click();
  await page.getByRole('status').filter({ hasText: 'Arcade stats reset.' }).waitFor();
  assert.deepEqual(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), statsKey), { categories: {}, recent: [] });
  await page.evaluate(() => localStorage.clear());
}

async function checkCancelledRemoval(page, home) {
  await page.addInitScript(() => { AbortSignal.any = undefined; });
  const roster = JSON.stringify({ players: [rocket], current: rocket.id });
  await page.goto(home);
  await page.evaluate(({ rosterKey, statsKey, roster, legacy }) => {
    localStorage.setItem(rosterKey, roster);
    localStorage.setItem(statsKey, legacy);
  }, { rosterKey, statsKey, roster, legacy });
  await page.reload();
  await page.locator('#player-toggle').click();
  const remove = page.getByRole('button', { name: 'Remove Rocket' });
  const profile = page.locator(`[data-player="${rocket.id}"]`);
  await remove.click();
  await page.evaluate((key) => new Promise((held) => {
    navigator.locks.request(key, () => new Promise((release) => {
      window.releaseRosterLock = release;
      held();
    }));
  }), statsKey);
  try {
    await remove.click();
    await page.waitForFunction(async (key) => (await navigator.locks.query()).pending.some((lock) => lock.name === key), statsKey);
    await page.getByRole('button', { name: 'Keep Rocket' }).click();
  } finally {
    await page.evaluate((key) => {
      window.releaseRosterLock();
      return navigator.locks.request(key, () => {});
    }, statsKey);
  }
  const saved = () => page.evaluate((keys) => keys.map((key) => localStorage.getItem(key)), [rosterKey, statsKey]);
  assert.deepEqual(await saved(), [roster, legacy], 'Keep cancels a queued removal of a player and their claimed history');
  await profile.locator('.player-choice').waitFor();

  await remove.click();
  await remove.click();
  await profile.waitFor({ state: 'detached' });
  assert.equal((await saved())[1], null, 'confirming removal still erases the claimed history');
}

module.exports = async function checkStatsReset(browser, base, screenshots, rootHome) {
  for (const [width, height, scale] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 740, 1]]) {
    const context = await browser.newContext({
      viewport: { width, height }, deviceScaleFactor: scale, hasTouch: width < 500,
      isMobile: width < 500, reducedMotion: 'reduce', locale: 'en-US', timezoneId: 'UTC',
    });
    try {
      const page = await context.newPage();
      const home = width === 1440 ? rootHome : `${base}/trainyobrain/`;
      if (width === 1440) {
        await checkOwnership(page, home);
        await checkCancelledRemoval(page, home);
      }
      await page.goto(`${home}?view=stats&audience=grownups`);
      await page.evaluate(({ statsKey, rosterKey, tigerKey, rocket, tiger, owl, legacy, category, first, tigerPractice }) => {
        localStorage.setItem(rosterKey, JSON.stringify({ players: [rocket, tiger, owl], current: rocket.id }));
        localStorage.setItem(statsKey, legacy);
        localStorage.setItem(tigerKey, JSON.stringify({
          categories: { [category]: { count: 1, bestAverage: 500, fastestQuestion: 500, recentAverages: [500] } },
          recent: [first],
        }));
        for (const [key, value] of tigerPractice) localStorage.setItem(key, value);
      }, { statsKey, rosterKey, tigerKey, rocket, tiger, owl, legacy, category, first: runs[0], tigerPractice });
      await page.goto(`${home}?view=stats&audience=grownups`);
      const press = (control) => width < 500 ? control.tap() : control.click();
      const tab = (name) => page.getByRole('navigation', { name: 'Stats sections' }).getByRole('button', { name, exact: true });
      const player = page.locator('#stats-player-name');
      const reset = page.getByRole('button', { name: 'Reset stats', exact: true });
      const picker = page.getByRole('combobox', { name: 'Game', exact: true });
      const prev = page.getByRole('button', { name: 'Previous player' });
      const next = page.getByRole('button', { name: 'Next player' });
      const saved = (key) => page.evaluate((key) => localStorage.getItem(key), key);
      await page.getByRole('region', { name: 'Saved history update' }).getByText(/permanently removes 2 runs/).waitFor();
      const audience = page.getByRole('group', { name: 'Stats audience' });
      await audience.getByRole('button', { name: 'Kid' }).click();
      await page.getByRole('heading', { name: 'My progress' }).waitFor();
      await page.screenshot({ path: path.join(screenshots, `stats-overview-kid-${width}.png`), fullPage: true });
      await audience.getByRole('button', { name: 'Parent' }).click();
      await page.getByRole('heading', { name: 'Grown-up stats' }).waitFor();
      await page.screenshot({ path: path.join(screenshots, `stats-overview-parent-${width}.png`), fullPage: true });
      await page.getByText('Game mix', { exact: true, selector: 'summary' }).click();
      const pie = page.getByRole('group', { name: 'Game mix pie' });
      const smallSlice = pie.getByRole('button', { name: /Ten Frame: 1 run \(10%\)/ });
      // Hit the painted interior of the smaller wedge, not the center of its bounding box.
      await pie.scrollIntoViewIfNeeded();
      const point = await pie.boundingBox();
      const angle = 2 * Math.PI * .05 - Math.PI / 2;
      const x = point.x + point.width * (.5 + .33 * Math.cos(angle));
      const y = point.y + point.height * (.5 + .33 * Math.sin(angle));
      if (width < 500) await page.touchscreen.tap(x, y);
      else {
        await page.mouse.move(x, y);
        assert.match(await page.locator('.stats-pie-label').innerText(), /Ten Frame.*10%/);
        await page.mouse.click(x, y);
      }
      assert.equal(await smallSlice.getAttribute('aria-pressed'), 'true');
      assert.equal(await pie.getByRole('button').count(), 2, 'filtering does not remove other slices');
      assert.equal(await picker.inputValue(), 'ten-frame');
      await page.getByRole('button', { name: 'Clear game filter' }).click();
      await press(tab('Progress'));
      const timing = page.getByRole('button', { name: 'Timing', exact: true });
      await timing.click();
      const viewport = page.getByRole('region', { name: 'Scrollable run times' });
      const bars = viewport.getByRole('button');
      assert.equal(await bars.count(), 9, 'timing excludes other games and settings');
      assert.deepEqual(await viewport.evaluate((el) => [
        el.scrollHeight > el.clientHeight, el.scrollWidth <= el.clientWidth, getComputedStyle(el).overflowY,
        getComputedStyle(el).scrollbarGutter,
      ]), [true, true, 'auto', 'stable']);
      await viewport.focus();
      await page.keyboard.press('PageDown');
      await page.waitForFunction(() => document.querySelector('.stats-chart-viewport').scrollTop > 0);
      await bars.nth(2).click();
      assert.equal(await bars.nth(2).getAttribute('aria-pressed'), 'true');
      await page.screenshot({ path: path.join(screenshots, `stats-timing-${width}.png`), fullPage: true });
      await press(tab('History'));
      const recent = page.getByRole('list', { name: 'Recent runs' });
      const search = page.getByRole('searchbox', { name: 'Search runs' });
      assert.equal(await recent.getByRole('listitem').count(), 10);
      await search.fill('Ten Frame');
      assert.equal(await recent.getByRole('listitem').count(), 1);
      const opener = recent.getByRole('button', { name: 'View run, Ten Frame run #1', exact: true });
      await press(opener);
      const modal = page.getByRole('dialog', { name: 'More Stats: Run #1' });
      await modal.waitFor();
      await press(modal.locator('details > summary').filter({ hasText: 'Question 1' }));
      assert.equal(await modal.getByText('Count the dots', { exact: true }).isVisible(), true);
      const detailUrl = page.url();
      await page.goBack();
      await modal.waitFor({ state: 'hidden' });
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'View run, Ten Frame run #1');
      assert.equal(await search.inputValue(), 'Ten Frame');
      await page.goForward();
      await modal.waitFor();
      await page.keyboard.press('Escape');
      await modal.waitFor({ state: 'hidden' });
      const deepLink = await context.newPage();
      try {
        await deepLink.goto(detailUrl);
        await deepLink.getByRole('dialog', { name: 'More Stats: Run #1' }).waitFor();
        await deepLink.keyboard.press('Escape');
        assert.equal(new URL(deepLink.url()).searchParams.get('detail'), null);
        assert.equal(await deepLink.getByRole('list', { name: 'Recent runs' }).getByRole('listitem').count(), 10);
        if (width === 1440) {
          await deepLink.goto(`${home}?view=stats&audience=grownups&player=${rocket.id}&detail=${runs[0].id}`);
          const olderDialog = deepLink.getByRole('dialog', { name: 'More Stats: Run #10' });
          await olderDialog.getByRole('button', { name: 'Suggest practice' }).click();
          await olderDialog.getByRole('link', { name: 'Use these settings' }).click();
          await deepLink.waitForURL((url) => url.searchParams.get('practice') === runs[0].id);
          assert.equal(await deepLink.getByText('The suggested practice run is no longer available for this player.').count(), 0);
          await deepLink.goto(`${home}?view=stats&audience=grownups&run=${runs[1].id}`);
          await deepLink.getByRole('button', { name: 'View linked run', exact: true }).click();
          await deepLink.getByRole('dialog', { name: 'More Stats: Run #11' }).waitFor();
          assert.equal(new URL(deepLink.url()).searchParams.get('detail'), runs[1].id);
        }
      } finally {
        await deepLink.close();
      }
      assert.equal(await saved(statsKey), legacy, 'Stats browsing only previews the migration');
      const update = page.getByRole('button', { name: 'Update saved history' });
      const review = page.getByText('Review older runs before updating', { exact: true });
      assert.equal(await update.isVisible(), false, 'history update requires opening the review');
      await press(review);
      if (width === 1440) {
        const older = page.getByRole('list', { name: 'Older runs' });
        assert.equal(await older.getByRole('listitem').count(), 2);
        async function saveInOtherTab(runNumber) {
          const migrated = JSON.parse(await saved(statsKey));
          migrated.recent.unshift({ ...runs.at(-1), id: id(runNumber), date: runs.at(-1).date + (runNumber - 12) * 86_400_000 });
          migrated.categories[category].count += 1;
          const value = JSON.stringify(migrated);
          const other = await context.newPage();
          try {
            await other.goto(home);
            await other.evaluate(({ key, value }) => navigator.locks.request(key,
              () => localStorage.setItem(key, value)), { key: statsKey, value });
          } finally {
            await other.close();
          }
          await page.bringToFront();
          return value;
        }
        const beforeUpdate = await saveInOtherTab(13);
        await press(update);
        await page.getByRole('status').filter({ hasText: 'No runs were removed' }).waitFor();
        assert.equal(await saved(statsKey), beforeUpdate, 'stale update does not write to storage');
        assert.equal(await update.isVisible(), false, 'refreshed review must be reopened');
        await page.waitForFunction(() => document.activeElement === document.querySelector('.stats-retention summary'));
        await press(review);
        assert.equal(await older.getByRole('listitem').count(), 3);
        const beforeStar = await saveInOtherTab(14);
        await press(older.getByRole('button', { name: 'Star run' }).first());
        await update.waitFor({ state: 'hidden' });
        await page.waitForFunction(() => document.activeElement === document.querySelector('.stats-retention summary'));
        assert.deepEqual(JSON.parse(await saved(statsKey)).recent, JSON.parse(beforeStar).recent,
          'starring an older run does not remove any legacy run');
        await press(review);
        assert.equal(await older.getByRole('listitem').count(), 3);
      }
      await press(update);
      await page.getByRole('status').filter({ hasText: 'Updated saved history' }).waitFor();
      assert.equal(JSON.parse(await saved(statsKey)).recent.length, width === 1440 ? 11 : 10);
      await press(prev);
      assert.equal(await player.textContent(), 'Owl');
      await press(next);
      assert.equal(await player.textContent(), 'Rocket');
      await press(next);
      assert.equal(await player.textContent(), 'Tiger');
      assert.equal(await search.inputValue(), '', 'switching players clears the prior search');
      const star = page.getByRole('button', { name: 'Star Quicksum run #1' });
      await press(star);
      await page.waitForFunction(() => document.querySelector('.stats-star')?.getAttribute('aria-pressed') === 'true');
      await page.getByRole('button', { name: 'Starred', exact: true }).click();
      assert.equal(await page.getByRole('list', { name: 'Starred runs' }).getByRole('listitem').count(), 1);
      await page.reload();
      assert.equal(await star.getAttribute('aria-pressed'), 'true');
      page.once('dialog', (dialog) => {
        assert.match(dialog.message(), /^Reset Tiger's arcade stats.*including starred runs.*Practice records/);
        return dialog.dismiss();
      });
      await reset.press('Enter');
      assert.equal(await star.getAttribute('aria-pressed'), 'true', 'cancel leaves stars intact');
      await page.evaluate((key) => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (target, value) {
          if (target === key) throw new Error('Storage blocked');
          return original.call(this, target, value);
        };
      }, tigerKey);
      page.once('dialog', (dialog) => dialog.accept());
      await reset.click();
      await page.getByRole('status').filter({ hasText: 'could not reset' }).waitFor();
      assert.equal(await star.getAttribute('aria-pressed'), 'true');
      await page.reload();
      const rocketBefore = await saved(statsKey);
      page.once('dialog', (dialog) => dialog.accept());
      await press(reset);
      await page.getByRole('status').filter({ hasText: 'Arcade stats reset.' }).waitFor();
      assert(await reset.isDisabled());
      assert.deepEqual(JSON.parse(await saved(tigerStars)), { runs: [] });
      assert.equal(await saved(statsKey), rocketBefore);
      assert.equal(JSON.parse(await saved(rosterKey)).current, rocket.id);
      for (const [key, value] of tigerPractice) assert.equal(await saved(key), value, key);
      await page.reload();
      assert(await reset.isDisabled(), 'empty history persists after reload');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Stats fits without horizontal scrolling');
    } finally {
      await context.close();
    }
  }
};
