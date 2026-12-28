const assert = require('node:assert/strict');
const path = require('node:path');
const { customize } = require('./customize.cjs');

module.exports = async function checkMissingNumber(browser, base, screenshots) {
  const home = new URL('/trainyobrain/', base).href;
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 740, 1]]) {
    const touch = width < 500;
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor, hasTouch: touch, isMobile: touch,
      reducedMotion: touch ? 'reduce' : 'no-preference',
    });
    page.setDefaultTimeout(10000);
    try {
      const activate = (locator) => touch ? locator.tap() : locator.click();
      const fits = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px page overflowed`);
      const game = page.getByRole('region', { name: 'What number is missing?' });
      const sequence = game.getByRole('img');
      const buttons = game.getByRole('group', { name: 'Number choices' }).getByRole('button');
      const status = game.getByRole('status');
      const blank = () => sequence.getAttribute('aria-label');
      const right = (label) => String(Number(label.split(',')[0]) + 1);
      const button = (name) => game.getByRole('button', { name, exact: true });
      const choiceValues = async (label) => {
        assert.equal(await buttons.count(), 3);
        const values = await buttons.allTextContents();
        assert.equal(new Set(values).size, 3);
        assert(values.includes(right(label)));
        return values;
      };

      await page.addInitScript(() => { Math.random = () => 0.99; });
      await page.goto(new URL('?game=missing-number', home).href);
      await activate(button('Start'));
      assert.equal(await blank(), '8, blank, 10');
      const blankStyle = await game.locator('[data-blank=true]').evaluate((tile) => {
        const style = getComputedStyle(tile);
        const mark = getComputedStyle(tile, '::after');
        return {
          border: style.borderTopStyle, text: tile.textContent, mark: mark.borderBottomWidth,
          bottom: parseFloat(mark.bottom) / tile.clientHeight,
        };
      });
      assert.equal(blankStyle.border, 'dashed');
      assert.equal(blankStyle.text, '');
      assert(parseFloat(blankStyle.mark) > 0);
      assert(Math.abs(blankStyle.bottom - 0.18) < 0.01);
      const tiles = await sequence.locator('span').evaluateAll((elements) => elements.map((tile) => {
        const { x, y, width, height } = tile.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(tile);
        const text = range.getBoundingClientRect();
        return { x, y, width, height, textFits: !tile.textContent
          || (text.left > x && text.right < x + width && text.top >= y && text.bottom <= y + height) };
      }));
      assert.equal(tiles.length, 3);
      assert(tiles.every((tile) => tile.y === tiles[0].y && Math.abs(tile.width - tiles[0].width) < 1
        && Math.abs(tile.height - tiles[0].height) < 1 && tile.textFits));
      await choiceValues(await blank());
      for (const choice of await buttons.all()) {
        const rect = await choice.boundingBox();
        assert(rect.width >= 44 && rect.height >= 44);
        const gap = Math.round(rect.y - (tiles[0].y + tiles[0].height));
        assert(gap >= 34 && gap <= 42, `Expected a 34-42px gap above choices, got ${gap}px`);
      }
      await fits();
      await page.screenshot({ path: path.join(screenshots, `missing-number-${width}.png`) });

      await page.goto(home);
      await activate(page.locator('.game-shelf label[data-game=missing]'));
      const artBackground = await page.locator('.game-shelf label[data-game=missing] .game-art span').first()
        .evaluate((tile) => getComputedStyle(tile).backgroundColor);
      assert.notEqual(artBackground, 'rgba(0, 0, 0, 0)');
      await fits();
      if (width === 1440) await page.screenshot({ path: path.join(screenshots, 'missing-number-picker.png') });
      await customize(page, (dialog) => activate(dialog.getByRole('radio', { name: 'Practice' }).locator('..')));
      await activate(page.getByRole('button', { name: "Let's play" }));
      await sequence.waitFor();
      const first = await blank();
      const values = await choiceValues(first);
      const wrong = values.find((value) => value !== right(first));
      await activate(button(wrong));
      await status.getByText('Try again!').waitFor();
      assert.equal(await button(wrong).getAttribute('data-retry'), 'true');
      assert.equal(await blank(), first);
      if (width === 320) await page.screenshot({ path: path.join(screenshots, 'missing-number-retry.png') });
      await page.clock.install();
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
      if (touch) await activate(button(right(first)));
      else {
        const steps = values.indexOf(right(first)) - values.indexOf(wrong);
        for (let i = 0; i < Math.abs(steps); i++) await page.keyboard.press(steps < 0 ? 'Shift+Tab' : 'Tab');
        assert(await button(right(first)).evaluate((element) => element.matches(':focus-visible')));
        await page.keyboard.press('Enter');
      }
      await status.getByText(/^Nice!/).waitFor();
      assert.equal(await blank(), first.replace('blank', right(first)));
      assert.equal(await sequence.locator('[data-blank=false]').textContent(), right(first));
      if (width === 320) await page.screenshot({ path: path.join(screenshots, 'missing-number-correct.png') });
      assert.equal(await game.locator('.correct-celebration').evaluate((element) => getComputedStyle(element).display === 'none'), touch);
      if (!touch) {
        const badge = game.locator('.correct-badge');
        const stamp = await badge.evaluate((element) => {
          const animation = element.getAnimations()[0];
          animation.pause();
          animation.currentTime = 500;
          const { top, bottom } = element.getBoundingClientRect();
          return { top, bottom, opacity: getComputedStyle(element).opacity };
        });
        const filled = await sequence.locator('[data-blank=false]').boundingBox();
        const choiceRow = await buttons.first().boundingBox();
        assert.equal(stamp.opacity, '1');
        assert(stamp.top >= filled.y + filled.height && stamp.bottom <= choiceRow.y, 'celebration leaves the filled tile unobscured');
        if (width === 1440) await page.screenshot({ path: path.join(screenshots, 'missing-number-celebration.png') });
      }
      await page.clock.runFor(900);
      const next = await blank();
      assert.match(next, /blank/);
      assert.notEqual(next, first);
      await page.clock.resume();
      await fits();

      await activate(page.getByRole('button', { name: 'Quit', exact: true }));
      await activate(page.getByRole('button', { name: 'Quit game', exact: true }));
      if (width !== 320) continue;
      await customize(page, async (dialog) => {
        await activate(dialog.getByRole('radio', { name: 'Arcade' }).locator('..'));
        const rounds = dialog.getByRole('combobox', { name: 'Rounds' });
        assert.equal(await rounds.locator('option').last().getAttribute('value'), '99');
        await rounds.selectOption('2');
      });
      await activate(page.getByRole('button', { name: "Let's play" }));
      await sequence.waitFor();
      const arcadeFirst = await blank();
      const arcadeValues = await choiceValues(arcadeFirst);
      await activate(button(arcadeValues.find((value) => value !== right(arcadeFirst))));
      await status.getByText('Try again!').waitFor();
      assert.equal(await blank(), arcadeFirst);
      await activate(button(right(arcadeFirst)));
      await page.waitForFunction((previous) => {
        const label = document.querySelector('#missing-sequence')?.getAttribute('aria-label');
        return label?.includes('blank') && label !== previous;
      }, arcadeFirst);
      await activate(button(right(await blank())));
      await page.getByText('Missing Number: 2 rounds completed').waitFor();
      await page.getByRole('link', { name: 'Stats', exact: true }).last().click();
      await page.getByText('Numbers 1 to 10', { exact: true }).first().waitFor({ state: 'attached' });
    } finally {
      await page.close();
    }
  }
};
