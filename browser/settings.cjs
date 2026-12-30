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
      await menuList.getByRole('button', { name: 'Parent settings', exact: true }).click();
      const panel = page.getByRole('dialog', { name: 'Parent settings', exact: true });
      await panel.waitFor();
      assert.equal(page.url(), home, 'the side panel keeps the lobby route');
      const panelSound = panel.getByRole('checkbox', { name: 'Game sounds' });
      assert.equal(await panelSound.isChecked(), false);
      assert(await panel.getByRole('heading', { name: 'Parent settings', exact: true }).evaluate((el) => el === document.activeElement));
      const panelBox = await panel.boundingBox();
      const contentRight = await page.evaluate(() => document.body.getBoundingClientRect().right);
      assert(Math.abs(panelBox.x + panelBox.width - contentRight) <= 1, 'parent settings meets the right edge inside the native scrollbar gutter');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
      await page.keyboard.press('Tab');
      assert(await panelSound.evaluate((el) => el === document.activeElement && el.matches(':focus-visible')));
      await menu.evaluate((el) => el.focus());
      assert(await panel.evaluate((el) => el.contains(document.activeElement)), 'the modal keeps background controls inert');
      await panelSound.check();
      await panel.getByRole('combobox', { name: 'Preferred lobby category' }).selectOption('Reading');
      await page.screenshot({ path: path.join(screenshots, `settings-after-${width}.png`) });
      await page.keyboard.press('Escape');
      await panel.waitFor({ state: 'hidden' });
      assert(await menu.evaluate((el) => el === document.activeElement), 'closing the panel restores Menu focus');
      const filters = page.getByRole('group', { name: 'Filter games' });
      assert(await filters.getByRole('radio', { name: 'Reading' }).isChecked());
      assert(await page.getByRole('group', { name: 'Choose a game' }).locator('input:checked').count());
      await filters.getByRole('radio', { name: 'Numbers' }).locator('..').click();
      await page.reload();
      assert(await filters.getByRole('radio', { name: 'Reading' }).isChecked(), 'a temporary filter does not overwrite the opening category');
      await page.waitForFunction(() => document.querySelector('.sound-toggle')?.getAttribute('aria-checked') === 'true');
      await page.goto(new URL('?game=quicksum', home).href);
      assert(await quickSound.isChecked());
      await quickSound.click();
      await page.goto(url);
      assert.equal(await sound.isChecked(), false);
      if (width === 320) {
        await page.goto(new URL('?view=stats&audience=grownups', home).href);
        await page.getByRole('link', { name: 'Parent settings', exact: true }).click();
        assert.equal(page.url(), url);
        assert.equal(await settings.getByRole('combobox', { name: 'Preferred lobby category' }).inputValue(), 'Reading');
      }
    } finally {
      await page.close();
    }
  }
};
