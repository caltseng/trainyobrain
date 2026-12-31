const assert = require('node:assert/strict');
const path = require('node:path');
const { customize } = require('./customize.cjs');

async function checkPracticeSummaryFocus(browser, home, screenshots) {
  for (const [width, height] of [[1440, 900], [390, 320]]) {
    const short = height === 320;
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    try {
      await page.goto(new URL('?game=picture-pick', home).href);
      await page.addStyleTag({ content: 'html::-webkit-scrollbar { width: 17px; }' });
      if (short) await page.getByText('Game settings', { exact: true }).press('Enter');
      const choices = page.getByRole('group', { name: 'Word choices' });
      const picture = page.locator('.picture-pick-image img');
      const feedback = page.locator('.picture-pick .frame-feedback');
      for (let round = 1; round <= 10; round++) {
        await page.getByText(`Picture ${round} of 10`, { exact: true }).waitFor();
        await choices.locator('button:enabled').first().waitFor();
        const word = path.posix.basename(await picture.getAttribute('src'), '.svg');
        await choices.getByRole('button', { name: word, exact: true }).press('Enter');
        await page.waitForFunction(() => document.activeElement?.matches('.picture-pick .frame-feedback'));
      }
      if (short) {
        await page.keyboard.press('End');
        assert(await feedback.evaluate((el) => el === document.activeElement), 'Scrolling should leave focus on feedback');
      }
      const heading = page.getByRole('heading', { name: 'Practice complete!' });
      await heading.waitFor();
      await page.screenshot({ path: path.join(screenshots, `picture-pick-summary-focus-${width}x${height}.png`) });
      const target = short ? page.getByRole('button', { name: 'Play again' }) : heading;
      assert(await target.evaluate((el) => {
        const { top, bottom } = el.getBoundingClientRect();
        return el.matches(':focus-visible') && top >= 0 && bottom <= innerHeight;
      }), `Practice completion should visibly focus the ${short ? 'replay button' : 'heading'} at ${width}x${height}`);
    } finally {
      await page.close();
    }
  }
}

module.exports = async function checkPicturePick(browser, home, screenshots) {
  await checkPracticeSummaryFocus(browser, home, screenshots);
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 740, 1]]) {
    const touch = width < 500;
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor, hasTouch: touch, isMobile: touch,
      reducedMotion: touch ? 'reduce' : 'no-preference',
    });
    try {
      await page.goto(home);
      const scrollbar = 'html::-webkit-scrollbar { width: 17px; } body { min-height: calc(100vh + 1px); }';
      await page.addStyleTag({ content: scrollbar });
      if (!touch) assert.equal(await page.evaluate(() => innerWidth - document.documentElement.clientWidth), 17);
      const activate = (control) => touch ? control.tap() : control.click();
      const button = (name) => page.getByRole('button', { name, exact: true });
      const choosePicturePick = () => activate(page.getByRole('radio', { name: 'Picture Pick', exact: true }).locator('..'));
      const play = button("Let's play");
      const words = page.getByRole('group', { name: 'Word choices' });
      const buttons = words.getByRole('button');
      const picture = page.locator('.picture-pick-image img');
      const answer = async () => {
        await words.locator('button:enabled').first().waitFor();
        return (await picture.getAttribute('src')).split('/').pop().replace('.svg', '');
      };
      const choice = (word) => words.getByRole('button', { name: word, exact: true });
      const next = async (previous) => {
        await page.waitForFunction((word) => {
          const img = document.querySelector('.picture-pick-image img');
          return img && img.naturalWidth > 0 && !img.src.endsWith(`/${word}.svg`);
        }, previous);
        return answer();
      };
      const fits = async () => assert(await page.evaluate(() =>
        document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${width}px page overflowed`);

      const filters = page.getByRole('group', { name: 'Filter games' });
      const picker = page.getByRole('group', { name: 'Choose a game' });
      await activate(filters.getByRole('radio', { name: 'Reading', exact: true }).locator('..'));
      assert.deepEqual((await picker.getByRole('radio').evaluateAll((radios) => radios.map((radio) => radio.getAttribute('aria-label')))).sort(),
        ['First Letter', 'Picture Pick', 'WordMix']);
      await choosePicturePick();
      const icon = picker.getByRole('radio', { name: 'Picture Pick', exact: true }).locator('..').locator('.shelf-art img');
      const iconBox = await icon.boundingBox();
      const tileBox = await icon.locator('..').boundingBox();
      assert(Math.abs(iconBox.x + iconBox.width / 2 - tileBox.x - tileBox.width / 2) <= 1, 'Picture Pick icon is centered');
      assert(iconBox.width >= 24, 'Picture Pick icon fills its tile rather than one of three empty columns');
      const difficulty = page.getByRole('group', { name: 'Difficulty', exact: true });
      for (const [label, count] of [['Easy', 2], ['Medium', 3], ['Hard', 4]]) {
        await activate(difficulty.getByRole('radio', { name: label, exact: true }).locator('..'));
        assert.match(await page.locator('.lobby-setup-summary').textContent(), new RegExp(`${count} word choices`));
      }
      await activate(filters.getByRole('radio', { name: 'Numbers', exact: true }).locator('..'));
      assert.equal(await picker.getByRole('radio').count(), 7);
      assert.equal(await picker.getByRole('radio', { name: 'Picture Pick', exact: true }).count(), 0);
      assert(await picker.locator('input:checked').count(), 'changing filter keeps a visible game selected');
      await activate(filters.getByRole('radio', { name: 'All', exact: true }).locator('..'));
      assert.equal(await picker.getByRole('radio').count(), 10);
      await choosePicturePick();
      assert(await difficulty.getByRole('radio', { name: 'Hard', exact: true }).isChecked());
      await fits();
      await page.screenshot({ path: path.join(screenshots, `picture-pick-lobby-${width}.png`), fullPage: true });
      await customize(page, (dialog) => dialog.getByRole('combobox', { name: 'Rounds' }).selectOption('2'));
      if (touch) await activate(play);
      else await play.press('Enter');
      const first = await answer();
      const options = await buttons.allTextContents();
      assert.equal(options.length, 4);
      assert.equal(new Set(options).size, 4);
      const alt = await picture.getAttribute('alt');
      assert(alt.length > 10 && !new RegExp(`\\b${first}\\b`, 'i').test(alt));
      const pictureBox = await picture.boundingBox();
      assert(pictureBox.width >= 170 && pictureBox.height >= 170);
      for (const wordButton of await buttons.all()) {
        const box = await wordButton.boundingBox();
        assert(box && box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width);
      }
      await fits();
      await page.screenshot({ path: path.join(screenshots, `picture-pick-play-${width}.png`), fullPage: true });
      const wrong = options.find((word) => word !== first);
      if (touch) await activate(choice(wrong));
      else {
        assert(await buttons.first().evaluate((el) => el === document.activeElement && getComputedStyle(el).outlineStyle !== 'none'));
        for (let i = 0; i < options.indexOf(wrong); i++) await page.keyboard.press('Tab');
        assert(await choice(wrong).evaluate((el) => el === document.activeElement));
        await page.keyboard.press('Enter');
      }
      await page.getByText('Try again!', { exact: true }).waitFor();
      assert.equal(await answer(), first);
      assert.equal(await choice(wrong).getAttribute('data-retry'), 'true');
      await activate(choice(first));
      await page.getByText('Correct!', { exact: true }).waitFor();
      const second = await next(first);
      await activate(choice(second));
      await page.getByRole('heading', { name: /^Arcade complete!/ }).waitFor();
      assert.match(await page.locator('.arcade-summary').textContent(), /Correct on the first try: 1 of 2/);
      await activate(page.getByRole('link', { name: 'Show stats' }));
      await activate(button('Look at your answers'));
      const firstQuestion = page.locator('.stats-round-times details').first();
      await activate(firstQuestion.locator('summary'));
      assert.deepEqual(await firstQuestion.locator('dd').allTextContents(), [alt, wrong, first]);
      assert.match(await firstQuestion.textContent(), /Needed a retry/);

      if (width === 1440 || width === 320) {
        await page.goto(home);
        await choosePicturePick();
        await customize(page, (dialog) => dialog.getByRole('combobox', { name: 'Rounds' }).selectOption('1'));
        await activate(play);
        const only = await answer();
        const onlyAlt = await picture.getAttribute('alt');
        const onlyWrong = (await buttons.allTextContents()).find((word) => word !== only);
        await activate(choice(onlyWrong));
        await page.getByText('Try again!', { exact: true }).waitFor();
        await activate(choice(only));
        await page.getByRole('heading', { name: /^Arcade complete!/ }).waitFor();
        assert.match(await page.locator('.arcade-summary').textContent(), /Correct on the first try: 0 of 1/);
        await activate(page.getByRole('link', { name: 'Show stats' }));
        await activate(button('Look at your answers'));
        const reviewOnly = async () => {
          const questions = page.locator('.stats-round-times details');
          await questions.first().waitFor();
          assert.equal(await questions.count(), 1);
          await activate(questions.first().locator('summary'));
          assert.deepEqual(await questions.first().locator('dd').allTextContents(), [onlyAlt, onlyWrong, only]);
          assert.match(await questions.first().textContent(), /Needed a retry/);
        };
        await reviewOnly();
        assert.match(page.url(), /[?&]detail=/);
        await page.reload();
        await reviewOnly();
      }

      if (width === 320) {
        await page.goto(new URL('?game=picture-pick', home).href);
        await page.addStyleTag({ content: scrollbar });
        await page.getByText('Game settings', { exact: true }).click();
        const difficulty = page.getByRole('combobox', { name: 'Difficulty', exact: true });
        for (const count of [2, 3, 4]) {
          await difficulty.selectOption(String(count));
          await button('Apply settings').click();
          await answer();
          assert.equal(await buttons.count(), count);
        }
        await page.reload();
        await answer();
        assert.equal(await buttons.count(), 4);
        const rules = button('How to play');
        await activate(rules);
        const dialog = page.getByRole('dialog');
        await dialog.getByText(/10 pictures and no timer/).waitFor();
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        const sound = page.getByRole('switch', { name: 'Sound' });
        const seen = new Set();
        let word = await answer();
        for (let i = 0; i < 10; i++) {
          assert(!seen.has(word));
          seen.add(word);
          if (i === 0) {
            const wrong = (await buttons.allTextContents()).find((value) => value !== word);
            await activate(choice(wrong));
            await page.getByText('Try again!', { exact: true }).waitFor();
          }
          await activate(choice(word));
          await page.getByText('Correct!', { exact: true }).waitFor();
          assert.equal(await page.locator('.picture-pick .frame-feedback').textContent(), 'Correct!');
          if (i < 9) word = await next(word);
          else {
            await page.keyboard.press('Shift+Tab');
            assert(await sound.evaluate((el) => el.matches(':focus')));
          }
        }
        await page.getByRole('heading', { name: 'Practice complete!' }).waitFor();
        assert(await sound.evaluate((el) => el.matches(':focus')),
          'Practice completion dropped focus from Sound');
        assert.match(await page.locator('.arcade-summary').textContent(), /Correct on the first try: 9 of 10/);
        await button('Play again').press('Enter');
        await page.getByText('Picture 1 of 10', { exact: true }).waitFor();
        await answer();
        assert(await buttons.first().evaluate((el) => el === document.activeElement));
        await fits();
      }
    } finally {
      await page.close();
    }
  }
};
