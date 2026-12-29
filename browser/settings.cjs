const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function checkSettings(browser, home, screenshots) {
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 720, 1]]) {
    const hasTouch = width < 721;
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, hasTouch });
    try {
      const url = new URL('?view=settings', home).href;
      const settings = page.getByRole('region', { name: 'Settings', exact: true });
      const back = settings.getByRole('link', { name: 'Back to lobby', exact: true });
      const sound = settings.getByRole('group', { name: 'Sound', exact: true }).getByRole('checkbox', { name: 'Game sounds' });
      const display = settings.getByRole('group', { name: 'Display options', exact: true });
      const mostPlayed = display.getByRole('checkbox', { name: 'Most played' });
      const previews = display.getByRole('checkbox', { name: 'Animated game previews' });
      const quickSound = page.getByRole('switch', { name: 'Sound', exact: true });
      const menu = page.getByRole('button', { name: 'Menu', exact: true });
      await page.goto(url);
      await settings.waitFor();
      assert.match(await page.title(), /^Settings\b/);
      assert(await page.locator('#game-guides').isHidden());
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      assert(await mostPlayed.isChecked());
      assert(await previews.isChecked());
      for (const preference of [sound, mostPlayed, previews]) {
        assert((await preference.locator('..').boundingBox()).height >= 44);
      }
      await back.focus();
      for (const preference of [sound, mostPlayed, previews]) {
        await page.keyboard.press('Tab');
        assert(await preference.evaluate((input) => input === document.activeElement && input.matches(':focus-visible')));
      }
      await sound.check();
      if (hasTouch) await mostPlayed.locator('..').tap({ position: { x: 12, y: 22 } });
      else await mostPlayed.uncheck();
      await previews.uncheck();
      await page.reload();
      await settings.waitFor();
      assert(await sound.isChecked());
      assert.equal(await mostPlayed.isChecked(), false);
      assert.equal(await previews.isChecked(), false);
      await back.click();
      await quickSound.waitFor();
      assert(await quickSound.isChecked());
      await quickSound.click();
      await menu.click();
      const menuList = page.locator('#lobby-menu-list');
      assert.equal(await menuList.locator('input, [role=switch]').count(), 0);
      await menuList.getByRole('link', { name: 'Settings', exact: true }).click();
      assert.equal(page.url(), url);
      assert.equal(await sound.isChecked(), false);
      await sound.check();
      await page.screenshot({ path: path.join(screenshots, `settings-after-${width}.png`) });
      await page.goBack();
      await page.waitForFunction(() => document.querySelector('.sound-toggle')?.getAttribute('aria-checked') === 'true');
      await page.goto(new URL('?game=quicksum', home).href);
      assert(await quickSound.isChecked());
      await quickSound.click();
      await page.goto(url);
      assert.equal(await sound.isChecked(), false);
    } finally {
      await page.close();
    }
  }
};
