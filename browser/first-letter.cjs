const assert = require('node:assert/strict');
const { customize } = require('./customize.cjs');
const path = require('node:path');
const { firstLetterWords } = require('../src/first-letter-words.ts');

module.exports = async function checkFirstLetter(browser, base, screenshots) {
  const home = new URL('/trainyobrain/', base).href;
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 740, 1]]) {
    const touch = width < 500;
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor, hasTouch: touch, isMobile: touch,
      reducedMotion: touch ? 'reduce' : 'no-preference',
    });
    try {
      await page.addInitScript(() => { Math.random = () => 0; });
      await page.goto(home);
      if (width === 320) {
        await page.addStyleTag({ content: 'html::-webkit-scrollbar { width: 17px; } body { min-height: calc(100vh + 1px); }' });
      }
      const activate = (locator) => touch ? locator.tap() : locator.click();
      const fits = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px page overflowed`);
      const choice = page.getByRole('radio', { name: 'First Letter', exact: true });
      await activate(choice.locator('..'));
      const shelf = page.getByRole('group', { name: 'Choose a game' });
      for (const tile of await shelf.locator('label').all()) {
        const box = await tile.boundingBox();
        assert(box && box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width,
          `${width}px shelf target is too small or outside the viewport`);
      }
      await fits();
      await page.screenshot({ path: path.join(screenshots, `first-letter-lobby-${width}.png`), fullPage: true });
      await customize(page, (dialog) => dialog.getByRole('combobox', { name: 'Rounds' }).selectOption('2'));
      const play = page.getByRole('button', { name: "Let's play" });
      await activate(play);
      const group = page.getByRole('group', { name: 'Letter choices' });
      const letters = group.getByRole('button');
      const picture = page.locator('.first-letter-picture img');
      const feedback = page.locator('.first-letter .frame-feedback');
      const word = page.locator('#first-letter-word');
      const hint = page.getByRole('button', { name: 'Show word' });
      const pick = (answer) => activate(group.getByRole('button', { name: answer, exact: true }));
      const drawNext = async (next, current) => {
        const words = firstLetterWords.filter(([word]) => word !== current);
        const index = words.findIndex(([word]) => word === next);
        assert(index >= 0);
        await page.evaluate((draw) => { Math.random = () => draw; }, (index + 0.5) / words.length);
      };
      const checkRound = async (filename) => {
        await picture.waitFor();
        await page.waitForFunction((name) => {
          const image = document.querySelector('.first-letter-picture img');
          return image?.src.endsWith(`/${name}.svg`) && image.naturalWidth > 0;
        }, filename);
        assert.equal(await word.textContent(), '');
        const choices = await letters.allTextContents();
        assert.equal(choices.length, 3);
        assert.equal(new Set(choices.map((choice) => choice[0])).size, 3);
        for (const button of await letters.all()) {
          assert(await button.evaluate((el) => el.scrollWidth <= el.clientWidth), 'tile text fits');
        }
        for (const button of [...await letters.all(), hint]) {
          const box = await button.boundingBox();
          assert(box && box.width >= 44 && box.height >= 44);
        }
        await fits();
      };
      await checkRound('apple');
      assert.equal(await letters.first().evaluate((el) => el === document.activeElement), true);
      await page.getByRole('heading', { name: 'Pick the first letter or combo', exact: true }).waitFor();
      if (touch) await activate(letters.first());
      else {
        await page.keyboard.press('Tab');
        assert.equal(await letters.nth(1).evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('Shift+Tab');
        assert.equal(await letters.first().evaluate((el) => el.matches(':focus-visible')), true);
        await page.keyboard.press('Enter');
      }
      await feedback.getByText('Try again!', { exact: true }).waitFor();
      assert.equal(await letters.first().getAttribute('data-retry'), 'true');
      assert.equal(await group.locator('button:disabled').count(), 0);
      await activate(hint);
      assert.equal(await word.textContent(), 'apple');
      await drawNext('trumpet', 'apple');
      await pick('A');
      await feedback.getByText('Correct!').waitFor();
      assert.equal(await group.locator('button[data-correct=true]').textContent(), 'A');
      await checkRound('trumpet');
      await page.screenshot({ path: path.join(screenshots, `first-letter-play-${width}.png`), fullPage: true });
      const wrongCombo = letters.filter({ hasNotText: /^Tr$/ }).first();
      const submitted = await wrongCombo.textContent();
      await activate(wrongCombo);
      await feedback.getByText('Try again!', { exact: true }).waitFor();
      assert.equal(await wrongCombo.getAttribute('data-retry'), 'true');
      await activate(hint);
      assert.equal(await word.textContent(), 'trumpet');
      await pick('Tr');
      const sound = page.getByRole('switch', { name: 'Sound' });
      if (width === 1440) {
        await feedback.getByText('Correct!').waitFor();
        await page.keyboard.press('Shift+Tab');
        assert(await hint.evaluate((el) => el.matches(':focus')));
        await page.keyboard.press('Shift+Tab');
        assert(await sound.evaluate((el) => el.matches(':focus')));
      }
      const summary = page.getByRole('heading', { name: /^Arcade complete!/ });
      await summary.waitFor();
      if (width === 1440) assert(await sound.evaluate((el) => el.matches(':focus')),
        'Arcade completion should retain keyboard focus on the visible Sound switch');
      await activate(page.getByRole('link', { name: 'Show stats', exact: true }));
      await activate(page.getByRole('button', { name: 'Look at your answers', exact: true }));
      const question = page.locator('.stats-round-times details').nth(1);
      await activate(question.locator('summary'));
      assert.deepEqual(await question.locator('dd').allTextContents(),
        ['Pick the first letter or combo: trumpet', submitted, 'Tr']);
      await activate(page.getByRole('button', { name: 'Back to Stats', exact: true }));
      await activate(page.getByRole('button', { name: 'Parent', exact: true }));
      await activate(page.getByRole('button', { name: 'Progress', exact: true }));
      await activate(page.getByRole('button', { name: 'Timing', exact: true }));
      const stats = page.getByRole('region', { name: 'Same-settings timing', exact: true });
      await stats.getByText('Runs', { exact: true }).waitFor();
      assert.equal(await stats.locator('dt:text-is("Runs") + dd').textContent(), '1');

      await page.goto(home);
      await activate(choice.locator('..'));
      await customize(page, (dialog) => activate(dialog.getByRole('radio', { name: 'Practice' }).locator('..')));
      await activate(play);
      await checkRound('apple');
      await drawNext('ship', 'apple');
      await pick('A');
      await checkRound('ship');
      await drawNext('thumb', 'ship');
      await pick('Sh');
      await checkRound('thumb');
      await pick('Th');
      await feedback.getByText('Correct!').waitFor();
      await activate(page.getByRole('button', { name: /^Quit/ }));
      await activate(page.getByRole('button', { name: 'Quit game', exact: true }));
      await page.locator('.training-home').waitFor();
      if (width === 1440) {
        assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('trainyobrain.first-letter-play-history.v1') || '[]')
          .map(({ game }) => game)), ['firstletter', 'firstletter'], 'one play per completed Arcade run or Practice entry');
        assert.equal(await page.evaluate(() => localStorage.getItem('trainyobrain.play-history.v1')), null);
      }

      const direct = new URL('?game=first-letter', home).href;
      if (width === 1440) {
        let release;
        const heldImage = new Promise((resolve) => { release = resolve; });
        await page.route('**/first-letter/apple.svg', async (route) => {
          await heldImage;
          await route.continue();
        });
        let releaseNext;
        const nextImage = new Promise((resolve) => { releaseNext = resolve; });
        await page.route('**/first-letter/acorn.svg', async (route) => {
          await nextImage;
          await route.abort();
        });
        await page.goto(direct, { waitUntil: 'domcontentloaded' });
        try {
          await letters.first().waitFor();
          assert.equal(await group.locator('button:disabled').count(), 3);
        } finally {
          release();
        }
        await checkRound('apple');
        await activate(group.getByRole('button', { name: 'A', exact: true }));
        await feedback.getByText('Correct!').waitFor();
        await page.keyboard.press('Shift+Tab');
        assert(await hint.evaluate((el) => el.matches(':focus')));
        try {
          await picture.and(page.locator('img[src$="/acorn.svg"]')).waitFor();
          assert.equal(await hint.getAttribute('aria-disabled'), 'true');
          assert(await hint.evaluate((el) => el.matches(':focus')), 'loading the next picture dropped focus from Show word');
          await page.keyboard.press('Enter');
          assert.equal(await word.textContent(), '', 'Show word activated before the picture finished loading');
        } finally {
          releaseNext();
        }
        await page.getByRole('status').filter({ hasText: 'Picture unavailable. The word is acorn.' }).waitFor();
        assert(await hint.evaluate((el) => el.matches(':focus')), 'image failure dropped focus from Show word');
        await activate(group.getByRole('button', { name: 'A', exact: true }));
        await feedback.getByText('Correct!').waitFor();
      } else {
        await page.goto(direct);
        await checkRound('apple');
      }
    } finally {
      await page.close();
    }
  }
};
