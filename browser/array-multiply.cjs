const assert = require('node:assert/strict');
const { openCustomize, closeCustomize } = require('./customize.cjs');
const path = require('node:path');

async function checkReusableFactor(browser, home, screenshots) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.addInitScript(() => { Math.random = () => 0.99; });
    await page.goto(new URL('?game=array-multiply', home).href);
    await page.getByRole('button', { name: 'Start', exact: true }).press('Enter');
    const bank = page.locator('.array-choices');
    const buttons = bank.getByRole('button');
    const five = bank.getByRole('button', { name: '5', exact: true });
    const total = bank.getByRole('button', { name: '25', exact: true });
    const keyboardFocus = (button) => button.evaluate((el) => el.matches(':focus-visible'));
    assert(await keyboardFocus(buttons.first()), 'starting the game focuses the first choice');
    for (const button of await buttons.all()) {
      if (await keyboardFocus(five)) break;
      assert(await keyboardFocus(button), 'Tab moves through the choice bank in order');
      await page.keyboard.press('Tab');
    }
    assert(await keyboardFocus(five), 'Tab reaches 5');
    await page.keyboard.press('Enter');
    await page.getByRole('group', { name: 'Second factor', exact: true }).waitFor();
    await page.screenshot({ path: path.join(screenshots, 'array-multiply-reusable-factor.png') });
    const retained = await keyboardFocus(five);
    await page.keyboard.press('Enter');
    assert.equal(await bank.getAttribute('aria-label'), 'Total', 'two separate Enter presses on 5 reach the total');
    assert(retained && await keyboardFocus(five), 'both factor steps keep visible focus on 5');
    assert.equal(await page.locator('.array-choices [data-retry]').count(), 0);
    for (let i = 0; i < await buttons.count() && !(await keyboardFocus(total)); i++) {
      await page.keyboard.press('Tab');
    }
    assert(await keyboardFocus(total), 'Tab can deliberately move focus to the total');
    await page.keyboard.press('Enter');
    await page.getByRole('group', { name: 'Round complete', exact: true }).waitFor();
    assert(await bank.evaluate((el) => el === document.activeElement), 'the completed round focuses the bank');
    await page.getByRole('group', { name: 'First factor', exact: true }).waitFor();
    assert(await keyboardFocus(buttons.first()), 'round advance focuses the first visible choice');
  } finally {
    await page.close();
  }
}

module.exports = async function checkArrayMultiply(browser, base, screenshots) {
  const home = new URL('/trainyobrain/', base).href;
  await checkReusableFactor(browser, home, screenshots);
  const cases = [
    { width: 1440, height: 900, scale: 1, rows: 2, columns: 3, maximum: 5, order: [2, 3], screenshot: 'array-multiply-small-1440.png' },
    { width: 1440, height: 900, scale: 1, rows: 12, columns: 12, maximum: 12, order: [12, 12], count: 6 },
    { width: 1227, height: 870, scale: 1.5, rows: 2, columns: 3, maximum: 5, order: [3, 2], count: 8 },
    { width: 390, height: 844, scale: 1, rows: 1, columns: 7, maximum: 9, order: [1, 7], count: 8 },
    { width: 320, height: 740, scale: 1, rows: 1, columns: 5, maximum: 5, order: [1, 5], count: 6 },
    { width: 320, height: 740, scale: 1, rows: 12, columns: 12, maximum: 12, order: [12, 12], count: 8,
      arcade: true, screenshot: 'array-multiply-max-320.png' },
    { width: 320, height: 740, scale: 1, rows: 12, columns: 12, maximum: 12, order: [12, 12], count: 5 },
  ];
  for (const { width, height, scale, rows, columns, maximum, order, count = 6, arcade = false, screenshot } of cases) {
    const touch = width < 500;
    const muted = width === 390;
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch,
      reducedMotion: touch ? 'reduce' : 'no-preference',
    });
    page.setDefaultTimeout(10000);
    try {
      const activate = (locator) => touch ? locator.tap() : locator.click();
      await page.addInitScript((sample) => { Math.random = () => sample; },
        ((rows - 1) * maximum + columns - 0.5) / (maximum * maximum));
      await page.addInitScript(() => {
        const start = OscillatorNode.prototype.start;
        window.arrayMultiplyNotes = [];
        OscillatorNode.prototype.start = function (...args) {
          start.apply(this, args);
          window.arrayMultiplyNotes.push(this.frequency.value);
        };
      });
      const expectNotes = async (...notes) => {
        assert.deepEqual(await page.evaluate(() => window.arrayMultiplyNotes.splice(0)), muted ? [] : notes);
      };
      const game = page.getByRole('region', { name: 'What multiplication matches?' });
      const board = game.getByRole('list', { name: 'Rows', exact: true });
      const equation = game.getByRole('group', { name: 'Equation' });
      const status = game.locator('.array-feedback');
      const buttons = game.locator('.array-choices button');
      const bank = () => buttons.evaluateAll((elements) => elements.map((button) => {
        // Ignore the transient pressed transform; the choices must not move in the layout.
        let x = 0, y = 0;
        for (let element = button; element; element = element.offsetParent) {
          x += element.offsetLeft;
          y += element.offsetTop;
        }
        return { value: button.textContent, x, y, width: button.offsetWidth, height: button.offsetHeight };
      }));
      const option = (stage, value) => game.getByRole('group', { name: stage, exact: true })
        .getByRole('button', { name: String(value), exact: true });
      const pointer = (button, type, pointerId) => button.dispatchEvent(type, {
        pointerId, pointerType: 'touch', bubbles: true, detail: 1,
      });
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      const round = async () => {
        await board.waitFor();
        return board.getByRole('list', { name: 'Dots', exact: true }).evaluateAll((lists) => lists.map((list) => list.children.length));
      };

      if (width === 1440) {
        await page.goto(new URL('?game=array-multiply', home).href);
      } else {
        await page.goto(home);
        for (const label of await page.locator('.game-shelf label').all()) {
          const rect = await label.boundingBox();
          assert(rect.width >= 44 && rect.height >= 44 && rect.x + rect.width <= width);
        }
        await activate(page.locator('.game-shelf label[data-game=multiply]'));
        if (width === 390) {
          assert(await fits());
          await page.screenshot({ path: path.join(screenshots, 'array-multiply-lobby-390.png'), fullPage: true });
        }
        const dialog = await openCustomize(page);
        if (arcade) await dialog.getByRole('combobox', { name: 'Rounds' }).selectOption('2');
        else await activate(dialog.getByRole('radio', { name: 'Practice', exact: true }).locator('..'));
      }
      const setting = page.getByRole('combobox', { name: 'Max number' });
      assert.deepEqual(await setting.locator('option').allTextContents(), ['5', '9', '12']);
      assert.equal(await setting.inputValue(), '5');
      await setting.selectOption(String(maximum));
      const countSetting = page.getByRole('combobox', { name: 'Answer choices' });
      assert.deepEqual(await countSetting.locator('option').allTextContents(), ['5', '6', '8']);
      assert.equal(await countSetting.inputValue(), '6');
      if (count !== 6) await countSetting.selectOption(String(count));
      if (width !== 1440) await closeCustomize(page);
      await activate(page.getByRole('button', { name: width === 1440 ? 'Start' : "Let's play", exact: true }));
      assert.deepEqual(await round(), Array(rows).fill(columns));
      assert.equal(await board.getAttribute('aria-label'), 'Rows');
      assert.equal(await board.getByText('Dot', { exact: true }).count(), rows * columns);
      if (width === 1440) {
        await page.emulateMedia({ forcedColors: 'active' });
        const visibleOutline = await board.locator('.array-dot').first().evaluate((dot) => {
          const style = getComputedStyle(dot);
          return style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) > 0
            && style.outlineColor !== style.backgroundColor;
        });
        assert(visibleOutline, 'dots have a contrasting outline in forced colors');
        await page.emulateMedia({ forcedColors: 'none' });
      }
      const sound = game.getByRole('switch', { name: 'Sound' });
      assert(await sound.isVisible());
      if (muted) await activate(sound);
      assert.equal(await sound.isChecked(), !muted);
      assert.match(await equation.innerText(), /\?\s*×\s*\?\s*=\s*\?/);
      assert(await fits());
      const originalBank = await bank();
      assert.equal(originalBank.length, count);
      assert(originalBank.every(({ value }, i) => i === 0 || Number(value) > Number(originalBank[i - 1].value)));
      assert(originalBank.every((rect) => rect.width >= 44 && rect.height >= 44 && rect.x >= 0 && rect.x + rect.width <= width));
      const unchanged = async (solved = false) => {
        assert.deepEqual(await bank(), originalBank);
        assert.equal(await game.locator('.array-choices [data-correct=true]').count(), solved ? 1 : 0);
      };
      const wrong = (stage, excluded) => option(stage, originalBank.find(({ value }) => !excluded.includes(Number(value))).value);
      await unchanged();
      const box = await board.boundingBox();
      assert(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height);
      const { diameter, rowGap, columnGap } = await board.locator('.array-row').first().evaluate((row) => ({
        diameter: row.firstElementChild.getBoundingClientRect().width,
        rowGap: parseFloat(getComputedStyle(row.closest('.array-rows')).rowGap),
        columnGap: parseFloat(getComputedStyle(row).columnGap),
      }));
      const minimumDiameter = width === 320 ? 18 : touch ? 22 : 24;
      assert(diameter >= minimumDiameter, `dots are large enough at ${width}px: ${diameter}px`);
      assert(rowGap >= 5 && columnGap >= 5, 'dots have clear space between rows and columns');
      const equationBox = await equation.boundingBox();
      const choicesBox = await buttons.first().boundingBox();
      assert(choicesBox.y - (equationBox.y + equationBox.height) >= 20, 'choices are separated from the equation');
      assert(await option('First factor', rows).isVisible() && await option('First factor', columns).isVisible());
      if (screenshot) await page.screenshot({ path: path.join(screenshots, screenshot), fullPage: true });
      if (!touch) {
        for (let i = 0; i < originalBank.length; i++) {
          assert(await buttons.nth(i).evaluate((button) => button === document.activeElement));
          if (i === originalBank.length - 1) break;
          await page.keyboard.press('Tab');
        }
        const target = originalBank.findIndex(({ value }) => Number(value) === order[0]);
        for (let i = originalBank.length - 1; i > target; i--) await page.keyboard.press('Shift+Tab');
        assert(await option('First factor', order[0]).evaluate((button) => button.matches(':focus-visible') && button === document.activeElement));
        const firstFactor = option('First factor', order[0]);
        await pointer(firstFactor, 'pointerdown', 10);
        await pointer(firstFactor, 'pointerdown', 11);
        await page.keyboard.press('Enter');
        const secondFactor = option('Second factor', order[1]);
        await pointer(secondFactor, 'pointerdown', 12);
        await pointer(secondFactor, 'pointerup', 10);
        await secondFactor.dispatchEvent('click', { detail: 1 });
        assert.match(await equation.innerText(), /\?\s*=\s*\?$/, 'another pointer must not authorize a stale click');
        await pointer(secondFactor, 'pointercancel', 12);
        await pointer(secondFactor, 'pointerup', 12);
        await secondFactor.dispatchEvent('click', { detail: 1 });
        assert.match(await equation.innerText(), /\?\s*=\s*\?$/, 'a canceled pointer must not fill the slot');
      } else {
        await activate(wrong('First factor', [rows, columns]));
        await status.getByText('Try again!').waitFor();
        await expectNotes(392, 330);
        await unchanged();
        const firstFactor = option('First factor', order[0]);
        if (arcade) {
          await pointer(firstFactor, 'pointerdown', 10);
          await firstFactor.dispatchEvent('click', { detail: 0 });
          const secondFactor = option('Second factor', order[1]);
          await pointer(secondFactor, 'pointerdown', 12);
          await pointer(secondFactor, 'pointerup', 10);
          await secondFactor.dispatchEvent('click', { detail: 1 });
          assert.match(await equation.innerText(), /\?\s*=\s*\?$/, 'a fresh press on the same number must not authorize a stale click');
        } else {
          await activate(firstFactor);
        }
      }
      await status.getByText(`${order[0]} accepted. Choose the second factor.`, { exact: true }).waitFor({ state: 'attached' });
      await expectNotes(523);
      await unchanged();
      await activate(wrong('Second factor', [order[1]]));
      await status.getByText('Try again!').waitFor();
      assert.equal(await wrong('Second factor', [order[1]]).getAttribute('data-retry'), 'true');
      await expectNotes(392, 330);
      await unchanged();
      assert.match(await equation.innerText(), new RegExp(`^${order[0]}\\s*×\\s*\\?\\s*=\\s*\\?$`));
      await activate(option('Second factor', order[1]));
      await status.getByText(`${order[1]} accepted. Choose the total.`, { exact: true }).waitFor({ state: 'attached' });
      assert.equal(await game.locator('[data-retry]').count(), 0, 'a valid factor clears the retry cue');
      await expectNotes(659);
      await unchanged();
      await activate(wrong('Total', [rows * columns]));
      await status.getByText('Try again!').waitFor();
      await expectNotes(392, 330);
      await unchanged();
      assert.match(await equation.innerText(), new RegExp(`^${order[0]}\\s*×\\s*${order[1]}\\s*=\\s*\\?$`));
      await activate(option('Total', rows * columns));
      await status.getByText(`Nice! ${order[0]} × ${order[1]} = ${rows * columns}`, { exact: true }).waitFor();
      await expectNotes(523, 659, 784);
      await unchanged(true);
      if (width === 390) {
        await page.waitForFunction(() => {
          const entries = JSON.parse(localStorage.getItem('trainyobrain.array-multiply-play-history.v1') ?? '[]');
          return entries.length === 1 && entries[0].game === 'multiply';
        });
      }
      assert.equal(await game.locator('.correct-celebration').evaluate((element) => getComputedStyle(element).display === 'none'), touch);
      await game.getByRole('group', { name: 'First factor' }).waitFor();
      assert.notDeepEqual(await round(), Array(rows).fill(columns));
      assert.equal(await buttons.count(), count);
      if (width === 1440) {
        const nextFactor = option('First factor', (await round()).length);
        await pointer(nextFactor, 'pointerup', 11);
        await nextFactor.dispatchEvent('click', { detail: 1 });
        assert.match(await equation.innerText(), /^\?\s*×/, 'a pointer press from the same slot in the previous puzzle cannot fill a slot');
      }
      if (arcade) {
        const next = await round();
        await activate(option('First factor', next.length));
        await activate(option('Second factor', next[0]));
        await activate(option('Total', next.length * next[0]));
        await page.getByText('Array Multiply: 2 rounds completed').waitFor();
        await page.getByRole('link', { name: 'Show stats', exact: true }).click();
        await page.getByText(`Max number: 12 / ${count} choices`, { exact: true }).first().waitFor({ state: 'attached' });
        await page.goto(new URL('?game=array-multiply', home).href);
        assert.equal(await setting.inputValue(), '12', 'the Arcade maximum is saved for direct Practice');
        assert.equal(await countSetting.inputValue(), String(count), 'the Arcade choice count is saved for direct Practice');
        const settingsKey = 'trainyobrain.game-settings.v1';
        const malformed = '{"games":';
        const loadWarning = 'Saved progress could not be loaded.';
        await page.evaluate(([key, raw]) => localStorage.setItem(key, raw), [settingsKey, malformed]);
        await page.reload();
        await game.getByText(loadWarning, { exact: true }).waitFor();
        await countSetting.selectOption('8');
        await activate(game.getByRole('button', { name: 'Start', exact: true }));
        await game.getByText(`${loadWarning} This browser cannot save your progress.`, { exact: true }).waitFor();
        assert.equal(await buttons.count(), 8, 'direct Practice uses the edited settings even when saving fails');
        assert.equal(await page.evaluate((key) => localStorage.getItem(key), settingsKey), malformed);
      } else {
        if (width === 1440) {
          const raw = await page.evaluate(() => localStorage.getItem('trainyobrain.game-settings.v1'));
          if (maximum === 5) assert.equal(raw, null, 'starting with unchanged settings does not save a preference');
          else assert.deepEqual(JSON.parse(raw).games, { multiply: maximum, multiplyChoices: count, multiplyChoiceCount: count }, 'direct Practice saves changed settings');
        }
        await activate(page.getByRole('button', { name: 'Quit', exact: true }));
        await activate(page.getByRole('button', { name: 'Quit game', exact: true }));
      }
    } finally {
      await page.close();
    }
  }
};
