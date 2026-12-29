const assert = require('node:assert/strict');
const path = require('node:path');
const { customize } = require('./customize.cjs');

module.exports = async function checkFractionSprint(browser, home, screenshots) {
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
      const game = page.getByRole('region', { name: 'What is the result?' });
      const expression = game.getByRole('img');
      const choices = game.getByRole('group', { name: 'Fraction choices' });
      const answers = choices.getByRole('button');
      const answer = (name) => answers.and(page.getByRole('button', { name, exact: true }));
      const button = (name) => page.getByRole('button', { name, exact: true });
      const difficulty = () => page.getByRole('group', { name: 'Difficulty' });
      const addition = '1 and 1 over 2 plus 1 and 1 over 3';
      const subtraction = '1 and 1 over 2 minus 1 and 1 over 3';
      const sum = '2 and 5 over 6';

      await page.addInitScript(() => { Math.random = () => .1; });
      await page.goto(home);
      await activate(page.getByRole('radio', { name: 'Fraction Sprint', exact: true }).locator('..'));
      const hero = page.locator('.game-hero');
      if (touch) {
        await hero.locator('.game-hero-preview .game-art').waitFor();
        assert.equal(await hero.locator('.living-artwork').count(), 0, 'reduced motion keeps the hero still');
      } else {
        await hero.locator('.living-artwork .fraction-expression').waitFor();
      }
      for (const level of ['Easy', 'Medium', 'Hard']) {
        assert.equal(await difficulty().getByRole('radio', { name: new RegExp(`^${level}`) }).count(), 1);
      }
      await activate(difficulty().getByRole('radio', { name: /^Hard/ }).locator('..'));
      await fits();
      const shelfWidths = await page.locator('.game-shelf label').evaluateAll((labels) => labels.map((label) => label.getBoundingClientRect().width));
      assert.equal(shelfWidths.length, 9);
      assert(shelfWidths.every((target) => target >= 44), `shelf targets at ${width}px`);
      assert(await page.locator('label[data-game=fraction] .shelf-art').evaluate((element) => {
        const tile = element.getBoundingClientRect();
        const art = element.querySelector('.game-art').getBoundingClientRect();
        return art.left >= tile.left && art.right <= tile.right && art.top >= tile.top && art.bottom <= tile.bottom;
      }), `fraction art fits its shelf tile at ${width}px`);
      await page.screenshot({ path: path.join(screenshots, `fraction-lobby-${width}.png`), fullPage: true });

      await customize(page, async (dialog) => {
        assert.equal(await dialog.getByRole('combobox', { name: 'Difficulty' }).inputValue(), 'hard');
        await activate(dialog.getByRole('radio', { name: 'Practice' }).locator('..'));
      });
      await activate(button("Let's play"));
      await expression.waitFor();
      assert.equal(await expression.getAttribute('aria-label'), addition);
      assert.equal(await answers.count(), 4);
      for (const choice of await answers.all()) {
        const rect = await choice.boundingBox();
        assert(rect.width >= 44 && rect.height >= 44, `answer targets at ${width}px`);
        assert(await choice.evaluate((element) => {
          const button = element.getBoundingClientRect();
          const text = element.firstElementChild.getBoundingClientRect();
          return parseFloat(getComputedStyle(element).fontSize) >= 18 && text.left >= button.left
            && text.right <= button.right && text.top >= button.top && text.bottom <= button.bottom;
        }), `fraction notation fits the answer at ${width}px`);
      }
      await fits();
      await page.screenshot({ path: path.join(screenshots, `fraction-practice-${width}.png`), fullPage: true });
      await activate(button('How to play'));
      const rules = page.getByRole('dialog', { name: 'How to play Fraction Sprint' });
      await rules.getByRole('img', { name: /gameplay example/ }).waitFor();
      const demo = rules.getByRole('button', { name: 'Play gameplay demo' });
      assert.equal(await demo.isVisible(), !touch);
      if (width === 1440) {
        await demo.click();
        await rules.locator('.living-artwork [data-correct=true]').waitFor();
      }
      await activate(rules.getByRole('button', { name: 'Close', exact: true }));
      const names = await answers.evaluateAll((buttons) => buttons.map((element) => element.getAttribute('aria-label')));
      await activate(answer(names.find((name) => name !== sum)));
      await game.getByText('Try again!').waitFor();
      assert.equal(await expression.getAttribute('aria-label'), addition);
      if (touch) await answer(sum).tap();
      else {
        const steps = names.indexOf(sum) - names.findIndex((name) => name !== sum);
        for (let i = 0; i < Math.abs(steps); i++) await page.keyboard.press(steps < 0 ? 'Shift+Tab' : 'Tab');
        assert(await answer(sum).evaluate((element) => element.matches(':focus-visible')));
        await page.keyboard.press('Enter');
      }
      await game.getByText('Correct!', { exact: true }).waitFor();
      if (touch) assert(await game.locator('.correct-celebration').isHidden());
      await game.getByRole('img', { name: subtraction, exact: true }).waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem('trainyobrain.fraction-sprint-arcade.v1')), null);
      if (width !== 320) continue;

      await activate(button('Quit'));
      await activate(button('Quit game'));
      await customize(page, async (dialog) => {
        await activate(dialog.getByRole('radio', { name: 'Arcade' }).locator('..'));
        await dialog.getByRole('combobox', { name: 'Rounds' }).selectOption('2');
      });
      await activate(button("Let's play"));
      await answer(sum).tap();
      await game.getByRole('img', { name: subtraction, exact: true }).waitFor();
      await answer('1 over 6').tap();
      await page.getByText('Fraction Sprint: 2 rounds completed').waitFor();
      await page.getByRole('heading', { name: 'Arcade complete!', exact: true }).waitFor();
      await page.getByText('Average time per question:', { exact: false }).waitFor();
      await activate(button('Play again'));
      await game.getByRole('img', { name: addition, exact: true }).waitFor();
      await page.goto(new URL('?view=stats', home).href);
      const stats = page.getByRole('combobox', { name: 'Settings' });
      assert.equal(await page.getByRole('combobox', { name: 'Game' }).inputValue(), 'fraction');
      assert.equal(await stats.inputValue(), 'fraction:hard');
      assert.equal(await stats.locator('option').count(), 1);
      const history = await page.evaluate(() => JSON.parse(localStorage.getItem('trainyobrain.fraction-sprint-arcade.v1')));
      assert.equal(history.recent.length, 1);
      assert.equal(history.recent[0].category, 'fraction:hard');
      assert.equal(history.recent[0].times.length, 2);
      assert.equal(history.categories['fraction:hard'].count, 1);
      assert(history.categories['fraction:hard'].bestAverage > 0);

      await page.goto(new URL('?game=fraction-sprint', home).href);
      assert.equal(await game.getByRole('combobox', { name: 'Difficulty' }).inputValue(), 'hard');
      await activate(button('Start'));
      await game.getByRole('img', { name: addition, exact: true }).waitFor();
    } finally {
      await page.close();
    }
  }
};
