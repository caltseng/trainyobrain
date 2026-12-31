const assert = require('node:assert/strict');
const path = require('node:path');
const { customize } = require('./customize.cjs');

const settingsKey = 'trainyobrain.game-settings.v1';
const loadWarning = 'Saved progress could not be loaded.';
const saveWarning = 'This browser cannot save your progress.';
const hardAddition = '1 and 1 over 2 plus 1 and 1 over 3';

async function checkRejectedPracticeSave(page, home, screenshots, width) {
  await page.addInitScript((key) => {
    Math.random = () => .1;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException('Synthetic rejection', 'QuotaExceededError');
      return setItem.call(this, name, value);
    };
  }, settingsKey);
  await page.goto(new URL('?game=fraction-sprint', home).href);
  const game = page.locator('[data-game=fraction].play-area');
  const difficulty = game.getByRole('combobox', { name: 'Difficulty' });
  const start = game.getByRole('button', { name: 'Start', exact: true });
  const warning = game.getByRole('status').filter({ hasText: saveWarning });
  await difficulty.selectOption('hard');
  await warning.waitFor();
  assert.equal(await difficulty.inputValue(), 'hard');
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), settingsKey), null);
  if (width === 320) await page.screenshot({ path: path.join(screenshots, 'practice-after.png'), fullPage: true });
  if (width < 500) {
    for (const control of [difficulty, start]) {
      const { width, height } = await control.boundingBox();
      assert(width >= 44 && height >= 44);
    }
    await start.tap();
  } else {
    await difficulty.focus();
    await page.keyboard.press('Tab');
    assert(await start.evaluate((button) => button.matches(':focus-visible')));
    await page.keyboard.press('Enter');
  }
  await game.getByRole('img', { name: hardAddition, exact: true }).waitFor();
  await warning.waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
}

async function checkLivingArtwork(page, home, screenshots, width) {
  await page.goto(home);
  const game = page.getByRole('radio', { name: 'Fraction Sprint', exact: true }).locator('..');
  if (width < 500) await game.tap();
  else await game.click();
  const preview = page.locator('.game-hero-preview');
  const selected = preview.locator('.fraction-choices button[data-correct=true]');
  await selected.waitFor();
  await preview.screenshot({ path: path.join(screenshots, `fraction-preview-${width}.png`) });
  const problems = await preview.evaluate((element) => {
    const artwork = element.querySelector('.living-artwork');
    const buttons = [...artwork.querySelectorAll('.fraction-choices button')];
    const bounds = element.getBoundingClientRect();
    const inside = (a, b, inset = 0) => a.left >= b.left + inset && a.right <= b.right - inset
      && a.top >= b.top + inset && a.bottom <= b.bottom - inset;
    const failures = [];
    if (!inside(artwork.getBoundingClientRect(), bounds)
      || document.documentElement.scrollWidth > innerWidth) failures.push('preview overflow');
    const expression = artwork.querySelector('.fraction-expression').getBoundingClientRect();
    const feedback = artwork.querySelector('.frame-feedback').getBoundingClientRect();
    for (const [index, button] of buttons.entries()) {
      const chip = button.getBoundingClientRect();
      const notation = button.querySelector('.fraction-notation');
      const stack = notation.querySelector('.fraction-stack');
      const parts = [...(stack ?? notation).children];
      const inset = button.dataset.correct === 'true' ? 3 : 1;
      const digits = parts.map((part) => {
        const range = document.createRange();
        range.selectNodeContents(part);
        return range.getBoundingClientRect();
      });
      if (!inside(chip, bounds) || chip.top < expression.bottom || chip.bottom > feedback.top) {
        failures.push(`chip ${index + 1} overlaps or overflows`);
      }
      const bar = stack && parts[0];
      if ((bar && parseFloat(getComputedStyle(bar).borderBottomWidth) <= 0)
        || ![...parts.map((part) => part.getBoundingClientRect()), ...digits].every((part) => inside(part, chip, inset))) {
        failures.push(`answer ${parts.map((part) => part.textContent).join('/')} does not fit its chip`);
      }
    }
    return { count: buttons.length, failures };
  });
  assert.deepEqual(await selected.locator('.fraction-stack > span').allTextContents(), ['3', '4']);
  assert.deepEqual(problems, { count: 4, failures: [] }, `selected preview frame at ${width}px`);
}

module.exports = async function checkFractionSprint(browser, home, screenshots) {
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 740, 1]]) {
    const touch = width < 500;
    const options = {
      viewport: { width, height }, deviceScaleFactor, hasTouch: touch, isMobile: touch,
    };
    const animated = await browser.newPage({ ...options, reducedMotion: 'no-preference' });
    try {
      await checkLivingArtwork(animated, home, screenshots, width);
    } finally {
      await animated.close();
    }
    const rejected = await browser.newPage({ ...options, reducedMotion: 'reduce' });
    try {
      await checkRejectedPracticeSave(rejected, home, screenshots, width);
    } finally {
      await rejected.close();
    }
    const page = await browser.newPage({ ...options, reducedMotion: touch ? 'reduce' : 'no-preference' });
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
      const addition = hardAddition;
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
      assert.equal(shelfWidths.length, 10);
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
      await rules.getByText(/common denominator/).waitFor();
      assert.equal(await rules.locator('img, [role=img], .living-artwork').count(), 0, 'help shows text only');
      assert.equal(await rules.getByRole('button').count(), 1, 'Close is the only help control');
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
      await page.goto(new URL('?view=stats&audience=grownups&game=fraction-sprint&tab=History', home).href);
      assert.equal(await page.getByRole('combobox', { name: 'Game', exact: true }).inputValue(), 'fraction-sprint');
      assert.equal(await page.getByRole('list', { name: 'Recent runs' }).getByRole('listitem').count(), 1);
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

      const malformed = '{"games":';
      await page.evaluate(([key, raw]) => localStorage.setItem(key, raw), [settingsKey, malformed]);
      await page.reload();
      await game.getByText(loadWarning, { exact: true }).waitFor();
      await game.getByRole('combobox', { name: 'Difficulty' }).selectOption('hard');
      await game.getByText(`${loadWarning} ${saveWarning}`, { exact: true }).waitFor();
      await activate(button('Start'));
      await game.getByRole('img', { name: addition, exact: true }).waitFor();
      await game.getByText(`${loadWarning} ${saveWarning}`, { exact: true }).waitFor();
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), settingsKey), malformed);
    } finally {
      await page.close();
    }
  }
};
