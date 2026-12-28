const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function checkArrayMultiply(browser, base, screenshots) {
  const home = new URL('/trainyobrain/', base).href;
  const cases = [
    { width: 1440, height: 900, scale: 1, rows: 2, columns: 3, maximum: 5, order: [2, 3] },
    { width: 1227, height: 870, scale: 1.5, rows: 2, columns: 3, maximum: 5, order: [3, 2] },
    { width: 390, height: 844, scale: 1, rows: 3, columns: 2, maximum: 9, order: [2, 3] },
    { width: 320, height: 740, scale: 1, rows: 12, columns: 12, maximum: 12, order: [12, 12] },
  ];
  for (const { width, height, scale, rows, columns, maximum, order } of cases) {
    const touch = width < 500;
    const arcade = width === 320;
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch,
      reducedMotion: touch ? 'reduce' : 'no-preference',
    });
    page.setDefaultTimeout(10000);
    try {
      const activate = (locator) => touch ? locator.tap() : locator.click();
      await page.addInitScript((sample) => { Math.random = () => sample; },
        ((rows - 1) * maximum + columns - 0.5) / (maximum * maximum));
      const game = page.getByRole('region', { name: 'What multiplication matches?' });
      const board = game.getByRole('list', { name: 'Rows', exact: true });
      const equation = game.getByRole('group', { name: 'Equation' });
      const status = game.locator('.array-feedback');
      const option = (stage, value) => game.getByRole('group', { name: stage, exact: true })
        .getByRole('button', { name: String(value), exact: true });
      const wrong = async (stage, excluded) => {
        const choices = await game.getByRole('group', { name: stage, exact: true }).getByRole('button').allTextContents();
        assert.equal(choices.length, 3);
        assert.equal(new Set(choices).size, 3);
        return option(stage, choices.find((choice) => !excluded.includes(Number(choice))));
      };
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      const round = async () => {
        await board.waitFor();
        return board.getByRole('list', { name: 'Dots', exact: true }).evaluateAll((lists) => lists.map((list) => list.children.length));
      };

      if (width === 1440) {
        await page.goto(new URL('?game=array-multiply', home).href);
      } else {
        await page.goto(home);
        await activate(page.getByRole('button', { name: 'See all' }));
        for (const label of await page.locator('.game-shelf label').all()) {
          const rect = await label.boundingBox();
          assert(rect.width >= 44 && rect.height >= 44 && rect.x + rect.width <= width);
        }
        await activate(page.locator('.game-shelf label[data-game=multiply]'));
        if (width === 390) {
          assert(await fits());
          await page.screenshot({ path: path.join(screenshots, 'array-multiply-lobby-390.png'), fullPage: true });
        }
        if (arcade) await page.getByRole('combobox', { name: 'Rounds' }).selectOption('2');
        else await activate(page.getByText('Practice', { exact: true }).and(page.locator('.mode-picker span')));
        await activate(page.locator('.lobby-settings summary'));
      }
      const setting = page.getByRole('combobox', { name: 'Max number' });
      assert.deepEqual(await setting.locator('option').allTextContents(), ['5', '9', '12']);
      assert.equal(await setting.inputValue(), '5');
      await setting.selectOption(String(maximum));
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
      assert(await game.getByRole('switch', { name: 'Sound' }).isVisible());
      assert.match(await equation.innerText(), /\?\s*×\s*\?\s*=\s*\?/);
      assert(await fits());
      for (const button of await game.getByRole('group', { name: 'First factor' }).getByRole('button').all()) {
        const rect = await button.boundingBox();
        assert(rect.width >= 44 && rect.height >= 44);
      }
      const box = await board.boundingBox();
      assert(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height);
      assert(await option('First factor', rows).isVisible() && await option('First factor', columns).isVisible());
      if (arcade) await page.screenshot({ path: path.join(screenshots, 'array-multiply-max-320.png'), fullPage: true });
      if (!touch) {
        const firstButton = game.getByRole('group', { name: 'First factor' }).getByRole('button').first();
        assert(await firstButton.evaluate((button) => button === document.activeElement));
        if (await firstButton.textContent() === String(order[0])) await page.keyboard.press('Shift+Tab');
        for (let i = 0; i < 3 && !(await option('First factor', order[0]).evaluate((button) => button === document.activeElement)); i++) {
          await page.keyboard.press('Tab');
        }
        assert(await option('First factor', order[0]).evaluate((button) => button.matches(':focus-visible') && button === document.activeElement));
        await page.keyboard.press('Enter');
      } else {
        await activate(await wrong('First factor', [rows, columns]));
        await status.getByText('Try again!').waitFor();
        await activate(option('First factor', order[0]));
      }
      await activate(await wrong('Second factor', [order[1]]));
      await status.getByText('Try again!').waitFor();
      assert.match(await equation.innerText(), new RegExp(`^${order[0]}\\s*×\\s*\\?\\s*=\\s*\\?$`));
      await activate(option('Second factor', order[1]));
      await activate(await wrong('Total', [rows * columns]));
      await status.getByText('Try again!').waitFor();
      assert.match(await equation.innerText(), new RegExp(`^${order[0]}\\s*×\\s*${order[1]}\\s*=\\s*\\?$`));
      await activate(option('Total', rows * columns));
      await status.getByText(`Nice! ${order[0]} × ${order[1]} = ${rows * columns}`, { exact: true }).waitFor();
      if (width === 390) {
        await page.waitForFunction(() => {
          const entries = JSON.parse(localStorage.getItem('trainyobrain.array-multiply-play-history.v1') ?? '[]');
          return entries.length === 1 && entries[0].game === 'multiply';
        });
      }
      assert.equal(await game.locator('.correct-celebration').evaluate((element) => getComputedStyle(element).display === 'none'), touch);
      await game.getByRole('group', { name: 'First factor' }).waitFor();
      assert.notDeepEqual(await round(), Array(rows).fill(columns));
      if (arcade) {
        const next = await round();
        await activate(option('First factor', next.length));
        await activate(option('Second factor', next[0]));
        await activate(option('Total', next.length * next[0]));
        await page.getByText('Array Multiply: 2 rounds completed').waitFor();
        await page.getByRole('link', { name: 'Stats', exact: true }).last().click();
        await page.getByText('Max number: 12', { exact: true }).first().waitFor({ state: 'attached' });
        await page.goto(new URL('?game=array-multiply', home).href);
        assert.equal(await setting.inputValue(), '12', 'the Arcade maximum is saved for direct Practice');
      } else {
        await activate(page.getByRole('button', { name: 'Quit', exact: true }));
        await activate(page.getByRole('button', { name: 'Quit game', exact: true }));
      }
    } finally {
      await page.close();
    }
  }
};
