const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function checkStatsReset(browser, base, screenshots) {
  for (const [width, height, scale] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 740, 1]]) {
    const page = await browser.newPage({
      viewport: { width: Math.round(width / scale), height: Math.round(height / scale) },
      deviceScaleFactor: scale,
      hasTouch: width < 500,
    });
    try {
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
      const emptyGames = page.locator('.stats-game')
        .filter({ has: page.getByText('Play an arcade run to start your stats!', { exact: true }) })
        .getByRole('heading', { level: 3 });
      const expectedEmptyGames = ['GridSum', 'Ten Frame', 'Number Bonds', 'Quicksum', 'WordMix'];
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
      assert.equal(await page.locator('.stats-recent li').count(), 1, 'cancel leaves the visible run intact');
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
      assert.equal(await page.locator('.stats-recent li').count(), 1, 'failure retains the visible run');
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
      assert.deepEqual(await emptyGames.allTextContents(), expectedEmptyGames);
      assert(await reset.isDisabled());
      assert.equal(await page.locator('.stats-recent li').count(), 0);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'reset page fits');
      assert.equal(await page.evaluate(() => localStorage.getItem('regular-play')), '{"settings":"saved","best":800}');
      await page.screenshot({ path: path.join(screenshots, `stats-reset-empty-${width}.png`), fullPage: true });
      await page.reload();
      await reset.waitFor();
      assert(await reset.isDisabled(), 'empty stats persist after reload');
      assert.deepEqual(await emptyGames.allTextContents(), expectedEmptyGames);
    } finally {
      await page.close();
    }
  }
};
