const assert = require('node:assert/strict');
const path = require('node:path');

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

      await page.goto(new URL('?game=missing-number', home).href);
      await activate(button('Start'));
      assert.match(await blank(), /^\d+, blank, \d+$/);
      const blankStyle = await game.locator('[data-blank=true]').evaluate((tile) => {
        const style = getComputedStyle(tile);
        return { border: style.borderTopStyle, color: style.borderTopColor };
      });
      assert.equal(blankStyle.border, 'dashed');
      assert.notEqual(blankStyle.color, 'rgba(0, 0, 0, 0)');
      for (const choice of await buttons.all()) {
        const rect = await choice.boundingBox();
        assert(rect.width >= 44 && rect.height >= 44);
      }
      await fits();
      if (width === 320) await page.screenshot({ path: path.join(screenshots, 'missing-number-phone.png') });

      await page.goto(home);
      await activate(page.getByRole('button', { name: 'See all', exact: true }));
      await activate(page.locator('.game-shelf label[data-game=missing]'));
      const artBackground = await page.locator('.game-hero[data-game=missing] .game-art span').first()
        .evaluate((tile) => getComputedStyle(tile).backgroundColor);
      assert.notEqual(artBackground, 'rgba(0, 0, 0, 0)');
      await fits();
      if (width === 1440) await page.screenshot({ path: path.join(screenshots, 'missing-number-picker.png') });
      await activate(page.getByRole('button', { name: "Let's play" }));
      await sequence.waitFor();
      const first = await blank();
      assert.equal(await buttons.count(), 2);
      const values = await buttons.allTextContents();
      await activate(button(values.find((value) => value !== right(first))));
      await status.getByText('Try again!').waitFor();
      assert.equal(await blank(), first);
      await page.clock.install();
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
      if (touch) await activate(button(right(first)));
      else {
        await page.keyboard.press(values[0] === right(first) ? 'Shift+Tab' : 'Tab');
        assert(await button(right(first)).evaluate((element) => element.matches(':focus-visible')));
        await page.keyboard.press('Enter');
      }
      await status.getByText(/^Nice!/).waitFor();
      assert.equal(await blank(), first.replace('blank', right(first)));
      assert.equal(await game.locator('.correct-celebration').evaluate((element) => getComputedStyle(element).display === 'none'), touch);
      await page.clock.runFor(900);
      const next = await blank();
      assert.match(next, /blank/);
      assert.notEqual(next, first);
      await page.clock.resume();
      await fits();

      await activate(page.getByRole('button', { name: 'Quit', exact: true }));
      await activate(page.getByRole('button', { name: 'Quit game', exact: true }));
      if (width !== 320) continue;
      await activate(page.getByText('Arcade', { exact: true }).and(page.locator('.mode-picker span')));
      const rounds = page.locator('.lobby-rounds select');
      assert.equal(await rounds.locator('option').last().getAttribute('value'), '99');
      await rounds.selectOption('2');
      await activate(page.getByRole('button', { name: "Let's play" }));
      await sequence.waitFor();
      const arcadeFirst = await blank();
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
