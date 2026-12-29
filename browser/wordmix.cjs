const assert = require('node:assert/strict');
const { openCustomize, closeCustomize } = require('./customize.cjs');
const path = require('node:path');

module.exports = async function checkWordMix(browser, base, screenshots, trackSound, notesPlayed, expectNotes) {
  const home = new URL('/trainyobrain/', base).href;
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 740, 1]]) {
    const touch = width < 500;
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor, hasTouch: touch, isMobile: touch,
      reducedMotion: touch ? 'reduce' : 'no-preference',
    });
    page.setDefaultTimeout(10000);
    try {
      await trackSound(page);
      await page.clock.install();
      await page.addInitScript(() => { Math.random = () => 0.99999; });
      const activate = (locator) => touch ? locator.tap() : locator.click();
      const getTile = (letter) => page.getByRole('group', { name: 'Letter tiles' })
        .getByRole('button', { name: letter, exact: true }).and(page.locator('[aria-disabled=false]')).first();
      const answer = async (word) => {
        for (const letter of word) await activate(getTile(letter));
      };
      const fits = async () => {
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px page overflowed`);
      };
      const checkCelebration = async (word, expectedTime) => {
        await answer(word.slice(0, -1));
        await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
        await activate(getTile(word.at(-1)));
        if (expectedTime) await page.locator('.wordmix .frame-feedback').getByText(expectedTime, { exact: true }).waitFor();
        assert.equal((await slots.allTextContents()).join(''), word);
        const overlay = page.locator('.correct-celebration[data-board=wordmix]');
        if (width === 1440 && word === 'TEACHER') {
          await page.screenshot({
            path: path.join(screenshots, 'wordmix-arcade-solved.png'),
            style: '.correct-lap, .correct-lap path { animation-delay: -290ms; animation-play-state: paused; }',
          });
        }
        await overlay.evaluate((element, reducedMotion) => {
          const row = element.parentElement;
          if (!row.matches('.wordmix-slots')) throw new Error('WordMix celebration must frame the answer slots');
          if (reducedMotion) {
            if (getComputedStyle(element).display !== 'none') throw new Error('Celebration must honor reduced motion');
            return;
          }
          const frame = element.querySelector('.correct-lap').getBoundingClientRect();
          const first = row.firstElementChild.getBoundingClientRect();
          const last = element.previousElementSibling.getBoundingClientRect();
          if (Math.abs(frame.left - first.left) > 1 || Math.abs(frame.right - last.right) > 1 ||
              Math.abs(frame.top - first.top) > 1 || Math.abs(frame.bottom - first.bottom) > 1) {
            throw new Error('WordMix sweep must match the filled slots');
          }
        }, touch);
        await page.clock.runFor(900);
        await page.clock.resume();
      };
      await page.goto(home);
      assert(await page.getByRole('radio', { name: 'Quicksum', exact: true }).isChecked());
      assert.match(await page.locator('.lobby-setup-summary').innerText(), /Arcade/);
      await page.screenshot({ path: path.join(screenshots, `wordmix-after-${width}.png`), fullPage: true });
      const choice = page.getByRole('radio', { name: 'WordMix', exact: true });
      await activate(choice.locator('..'));
      assert(await choice.isChecked());
      await fits();
      await page.screenshot({ path: path.join(screenshots, `wordmix-lobby-${width}.png`), fullPage: true });
      await openCustomize(page);
      const cap = page.getByRole('combobox', { name: /^Max letters\b/ });
      assert.equal(await cap.inputValue(), '5');
      await cap.selectOption('7');
      await page.getByRole('combobox', { name: /^Rounds\b/ }).selectOption('2');
      await closeCustomize(page);
      await activate(page.getByRole('button', { name: "Let's play", exact: true }));
      const clue = page.locator('#wordmix-clue');
      const hint = page.getByRole('button', { name: 'Hint', exact: true });
      const bank = page.getByRole('group', { name: 'Letter tiles' });
      const assertHiddenHint = async () => {
        await hint.waitFor();
        assert.equal(await hint.getAttribute('aria-expanded'), 'false');
        assert.equal((await clue.textContent()).trim(), '');
        assert.equal(await bank.getAttribute('aria-describedby'), null);
      };
      await assertHiddenHint();
      const hintBox = await hint.boundingBox();
      assert(hintBox && hintBox.width >= 44 && hintBox.height >= 44 && hintBox.x >= 0 && hintBox.x + hintBox.width <= width);
      await fits();
      await page.screenshot({ path: path.join(screenshots, `wordmix-hint-hidden-${width}.png`), fullPage: true });
      if (touch) await hint.tap();
      else {
        await bank.getByRole('button').first().focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Shift+Tab');
        assert(await hint.evaluate((button) => button === document.activeElement && button.matches(':focus-visible')));
        await page.keyboard.press('Enter');
      }
      await clue.filter({ hasText: /helps students learn/ }).waitFor();
      assert.equal(await hint.getAttribute('aria-expanded'), 'true');
      assert.equal(await bank.getAttribute('aria-describedby'), 'wordmix-clue');
      const slots = page.getByRole('list', { name: 'Word slots' }).getByRole('listitem');
      assert.equal(await slots.count(), 7);
      assert((await slots.allTextContents()).every((letter) => letter === ''));
      const allTiles = bank.getByRole('button');
      assert.notEqual((await allTiles.allTextContents()).join(''), 'TEACHER');
      for (const tile of await allTiles.all()) {
        const box = await tile.boundingBox();
        assert(box && box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width);
      }
      await fits();
      await page.screenshot({ path: path.join(screenshots, `wordmix-play-${width}.png`), fullPage: true });
      if (!touch) {
        const first = allTiles.first();
        await first.focus();
        await page.keyboard.press('Tab');
        assert(await allTiles.nth(1).evaluate((button) => button.matches(':focus-visible')));
        await page.keyboard.press('Enter');
        assert(await allTiles.nth(2).evaluate((button) => button.matches(':focus-visible')));
        assert.equal(await slots.first().textContent(), await allTiles.nth(1).textContent());
        await activate(page.getByRole('button', { name: 'Clear', exact: true }));
      }
      await page.context().setOffline(true);
      const beforeWrong = await notesPlayed(page);
      await answer('ETACHER');
      const status = page.locator('.wordmix .frame-feedback');
      await status.getByText('Try again!', { exact: true }).waitFor();
      assert.equal(await page.getByRole('list', { name: 'Word slots' }).getAttribute('data-retry'), 'true');
      assert.equal(await page.locator('.wordmix [data-retry]').count(), 1, 'do not mark individual letters');
      assert.equal((await slots.allTextContents()).join(''), 'ETACHER');
      await page.waitForFunction((count) => window.audioNotes.length >= count, beforeWrong + 7);
      const picks = await page.evaluate((offset) =>
        window.audioNotes.slice(offset, offset + 7).map(([pitch]) => pitch), beforeWrong,
      );
      assert.equal(picks[0], 523, 'the first letter starts at the first pitch');
      assert(picks.every((pitch, i) => i === 0 || pitch > picks[i - 1]), 'letter picks climb through the final tile');
      let offset = await expectNotes(page, beforeWrong + 7, [392, 330]);
      await activate(page.getByRole('button', { name: 'Undo', exact: true }));
      assert.equal(await page.locator('.wordmix [data-retry]').count(), 0);
      offset = await expectNotes(page, offset, [392]);
      assert.equal(await slots.last().textContent(), '');
      assert.equal(await getTile('R').count(), 1);
      await activate(page.getByRole('button', { name: 'Clear', exact: true }));
      await expectNotes(page, offset, [392]);
      assert((await slots.allTextContents()).every((letter) => letter === ''));
      await checkCelebration('TEACHER');
      await assertHiddenHint();
      await checkCelebration('SPIDER');
      const summary = page.getByRole('heading', { name: /^Arcade complete!/ });
      await summary.waitFor();
      await page.context().setOffline(false);
      if (width === 1440) {
        await activate(page.getByRole('button', { name: 'Play again', exact: true }));
        await assertHiddenHint();
        await activate(hint);
        await clue.filter({ hasText: /helps students learn/ }).waitFor();
        await checkCelebration('TEACHER');
        await checkCelebration('SPIDER');
        await summary.waitFor();
      }
      const showStats = page.locator('.arcade-summary').getByRole('link', { name: 'Show stats', exact: true });
      const finishedId = new URL(await showStats.getAttribute('href'), page.url()).searchParams.get('run');
      const storedId = await page.evaluate(() => JSON.parse(localStorage.getItem('trainyobrain.wordmix-arcade.v1')).recent[0].id);
      assert.equal(finishedId, storedId);
      await activate(showStats);
      await page.getByRole('button', { name: 'Parent', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: 'WordMix', exact: true }).getAttribute('aria-pressed'), 'true');
      await page.getByRole('button', { name: 'Progress', exact: true }).click();
      await page.getByRole('button', { name: 'Timing', exact: true }).click();
      const stats = page.getByRole('region', { name: 'Same-settings timing', exact: true });
      await stats.getByText(/Max letters: 7/).waitFor();
      assert.equal(await stats.locator('.stats-bar[aria-pressed=true]').count(), 1);
      assert.equal(await page.getByRole('dialog').count(), 0);
      await stats.locator('.stats-times').getByText('Fastest question', { exact: true }).waitFor();

      await page.goto(`${home}?game=wordmix`);
      await page.getByRole('heading', { name: 'TrainYoBrain · WordMix', exact: true }).waitFor();
      assert.equal(await page.locator('.arcade-progress').count(), 0);
      await assertHiddenHint();
      await activate(hint);
      await clue.filter({ hasText: /helps students learn/ }).waitFor();
      await page.evaluate(() => {
        let time = 1000;
        performance.now = () => time;
        window.advanceWordMixClock = (ms) => { time += ms; };
      });
      await activate(page.locator('.side summary', { hasText: 'Game settings' }));
      assert.equal(await cap.inputValue(), '7', 'direct Practice keeps the maximum set in the lobby');
      await cap.selectOption('3');
      await activate(page.getByRole('button', { name: 'Apply settings', exact: true }));
      await assertHiddenHint();
      await page.evaluate(() => window.advanceWordMixClock(200));
      await activate(hint);
      await clue.filter({ hasText: /play with/ }).waitFor();
      assert.equal(await slots.count(), 3);
      await page.evaluate(() => window.advanceWordMixClock(300));
      await checkCelebration('TOY', '0.5s');
      await assertHiddenHint();
      await activate(hint);
      await clue.filter({ hasText: /knock/ }).waitFor();
      await fits();
      if (width === 320) {
        const quit = page.getByRole('button', { name: 'Quit', exact: true });
        const dialog = page.getByRole('dialog', { name: 'Quit this game?' });
        await activate(quit);
        await activate(dialog.getByRole('button', { name: 'Keep playing' }));
        await clue.filter({ hasText: /knock/ }).waitFor();
        await activate(quit);
        await activate(dialog.getByRole('button', { name: 'Quit game' }));
        await page.locator('.game-shelf').waitFor();
        assert.equal(page.url(), home);
      }
    } catch (error) {
      console.error(`WordMix check failed at ${width}px:`, error);
      throw error;
    } finally {
      await page.close();
    }
  }
};
