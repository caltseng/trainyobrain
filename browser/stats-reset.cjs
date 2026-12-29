const assert = require('node:assert/strict');
const path = require('node:path');

const statsKey = 'trainyobrain.arcade-stats.v1';
const rosterKey = 'trainyobrain.players.v1';
const rocket = { id: 'a'.repeat(32), name: 'Rocket', look: 0, existing: true };
const tiger = { id: 'b'.repeat(32), name: 'Tiger', look: 1, existing: false };
const owl = { id: 'd'.repeat(32), name: 'Owl', look: 2, existing: false };
const playerName = (page) => page.locator('#stats-player-name');
const previousPlayer = (page) => page.getByRole('button', { name: 'Previous player' });
const nextPlayer = (page) => page.getByRole('button', { name: 'Next player' });
const day = Date.UTC(2026, 11, 23, 20);
const run = (number, category, times) => ({ id: String(number).padStart(32, '0'), date: day + number * 86400000, category, times });
const stats = (bestAverage, fastestQuestion, ...recentAverages) => ({
  count: recentAverages.length, bestAverage, fastestQuestion, recentAverages,
});
const compare = 'quicksum:2:9';
const otherSetting = 'quicksum:2:20';
const tigerKey = `trainyobrain.player.${tiger.id}.arcade-stats.v1`;
const gameLabel = 'Pick a game to see its runs';
const mixedHistory = {
  categories: {
    [compare]: stats(1500, 1000, 1500, 2200, 2000),
    [otherSetting]: stats(5000, 5000, 5000),
    'frame:5:count': stats(9000, 9000, 9000),
  },
  recent: [
    run(5, compare, [1000, 3000]), run(4, otherSetting, [5000]),
    run(3, compare, [1200, 3200]), run(2, 'frame:5:count', [9000]),
    { ...run(1, compare, [1200, 1800]), firstTries: [true, false], answers: [
      [{ prompt: '2 + 3', submitted: '5', correct: '5' }],
      [{ prompt: '1 + 2', submitted: '4', correct: '3' }],
    ] },
  ],
};

async function checkProgress(page, snapshots, width) {
  const fits = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Stats fits without horizontal scrolling');
  const targetSize = async (control) => {
    const box = await control.boundingBox();
    assert(box && box.width >= 44 && box.height >= 44, 'control has a touch-sized target');
  };
  const game = page.getByRole('combobox', { name: gameLabel });
  const search = page.getByRole('searchbox', { name: 'Search runs' });
  const chart = page.getByRole('list', { name: 'Recent runs' });
  const selected = page.getByRole('region', { name: 'Same-settings stats' });
  const overview = page.getByRole('region', { name: 'All games overview' });
  const detail = page.getByRole('region', { name: 'More Stats: Run #1' });
  const metric = (label) => selected.locator('dl > div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd');
  await game.waitFor();
  assert.equal(await game.inputValue(), 'quicksum');
  await targetSize(game);
  await targetSize(search);
  await targetSize(previousPlayer(page));
  await targetSize(nextPlayer(page));
  assert.equal(await playerName(page).textContent(), 'Rocket');
  assert.equal(await page.getByRole('combobox').count(), 1, 'only the game dropdown remains');
  const [prev, name, next] = await Promise.all([previousPlayer(page), playerName(page), nextPlayer(page)].map((el) => el.boundingBox()));
  const pageBox = await page.locator('.stats-page').boundingBox();
  assert(prev.x + prev.width < name.x && name.x + name.width < next.x);
  assert(Math.abs(name.x + name.width / 2 - (pageBox.x + pageBox.width / 2)) <= 1, 'player name is centered');
  assert.equal(prev.y + prev.height / 2, next.y + next.height / 2, 'arrows share the player header row');
  const totalValues = ['2 of 10', '5', '8', '0 min 26 sec', '5.1 s', '3.2 s', '1/2', '50%'];
  assert.deepEqual(await overview.locator('.stats-times dd').allTextContents(), totalValues);
  await page.getByText(/First-try coverage: 2 of 8 questions across 1 of 5 runs/).waitFor();
  assert.equal(await metric('Fastest average').textContent(), '1.5 s');
  assert.equal(await metric('Typical average').textContent(), '2.0 s');
  assert.equal(await metric('Fastest question').textContent(), '1.0 s');
  assert.equal(await metric('Runs').textContent(), '3');
  assert.equal(await page.getByRole('heading', { name: 'Grown-up stats', exact: true }).count(), 1);
  assert.equal(await page.locator('.stats-chart .gb-axis:visible').count(), 0, 'Recent runs has no floating scale labels');
  assert.equal(await chart.locator('.stats-bar-fill:visible').count(), 4);
  assert.deepEqual(await chart.locator('.stats-bar-time').allTextContents(), ['1.5 s', '2.2 s', '5.0 s', '2.0 s']);
  assert.deepEqual(await chart.locator('.stats-score').allTextContents(), ['First try: 1/2']);
  const legend = page.getByRole('list', { name: 'Games and saved run counts' });
  const sections = page.locator('.stats-pie .gp-slice:visible');
  assert.deepEqual(await sections.locator('title').allTextContents(), ['1. Ten Frame: 1 run', '2. Quicksum: 4 runs']);
  assert(await sections.evaluateAll((slices) => slices.every((slice) => slice.getTotalLength() > 0)));
  assert.deepEqual(await legend.getByRole('button').allTextContents(), ['Ten Frame: 1 run', 'Quicksum: 4 runs']);
  assert.deepEqual(await legend.locator('button span').evaluateAll((swatches) => swatches.map((el) => getComputedStyle(el).backgroundColor)),
    await sections.evaluateAll((slices) => slices.map((el) => getComputedStyle(el).fill)));
  const frameLegend = legend.getByRole('button', { name: 'Ten Frame: 1 run' });
  const orderedSections = page.locator('#stats-player-name, .stats-page select, #stats-chart-heading, #stats-settings-heading, #stats-overview-heading, #stats-mix-heading');
  assert.deepEqual(await orderedSections.evaluateAll((elements) => elements.map((el) =>
    el.id || el.labels[0].firstChild.textContent.trim())), [
    'stats-player-name', gameLabel, 'stats-chart-heading', 'stats-settings-heading', 'stats-overview-heading', 'stats-mix-heading',
  ], 'Stats sections follow the intended reading order');
  const tops = await orderedSections.evaluateAll((elements) => elements.map((el) => el.getBoundingClientRect().top));
  assert(tops.every((top, index) => index === 0 || top > tops[index - 1]), 'Stats sections are stacked in reading order');
  if (width >= 500) {
    await previousPlayer(page).focus();
    const scores = page.getByRole('list', { name: 'First-try scores, oldest first' });
    for (const control of [nextPlayer(page), page.getByRole('button', { name: 'Games by day', exact: true }), game, search,
      ...await chart.getByRole('button').all(),
      selected.locator('summary'), ...await scores.getByRole('button').all(), frameLegend]) {
      await page.keyboard.press('Tab');
      assert(await control.evaluate((el) => el === document.activeElement), 'Tab follows the visible Stats order');
    }
  }
  await targetSize(frameLegend);
  await frameLegend.press('Enter');
  assert.equal(await game.inputValue(), 'frame');
  assert.deepEqual(await chart.locator('.stats-bar-time').allTextContents(), ['9.0 s']);
  await game.selectOption('quicksum');
  assert.equal(await legend.getByRole('button', { name: 'Quicksum: 4 runs' }).getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await chart.locator('time').evaluateAll((times) => times.map((time) => time.dateTime)),
    [1, 3, 4, 5].map((number) => new Date(day + number * 86400000).toISOString()));
  assert.deepEqual(await chart.locator('.stats-bar-fill').evaluateAll((fills) => fills.map((el) => Math.round(Number.parseFloat(el.style.width) * 100) / 100)),
    [1500 / 2200 * 100, 100, 100, 2000 / 2200 * 100].map((width) => Math.round(width * 100) / 100));
  assert.equal(await page.getByText(/Scroll to see more/).count(), 0, 'short histories need no scroll hint');
  assert(await page.locator('.stats-chart-viewport').evaluate((el) => el.scrollHeight === el.clientHeight));
  const other = chart.getByRole('button', { name: /Select run #3.*5\.0 s/ });
  await other.press('Enter');
  await legend.getByRole('button', { name: 'Quicksum: 4 runs' }).press('Enter');
  assert.equal(await other.getAttribute('aria-current'), 'true', 'reselecting the active game preserves the run');
  const best = page.getByRole('region', { name: 'Saved progress' }).locator('div')
    .filter({ has: page.getByText('Best saved score', { exact: true }) }).locator('dt + dd');
  assert.equal(await best.textContent(), 'Not recorded', 'the best score uses the selected run settings, not the newest run settings');
  const oldest = chart.getByRole('button', { name: /Select run #1.*1\.5 s/ });
  await targetSize(oldest);
  if (width < 500) await oldest.tap();
  else {
    await oldest.press('Space');
    assert(await oldest.evaluate((el) => el === document.activeElement && getComputedStyle(el).outlineStyle !== 'none'));
  }
  assert.equal(await oldest.getAttribute('aria-current'), 'true');
  assert.equal(await detail.count(), 0, 'selecting a bar does not open the detail page');
  await fits();
  await page.screenshot({ path: path.join(snapshots, `stats-progress-${width}.png`), fullPage: true });
  const more = chart.getByRole('button', { name: 'More Stats for run #1', exact: true });
  await targetSize(more);
  if (width < 500) await more.tap();
  else await more.press('Enter');
  await detail.waitFor();
  assert.equal(new URL(page.url()).searchParams.get('detail'), run(1).id);
  assert.equal(await overview.isVisible(), false);
  assert.deepEqual(await detail.locator('.stats-run-summary dl:visible dd').allTextContents(), ['1/2', '50%', '1.5 s', '1.2 s', '0 min 3 sec']);
  const questions = detail.locator('.stats-round-times summary');
  assert.deepEqual(await questions.allTextContents(), ['Question 11.2 sFirst try', 'Question 21.8 sNeeded a retry']);
  assert.equal(await detail.locator('.stats-answer:visible').count(), 0);
  await targetSize(questions.first());
  await questions.first().press('Enter');
  await questions.last().click();
  assert.deepEqual(await detail.locator('.stats-answer:visible dd').allTextContents(), ['2 + 3', '5', '5', '1 + 2', '4', '3']);
  const suggest = detail.getByRole('button', { name: 'Suggest practice' });
  await targetSize(suggest);
  const use = detail.getByRole('link', { name: 'Use these settings' });
  assert.equal(await use.isVisible(), false);
  await suggest.click();
  assert.equal(await suggest.getAttribute('aria-expanded'), 'true');
  await use.waitFor();
  await fits();
  await page.screenshot({ path: path.join(snapshots, `stats-details-${width}.png`), fullPage: true });
  await suggest.click();
  assert.equal(await use.isVisible(), false);
  await detail.getByRole('button', { name: 'Back to Stats' }).click();
  await detail.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'More Stats for run #1');
  assert.equal(await oldest.getAttribute('aria-current'), 'true');
  await more.click();
  await suggest.click();
  const saved = () => page.evaluate(() => localStorage.getItem('trainyobrain.game-settings.v1'));
  const before = await saved();
  await use.click();
  const setup = page.locator('.lobby-setup-summary');
  await setup.waitFor();
  assert.match(await setup.innerText(), /2 numbers up to 5.*Practice/);
  await page.getByRole('button', { name: 'Customize' }).click();
  const customize = page.getByRole('dialog');
  await customize.getByRole('combobox', { name: 'Maximum number' }).selectOption('9');
  await customize.getByRole('button', { name: 'Done' }).click();
  assert.equal(await setup.innerText(), 'Custom difficulty · Practice');
  assert.equal(await saved(), before);
  await page.getByRole('radio', { name: 'Ten Frame', exact: true }).locator('..').click();
  await page.getByRole('radio', { name: 'Quicksum', exact: true }).locator('..').click();
  assert.match(await setup.innerText(), /3 numbers up to 9.*Arcade/);
  assert.equal(await saved(), before);
  await page.goto(new URL('?view=stats&audience=grownups&detail=' + run(1).id, page.url()).href);
  await detail.getByRole('button', { name: 'Back to Stats' }).click();
  await detail.waitFor({ state: 'hidden' });
  assert.equal(await oldest.getAttribute('aria-current'), 'true', 'direct detail entry returns to its run');
  await game.selectOption('all');
  assert.deepEqual(await chart.locator('.stats-run-game').allTextContents(),
    ['Quicksum', 'Ten Frame', 'Quicksum', 'Quicksum', 'Quicksum'].map((name) => `${name} · `));
  assert.deepEqual(await chart.locator('time').evaluateAll((times) => times.map((time) => time.dateTime)),
    [1, 2, 3, 4, 5].map((number) => new Date(day + number * 86400000).toISOString()));
  const played = await chart.locator('time').nth(1).textContent();
  await page.screenshot({ path: path.join(snapshots, `stats-all-games-${width}.png`), fullPage: true });
  await search.fill(played);
  assert.deepEqual(await chart.locator('.stats-bar-time').allTextContents(), ['9.0 s']);
  await search.fill('maximum 20');
  assert.deepEqual(await chart.locator('.stats-bar-time').allTextContents(), ['5.0 s']);
  assert.equal(await metric('Runs').textContent(), '3', 'search does not reselect or narrow the same-settings comparison');
  await search.fill('#2');
  assert.deepEqual(await chart.locator('.stats-bar-time').allTextContents(), ['2.2 s']);
  await search.fill('ten frame');
  await chart.getByRole('button', { name: 'More Stats for run #1, Ten Frame' }).click();
  await detail.getByRole('button', { name: 'Back to Stats' }).click();
  await detail.waitFor({ state: 'hidden' });
  assert.equal(await game.inputValue(), 'all');
  assert.equal(await search.inputValue(), 'ten frame');
  assert.deepEqual(await chart.locator('.stats-bar-time').allTextContents(), ['9.0 s']);
  await game.selectOption('quicksum');
  await page.getByRole('status').filter({ hasText: 'No runs match your search.' }).waitFor();
  await frameLegend.click();
  assert.equal(await game.inputValue(), 'frame');
  assert.equal(await search.inputValue(), 'ten frame');
  assert.deepEqual(await overview.locator('.stats-times dd').allTextContents(), totalValues);
  assert.deepEqual(await sections.locator('title').allTextContents(), ['1. Ten Frame: 1 run', '2. Quicksum: 4 runs']);
  await search.fill('');
  await game.selectOption('quicksum');
  const info = page.locator('summary', { hasText: 'About these stats' });
  const definition = page.getByText(/median of up to 10 recent run averages/);
  assert.equal(await definition.isVisible(), false);
  await targetSize(info);
  if (width < 500) await info.tap();
  else await info.press('Enter');
  await definition.waitFor();
  if (width < 500) await info.tap();
  else await info.press('Enter');
  await chart.getByRole('button', { name: /Select run #3, .*maximum 20/ }).click();
  assert.equal(await metric('Runs').textContent(), '1');
  assert.equal(await metric('Typical average').textContent(), '5.0 s');
  await fits();
  await game.selectOption('frame');
  assert.deepEqual(await chart.locator('.stats-bar-time').allTextContents(), ['9.0 s']);
  await game.selectOption('bonds');
  await page.getByRole('link', { name: 'Play Arcade', exact: true }).waitFor();
  assert.equal(await selected.count(), 0);
  assert.equal(await chart.count(), 0);
  assert.deepEqual(await overview.locator('.stats-times dd').allTextContents(), totalValues, 'the picker filters history only');
  await fits();
}

async function checkLongHistory(page, screenshots, width) {
  const recent = Array.from({ length: 8 }, (_, index) => {
    const number = 8 - index;
    return run(number, compare, [number * 250, number * 750]);
  });
  const history = { categories: { [compare]: stats(500, 250, ...recent.map(({ times }) => (times[0] + times[1]) / 2)) }, recent };
  await page.evaluate(({ statsKey, history }) => localStorage.setItem(statsKey, JSON.stringify(history)), { statsKey, history });
  await page.reload();
  const viewport = page.getByRole('region', { name: 'Scrollable run history' });
  const heading = page.getByRole('heading', { name: 'Recent runs', exact: true });
  const bars = viewport.getByRole('button', { name: /Select run #/ });
  await heading.waitFor();
  await page.getByText(/8 runs · Scroll to see more/).waitFor();
  assert.equal(await viewport.getByRole('list', { name: 'Recent runs' }).count(), 1);
  assert.equal(await bars.count(), 8);
  const layout = await viewport.evaluate((el) => {
    return {
      vertical: el.scrollHeight > el.clientHeight,
      horizontal: el.scrollWidth > el.clientWidth, overflow: getComputedStyle(el).overflowY,
    };
  });
  assert.deepEqual(layout, { vertical: true, horizontal: false, overflow: 'auto' }, `bounded history at ${width}px`);
  assert.deepEqual(await viewport.locator('.stats-bar-fill').evaluateAll((fills) => fills.map((el) => [
    getComputedStyle(el).backgroundColor, Number.parseFloat(el.style.width),
  ])), [
    ['rgb(105, 234, 255)', 12.5], ['rgb(218, 199, 255)', 25], ['rgb(255, 185, 216)', 37.5],
    ['rgb(105, 234, 255)', 50], ['rgb(218, 199, 255)', 62.5], ['rgb(255, 185, 216)', 75],
    ['rgb(105, 234, 255)', 87.5], ['rgb(218, 199, 255)', 100],
  ]);
  assert.deepEqual(await viewport.locator('.stats-bar-time').allTextContents(), ['0.5 s', '1.0 s', '1.5 s', '2.0 s', '2.5 s', '3.0 s', '3.5 s', '4.0 s']);
  await page.screenshot({ path: path.join(screenshots, `stats-long-${width}.png`), fullPage: true });
  const older = bars.nth(6);
  if (width < 500) {
    await viewport.scrollIntoViewIfNeeded();
    const { x, y, width: listWidth, height } = await viewport.boundingBox();
    const client = await page.context().newCDPSession(page);
    const point = { x: Math.round(x + listWidth / 2), y: Math.round(y + height - 20) };
    try {
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      for (let offset = 40; offset <= 320; offset += 40) {
        await client.send('Input.dispatchTouchEvent', {
          type: 'touchMove', touchPoints: [{ x: point.x, y: point.y - offset }],
        });
      }
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await client.detach();
    }
    await page.waitForFunction(() => document.querySelector('.stats-chart-viewport').scrollTop > 0);
    await older.tap();
  } else {
    await viewport.hover();
    await page.mouse.wheel(0, 160);
    await page.waitForFunction(() => document.querySelector('.stats-chart-viewport').scrollTop > 0);
    await viewport.focus();
    await page.keyboard.press('Tab');
    assert(await viewport.locator('.stats-date').first().evaluate((el) => el === document.activeElement),
      'each run date is in the keyboard order before its time bar');
    for (let index = 0; index < 19; index++) await page.keyboard.press('Tab');
    assert(await older.evaluate((el) => el === document.activeElement && el.matches(':focus-visible')
      && getComputedStyle(el).outlineStyle === 'solid'), 'tabbing reaches a visibly focused run');
    await page.keyboard.press('Enter');
  }
  assert(await viewport.evaluate((el) => el.scrollTop > 0
    && !el.contains(document.getElementById('stats-chart-heading')) && !el.contains(document.querySelector('.stats-run'))));
  assert.equal(await older.getAttribute('aria-current'), 'true');
  assert.equal(await bars.last().getAttribute('aria-current'), null);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'long history does not create page overflow');
  const opener = viewport.getByRole('button', { name: 'More Stats for run #7' });
  await opener.scrollIntoViewIfNeeded();
  const position = () => viewport.evaluate((el) => ({ list: el.scrollTop, page: window.scrollY }));
  const previous = await position();
  await opener.click();
  await page.getByRole('heading', { name: 'More Stats: Run #7' }).waitFor();
  await page.goBack();
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'More Stats for run #7');
  assert.deepEqual(await position(), previous);
  assert.equal(await older.getAttribute('aria-current'), 'true');
  const fromFinish = new URL(page.url());
  fromFinish.searchParams.set('game', 'quicksum');
  fromFinish.searchParams.set('run', recent[1].id);
  await page.goto(fromFinish.href);
  assert.equal(await bars.nth(6).getAttribute('aria-current'), 'true');
  assert.equal(await bars.last().getAttribute('aria-current'), null, 'the entry target wins over the newest run');
  await page.waitForFunction(() => document.querySelector('.stats-chart-viewport').scrollTop > 0);
  assert.equal(await page.getByRole('dialog').count(), 0);
  fromFinish.searchParams.set('run', 'expired');
  await page.goto(fromFinish.href);
  assert.equal(await page.getByRole('combobox', { name: gameLabel }).inputValue(), 'quicksum');
  assert.equal(await bars.count(), 8);
  assert.equal(await bars.last().getAttribute('aria-current'), 'true', 'an unavailable run falls back to the latest run in the requested game');
}

module.exports = async function checkStatsReset(browser, base, screenshots) {
  for (const [width, height, scale] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 740, 1]]) {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: scale,
      hasTouch: width < 500,
      isMobile: width < 500,
      locale: 'en-US',
    });
    try {
      const page = await context.newPage();
      await page.goto(`${base}/trainyobrain/?view=stats&audience=grownups`);
      await page.evaluate(() => {
        localStorage.setItem('trainyobrain.arcade-stats.v1', JSON.stringify({
          categories: { 'quicksum:2:9': { count: 1, bestAverage: 2000, fastestQuestion: 1000, recentAverages: [2000] } },
          recent: [{ id: '00000000000000000000000000000001', date: Date.UTC(2026, 11, 23), category: 'quicksum:2:9', times: [1000, 3000] }],
        }));
        localStorage.setItem('regular-play', '{"settings":"saved","best":800}');
      });
      await page.reload();
      const reset = page.getByRole('button', { name: 'Reset stats', exact: true });
      const gameOptions = page.getByRole('combobox', { name: gameLabel }).locator('option');
      const expectedGames = ['All games', ...['GridSum', 'Ten Frame', 'Number Bonds', 'Quicksum', 'WordMix', 'Missing Number', 'First Letter', 'Array Multiply', 'Fraction Sprint', 'Picture Pick']
        .map((name) => `${name} — No runs yet`)];
      await reset.waitFor();
      assert.equal(await playerName(page).textContent(), 'Guest');
      assert.equal(await previousPlayer(page).count() + await nextPlayer(page).count(), 0, 'a sole player has no inert arrows');
      assert(await reset.isEnabled());
      assert(await reset.evaluate((el) => {
        const bounds = el.getBoundingClientRect();
        return bounds.width >= 44 && bounds.height >= 44;
      }), 'reset has a touch-sized target');
      await reset.focus();
      assert(await reset.evaluate((el) => getComputedStyle(el).outlineStyle !== 'none'), 'keyboard focus is visible');
      page.once('dialog', async (dialog) => {
        assert.equal(dialog.type(), 'confirm');
        assert.match(dialog.message(), /Practice records and settings will stay/);
        await dialog.dismiss();
      });
      await page.keyboard.press('Enter');
      const selected = page.getByRole('list', { name: 'Recent runs' });
      assert.equal(await selected.count(), 1, 'cancel leaves the visible run intact');
      assert(await reset.isEnabled());

      await page.evaluate(() => {
        window.originalSetItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key === 'trainyobrain.arcade-stats.v1') throw new Error('Storage blocked');
          return window.originalSetItem.call(this, key, value);
        };
      });
      page.once('dialog', (dialog) => dialog.accept());
      await reset.click();
      await page.getByRole('status').filter({ hasText: 'could not reset' }).waitFor();
      assert.equal(await selected.count(), 1, 'failure retains the visible run');
      assert(await reset.isEnabled(), 'failure permits retry');
      await page.evaluate(() => { Storage.prototype.setItem = window.originalSetItem; });
      await page.screenshot({ path: path.join(screenshots, `stats-reset-retry-${width}.png`), fullPage: true });

      page.once('dialog', (dialog) => dialog.accept());
      if (width < 500) await reset.tap();
      else {
        await reset.focus();
        await page.keyboard.press('Enter');
      }
      await page.getByRole('status').filter({ hasText: 'Arcade stats reset.' }).waitFor();
      await page.getByRole('link', { name: 'Play Arcade', exact: true }).waitFor();
      assert.deepEqual(await gameOptions.allTextContents(), expectedGames);
      assert.deepEqual(await page.locator('.stats-overview dd').allTextContents(), ['0 of 10', '0', '0', '0 min 0 sec']);
      assert(await reset.isDisabled());
      assert.equal(await selected.count(), 0);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'reset page fits');
      assert.equal(await page.evaluate(() => localStorage.getItem('regular-play')), '{"settings":"saved","best":800}');
      await page.screenshot({ path: path.join(screenshots, `stats-reset-empty-${width}.png`), fullPage: true });
      await page.reload();
      await reset.waitFor();
      assert(await reset.isDisabled(), 'empty stats persist after reload');
      await page.getByRole('link', { name: 'Play Arcade', exact: true }).waitFor();
      assert.deepEqual(await gameOptions.allTextContents(), expectedGames);

      await page.evaluate(({ statsKey, rosterKey, mixedHistory, rocket, tiger, owl, tigerKey, tigerHistory }) => {
        localStorage.setItem(rosterKey, JSON.stringify({ players: [rocket, tiger, owl], current: rocket.id }));
        localStorage.setItem(statsKey, JSON.stringify(mixedHistory));
        localStorage.setItem(tigerKey, JSON.stringify(tigerHistory));
      }, {
        statsKey, rosterKey, mixedHistory, rocket, tiger, owl, tigerKey,
        tigerHistory: { categories: { [compare]: stats(59100, 59100, 59100) }, recent: [run(6, compare, [59100])] },
      });
      await page.reload();
      await checkProgress(page, screenshots, width);
      const player = playerName(page);
      const move = async (control) => width < 500 ? control.tap() : control.press('Enter');
      await move(previousPlayer(page));
      assert.equal(await player.textContent(), 'Owl', 'previous wraps to the last roster player, not Guest');
      await move(nextPlayer(page));
      assert.equal(await player.textContent(), 'Rocket', 'next wraps to the first roster player');
      await move(nextPlayer(page));
      assert.equal(await player.textContent(), 'Tiger', 'next advances exactly one player');
      await page.getByRole('combobox', { name: gameLabel }).selectOption('quicksum');
      const search = page.getByRole('searchbox', { name: 'Search runs' });
      await search.fill('Quicksum');
      assert.deepEqual(await page.locator('.stats-overview dd').allTextContents(), ['1 of 10', '1', '1', '1 min 0 sec', '59.1 s', '59.1 s']);
      assert.deepEqual(await page.getByRole('list', { name: 'Games and saved run counts' }).getByRole('button').allTextContents(),
        ['Quicksum: 1 run']);
      assert.match(await gameOptions.filter({ hasText: 'Quicksum' }).textContent(), /1 run · 1 round/);
      await page.getByRole('button', { name: 'More Stats for run #1' }).click();
      await page.getByRole('heading', { name: 'More Stats: Run #1' }).waitFor();
      assert.deepEqual(await page.locator('.stats-run-summary dd:visible').allTextContents(), ['Not recorded', '59.1 s', '59.1 s', '1 min 0 sec']);
      assert.equal(await page.locator('.stats-round-times summary').count(), 0, 'legacy timing has no fake answers');
      assert.match(await page.locator('.stats-detail header p').textContent(), /^Tiger/);
      await page.getByRole('button', { name: 'Back to Stats' }).click();
      assert.equal(await player.textContent(), 'Tiger');
      assert.equal(await search.inputValue(), 'Quicksum');
      assert.equal(await page.getByRole('combobox', { name: gameLabel }).inputValue(), 'quicksum');
      assert.equal(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).current, rosterKey), rocket.id);
      await move(previousPlayer(page));
      const otherPage = await context.newPage();
      try {
        await otherPage.addInitScript(({ rosterKey, rocket, tiger }) => {
          localStorage.setItem(rosterKey, JSON.stringify({ players: [rocket, tiger], current: tiger.id }));
        }, { rosterKey, rocket, tiger });
        await otherPage.goto(`${base}/trainyobrain/?view=stats&audience=grownups`);
        assert.equal(await playerName(otherPage).textContent(), 'Tiger');
        await otherPage.getByRole('button', { name: /Select run #1.*59\.1 s/ }).waitFor();
        await page.reload();
        assert.equal(await player.textContent(), 'Rocket');
        await selected.waitFor();
        const legacy = await page.evaluate((key) => localStorage.getItem(key), statsKey);
        await move(nextPlayer(page));
        page.once('dialog', (dialog) => {
          assert.match(dialog.message(), /^Reset Tiger's arcade stats/);
          return dialog.accept();
        });
        await reset.click();
        await page.getByRole('status').filter({ hasText: 'Arcade stats reset.' }).waitFor();
        assert.equal(await page.evaluate((key) => localStorage.getItem(key), statsKey), legacy);
        assert.equal(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).recent.length, tigerKey), 0);
        await move(previousPlayer(page));
        await otherPage.goto(`${base}/trainyobrain/?view=stats&audience=grownups&player=${'f'.repeat(32)}&detail=${run(1).id}`);
        await otherPage.getByRole('status').filter({ hasText: 'This player is no longer available.' }).waitFor();
        assert.equal(await otherPage.getByRole('heading', { name: /More Stats: Run/ }).count(), 0);
      } finally {
        await otherPage.close();
      }
      const freshPage = await context.newPage();
      try {
        await freshPage.addInitScript(({ rosterKey, rocket }) => {
          const fresh = { id: 'c'.repeat(32), name: 'Fresh player', look: 2, existing: false };
          localStorage.setItem(rosterKey, JSON.stringify({ players: [rocket, fresh], current: fresh.id }));
        }, { rosterKey, rocket });
        await freshPage.goto(`${base}/trainyobrain/?view=stats&audience=grownups`);
        assert.equal(await playerName(freshPage).textContent(), 'Fresh player');
        const play = freshPage.getByRole('link', { name: 'Play Arcade', exact: true });
        assert.equal(new URL(await play.getAttribute('href'), freshPage.url()).search, '?game=arcade');
        assert.equal(await freshPage.getByRole('combobox').count(), 1);
        assert(await freshPage.getByRole('button', { name: 'Reset stats', exact: true }).isDisabled());
        assert(await freshPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'fresh player page fits');
        await freshPage.screenshot({ path: path.join(screenshots, `stats-fresh-player-${width}.png`), fullPage: true });
      } finally {
        await freshPage.close();
      }
      await checkLongHistory(page, screenshots, width);
    } finally {
      await context.close();
    }
  }
};
