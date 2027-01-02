const assert = require('node:assert/strict');
const path = require('node:path');
const { openFilters, filterGames } = require('./filter-games.cjs');

async function checkParentSettings(page, home, screenshots, width, hasTouch) {
  const parentUrl = new URL('?view=stats&audience=grownups', home).href;
  const opener = page.getByRole('button', { name: 'Parent settings', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Parent settings', exact: true });
  const close = dialog.getByRole('button', { name: 'Close', exact: true });
  const sound = dialog.getByRole('checkbox', { name: 'Game sounds' });
  const mostPlayed = dialog.getByRole('checkbox', { name: 'Most played' });
  const previews = dialog.getByRole('checkbox', { name: 'Animated game previews' });
  const category = dialog.getByRole('combobox', { name: 'Preferred lobby category' });
  const press = (control) => hasTouch ? control.tap() : control.click();
  const focused = (control) => control.evaluate((element) => element === document.activeElement);

  await page.goto(parentUrl);
  await opener.waitFor();
  assert((await opener.boundingBox()).height >= 44);
  await page.screenshot({ path: path.join(screenshots, `stats-parent-after-${width}.png`) });
  if (hasTouch) await opener.tap();
  else await opener.press('Enter');
  await dialog.waitFor();
  assert(await focused(close));
  assert((await close.boundingBox()).height >= 44);
  assert(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth));
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.screenshot({ path: path.join(screenshots, `stats-parent-settings-${width}.png`) });
  for (const preference of [sound, mostPlayed, previews, category]) {
    await page.keyboard.press('Tab');
    assert(await preference.evaluate((element) => element === document.activeElement && element.matches(':focus-visible')));
  }
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.textContent === 'Parent settings');
  assert.equal(page.url(), parentUrl);
  await press(page.getByRole('button', { name: 'Kid', exact: true }));
  assert.equal(await opener.count(), 0);
  await page.goBack();
  await opener.waitFor();

  if (width !== 1440) return;
  const rocket = { id: 'a'.repeat(32), name: 'Rocket', look: 0, existing: false };
  const tiger = { id: 'b'.repeat(32), name: 'Tiger', look: 1, existing: false };
  await page.evaluate(({ rocket, tiger }) => {
    localStorage.setItem('trainyobrain.players.v1', JSON.stringify({ players: [rocket, tiger], current: rocket.id }));
    sessionStorage.setItem('trainyobrain.tab-player.v1', rocket.id);
  }, { rocket, tiger });
  await page.goto(new URL(`?view=stats&audience=grownups&player=${tiger.id}&tab=History&game=quicksum&day=2026-01-01`, home).href);
  const statsUrl = page.url();
  await opener.click();
  await dialog.getByText('Player: Tiger', { exact: true }).waitFor();
  await sound.uncheck();
  await mostPlayed.uncheck();
  await previews.uncheck();
  await category.selectOption('Reading');
  await close.click();
  await dialog.waitFor({ state: 'hidden' });
  assert(await focused(opener));
  assert.equal(page.url(), statsUrl);
  await page.reload();
  await opener.click();
  assert.equal(await sound.isChecked(), false);
  assert.equal(await mostPlayed.isChecked(), false);
  assert.equal(await previews.isChecked(), false);
  assert.equal(await category.inputValue(), 'Reading');

  await page.goto(new URL('?view=settings', home).href);
  const settings = page.getByRole('region', { name: 'Settings', exact: true });
  await settings.getByText('Player: Rocket', { exact: true }).waitFor();
  assert(await settings.getByRole('checkbox', { name: 'Game sounds' }).isChecked());
  assert(await settings.getByRole('checkbox', { name: 'Most played' }).isChecked());
  assert(await settings.getByRole('checkbox', { name: 'Animated game previews' }).isChecked());
  assert.equal(await settings.getByRole('combobox', { name: 'Preferred lobby category' }).inputValue(), 'All');
}

async function checkUnavailableSettings(page, home, screenshots, width, hasTouch) {
  const id = 'a'.repeat(32);
  const failures = [];
  for (const [name, roster] of [
    ['unreadable', '{broken'],
    ['claimant', JSON.stringify({ players: [{ id: 'invalid', existing: true }], current: id })],
  ]) {
    const url = new URL('?view=settings', home).href;
    await page.goto(url);
    const original = await page.evaluate(({ id, roster }) => {
      localStorage.clear();
      localStorage.setItem('trainyobrain.players.v1', roster);
      sessionStorage.setItem('trainyobrain.tab-player.v1', id);
      for (const prefix of ['trainyobrain.', `trainyobrain.player.${id}.`]) {
        localStorage.setItem(`${prefix}preferred-game-filter.v1`, 'Numbers');
      }
      return { ...localStorage };
    }, { id, roster });
    await page.reload();
    const settings = page.getByRole('region', { name: 'Settings', exact: true });
    const sound = settings.getByRole('checkbox', { name: 'Game sounds' });
    if (hasTouch) await sound.tap();
    else await sound.press('Space');
    await page.evaluate(() => navigator.locks.request('trainyobrain.arcade-stats.v1', () => {}));
    await settings.getByRole('combobox', { name: 'Preferred lobby category' }).selectOption('Reading');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.screenshot({ path: path.join(screenshots, `unavailable-settings-${name}-${width}.png`) });
    if (!await settings.getByText('This browser cannot save your progress.', { exact: true }).isVisible()) {
      failures.push(`${name}: no Sound warning`);
    }
    if (!await settings.getByText('The preferred lobby category could not be loaded or saved.', { exact: true }).isVisible()) {
      failures.push(`${name}: no category warning`);
    }
    if (JSON.stringify(await page.evaluate(() => ({ ...localStorage }))) !== JSON.stringify(original)) {
      failures.push(`${name}: player storage changed`);
    }
  }
  return failures;
}

module.exports = async function checkSettings(browser, home, screenshots) {
  const failures = [];
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 720, 1]]) {
    const hasTouch = width < 721;
    const unavailablePage = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, hasTouch });
    try {
      failures.push(...(await checkUnavailableSettings(unavailablePage, home, screenshots, width, hasTouch))
        .map((failure) => `${width}px: ${failure}`));
    } finally {
      await unavailablePage.close();
    }
    const parentPage = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, hasTouch });
    try {
      await checkParentSettings(parentPage, home, screenshots, width, hasTouch);
    } finally {
      await parentPage.close();
    }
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
      const filters = await openFilters(page);
      assert(await filters.getByRole('radio', { name: 'Reading' }).isChecked());
      assert(await page.getByRole('group', { name: 'Choose a game' }).locator('input:checked').count());
      await filterGames(page, 'Numbers');
      await page.reload();
      await openFilters(page);
      assert(await filters.getByRole('radio', { name: 'Reading' }).isChecked(), 'a temporary filter does not overwrite the opening category');
      await page.waitForFunction(() => document.querySelector('.sound-toggle')?.getAttribute('aria-checked') === 'true');
      await page.goto(new URL('?game=quicksum', home).href);
      assert(await quickSound.isChecked());
      await quickSound.click();
      await page.waitForFunction(() => (
        JSON.parse(localStorage.getItem('trainyobrain.make-10.v1'))?.preferences.sound === false
      ));
      await page.goto(url);
      assert.equal(await sound.isChecked(), false);
    } finally {
      await page.close();
    }
  }
  assert.deepEqual(failures, []);
};
