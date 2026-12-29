const assert = require('node:assert/strict');
const path = require('node:path');

const statsKey = 'trainyobrain.arcade-stats.v1';
const rosterKey = 'trainyobrain.players.v1';
const rocket = { id: 'a'.repeat(32), name: 'Rocket', look: 0, existing: true };
const tiger = { id: 'b'.repeat(32), name: 'Tiger', look: 1, existing: false };
const day = Date.UTC(2026, 11, 23, 20);
const run = (number, category, times) => ({ id: String(number).padStart(32, '0'), date: day + number * 86400000, category, times });
const stats = (bestAverage, fastestQuestion, ...recentAverages) => ({
  count: recentAverages.length, bestAverage, fastestQuestion, recentAverages,
});
const compare = 'quicksum:2:9';
const otherSetting = 'quicksum:2:20';
const tigerKey = `trainyobrain.player.${tiger.id}.arcade-stats.v1`;
const mixedHistory = {
  categories: {
    [compare]: stats(1500, 1000, 1500, 2200, 2000),
    [otherSetting]: stats(5000, 5000, 5000),
    'frame:5:count': stats(9000, 9000, 9000),
  },
  recent: [
    run(5, compare, [1000, 3000]), run(4, otherSetting, [5000]),
    run(3, compare, [1200, 3200]), run(2, 'frame:5:count', [9000]),
    run(1, compare, [1200, 1800]),
  ],
};

async function checkProgress(page, snapshots, width) {
  const fits = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Stats fits without horizontal scrolling');
  const targetSize = async (control) => {
    const box = await control.boundingBox();
    assert(box && box.width >= 44 && box.height >= 44, 'control has a touch-sized target');
  };
  const game = page.getByRole('combobox', { name: 'Game', exact: true });
  const settings = page.getByRole('combobox', { name: 'Settings', exact: true });
  const selected = page.getByRole('region', { name: 'Selected run' });
  const chart = page.getByRole('table', { name: 'Recent runs' });
  const metric = (label) => page.locator('.stats-times > div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd');
  await game.waitFor();
  assert.equal(await game.inputValue(), 'quicksum');
  assert.equal(await settings.inputValue(), compare);
  await targetSize(game);
  await targetSize(settings);
  assert.equal(await metric('Fastest average').textContent(), '1.5 s');
  assert.equal(await metric('Typical average').textContent(), '2 s');
  assert.equal(await metric('Fastest question').textContent(), '1 s');
  assert.equal(await metric('Runs').textContent(), '3');
  assert.equal(await page.getByRole('heading', { name: 'Arcade Stats', exact: true }).count(), 1);
  assert(await chart.evaluate((table) => table.compareDocumentPosition(document.querySelector('.stats-run')) & Node.DOCUMENT_POSITION_FOLLOWING));
  assert.equal(await page.locator('.stats-chart .gb-axis:visible').count(), 0, 'Recent runs has no floating scale labels');
  assert.equal(await chart.locator('.gb-track:visible').count(), 3, 'Recent runs still shows the bars');
  assert.deepEqual(await chart.locator('.gb-display').allTextContents(), ['2 s', '2.2 s', '1.5 s']);
  const oldest = chart.getByRole('button', { name: /#1.*1\.5 s/ });
  await targetSize(oldest);
  if (width < 500) await oldest.tap();
  else {
    await oldest.press('Space');
    assert(await oldest.evaluate((el) => el === document.activeElement && getComputedStyle(el).outlineStyle !== 'none'));
  }
  assert.equal(await oldest.getAttribute('aria-current'), 'true');
  assert.equal(await selected.locator('time').getAttribute('datetime'), new Date(day + 86400000).toISOString());
  await selected.getByText('1.5 s', { exact: true }).waitFor();
  await selected.getByText('1.2 s', { exact: true }).waitFor();
  await selected.getByText('3 s', { exact: true }).waitFor();
  await fits();
  await page.screenshot({ path: path.join(snapshots, `stats-progress-${width}.png`), fullPage: true });
  const info = page.locator('summary', { hasText: 'About these stats' });
  const definition = page.getByText(/median of up to 10 recent run averages/);
  assert.equal(await definition.isVisible(), false);
  await targetSize(info);
  if (width < 500) await info.tap();
  else await info.press('Enter');
  await definition.waitFor();
  await page.getByText('Runs across all settings: 4', { exact: true }).waitFor();
  if (width < 500) await info.tap();
  else await info.press('Enter');
  if (width < 500) await settings.selectOption(otherSetting);
  else {
    await settings.press('ArrowDown');
    assert.equal(await settings.inputValue(), otherSetting);
  }
  assert.equal(await chart.count(), 0, 'unlike settings never form a series');
  await page.getByText('Finish one more run with these settings to see the chart.').waitFor();
  assert.equal(await metric('Runs').textContent(), '1');
  await selected.getByText('5 s', { exact: true }).first().waitFor();
  await fits();
  await game.selectOption('frame');
  assert.equal(await settings.inputValue(), 'frame:5:count');
  await selected.getByText('9 s', { exact: true }).first().waitFor();
  await game.selectOption('bonds');
  await page.getByRole('link', { name: 'Play Arcade', exact: true }).waitFor();
  assert.equal(await settings.count(), 0, 'no settings are fabricated for an unplayed game');
  assert.equal(await selected.count(), 0);
  await fits();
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
      await page.goto(`${base}/trainyobrain/?view=stats`);
      await page.evaluate(() => {
        localStorage.setItem('trainyobrain.arcade-stats.v1', JSON.stringify({
          categories: { 'quicksum:2:9': { count: 1, bestAverage: 2000, fastestQuestion: 1000, recentAverages: [2000] } },
          recent: [{ id: '00000000000000000000000000000001', date: Date.UTC(2026, 11, 23), category: 'quicksum:2:9', times: [1000, 3000] }],
        }));
        localStorage.setItem('regular-play', '{"settings":"saved","best":800}');
      });
      await page.reload();
      const reset = page.getByRole('button', { name: 'Reset stats', exact: true });
      const gameOptions = page.getByRole('combobox', { name: 'Game', exact: true }).locator('option');
      const expectedGames = ['GridSum', 'Ten Frame', 'Number Bonds', 'Quicksum', 'WordMix', 'Missing Number', 'First Letter', 'Array Multiply', 'Fraction Sprint'];
      await reset.waitFor();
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
      const selected = page.getByRole('region', { name: 'Selected run' });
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

      await page.evaluate(({ statsKey, rosterKey, mixedHistory, rocket, tiger, tigerKey, tigerHistory }) => {
        localStorage.setItem(rosterKey, JSON.stringify({ players: [rocket, tiger], current: rocket.id }));
        localStorage.setItem(statsKey, JSON.stringify(mixedHistory));
        localStorage.setItem(tigerKey, JSON.stringify(tigerHistory));
      }, {
        statsKey, rosterKey, mixedHistory, rocket, tiger, tigerKey,
        tigerHistory: { categories: { [compare]: stats(8000, 8000, 8000) }, recent: [run(6, compare, [8000])] },
      });
      await page.reload();
      await page.locator('.stats-player').getByText('Rocket').waitFor();
      await checkProgress(page, screenshots, width);
      const otherPage = await context.newPage();
      try {
        await otherPage.addInitScript(({ rosterKey, rocket, tiger }) => {
          localStorage.setItem(rosterKey, JSON.stringify({ players: [rocket, tiger], current: tiger.id }));
        }, { rosterKey, rocket, tiger });
        await otherPage.goto(`${base}/trainyobrain/?view=stats`);
        await otherPage.locator('.stats-player').getByText('Tiger').waitFor();
        await otherPage.getByText('Finish one more run with these settings to see the chart.').waitFor();
        assert.equal(await otherPage.getByRole('table', { name: 'Recent runs' }).count(), 0);
        await otherPage.getByRole('region', { name: 'Selected run' }).getByText('8 s', { exact: true }).first().waitFor();
        await page.reload();
        await page.locator('.stats-player').getByText('Rocket').waitFor();
        await page.getByRole('table', { name: 'Recent runs' }).waitFor();
      } finally {
        await otherPage.close();
      }
      const freshPage = await context.newPage();
      try {
        await freshPage.addInitScript(({ rosterKey, rocket }) => {
          const fresh = { id: 'c'.repeat(32), name: 'Fresh player', look: 2, existing: false };
          localStorage.setItem(rosterKey, JSON.stringify({ players: [rocket, fresh], current: fresh.id }));
        }, { rosterKey, rocket });
        await freshPage.goto(`${base}/trainyobrain/?view=stats`);
        await freshPage.locator('.stats-player').getByText('Fresh player').waitFor();
        const play = freshPage.getByRole('link', { name: 'Play Arcade', exact: true });
        assert.equal(new URL(await play.getAttribute('href'), freshPage.url()).search, '?game=arcade');
        assert.equal(await freshPage.getByRole('combobox', { name: 'Settings', exact: true }).count(), 0);
        assert(await freshPage.getByRole('button', { name: 'Reset stats', exact: true }).isDisabled());
        assert(await freshPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'fresh player page fits');
        await freshPage.screenshot({ path: path.join(screenshots, `stats-fresh-player-${width}.png`), fullPage: true });
      } finally {
        await freshPage.close();
      }
    } finally {
      await context.close();
    }
  }
};
