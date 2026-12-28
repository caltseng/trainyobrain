const assert = require('node:assert/strict');
const path = require('node:path');
const { gameCatalog, gameIds } = require('../src/arcade-stats.ts');
const { arrayMultiplyPlayHistoryKey } = require('../src/players.ts');

const order = ['quicksum', ...gameIds.filter((id) => id !== 'quicksum')];
const historyKey = 'trainyobrain.play-history.v1';
const rosterKey = 'trainyobrain.players.v1';

async function solve(page) {
  const choices = page.getByRole('group', { name: 'Answer choices' });
  await choices.locator('button:enabled').first().waitFor();
  const total = (await page.locator('#quicksum-numbers strong').innerText()).split('+')
    .reduce((sum, number) => sum + Number(number), 0);
  await choices.getByRole('button', { name: String(total), exact: true }).click();
  await page.getByText('Correct!', { exact: true }).waitFor();
}

async function quit(page) {
  await page.getByRole('button', { name: 'Quit', exact: true }).click();
  await page.getByRole('button', { name: 'Quit game', exact: true }).click();
  await page.locator('.training-home').waitFor();
}

async function solveMissingNumber(page) {
  const choices = page.getByRole('group', { name: 'Number choices' });
  await choices.locator('button:enabled').first().waitFor();
  const start = Number(await page.locator('#missing-sequence span').first().innerText());
  await choices.getByRole('button', { name: String(start + 1), exact: true }).click();
  await page.getByText(/^Nice!/).waitFor();
}

function menu(page) {
  return page.getByRole('button', { name: 'Menu', exact: true });
}

async function flightToggle(page) {
  await menu(page).click();
  const toggle = page.getByRole('checkbox', { name: 'Most played' });
  if (!await toggle.isVisible()) await page.getByText('Feature flights', { exact: true }).click();
  return toggle;
}

module.exports = async function checkMostPlayed(browser, base, screenshots) {
  const home = new URL('./', `${base.replace(/\/$/, '')}/`).href;
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 720, 1]]) {
    const phone = width < 721;
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, hasTouch: phone, reducedMotion: 'reduce' });
    try {
      await page.goto(home);
      const shelf = page.getByRole('group', { name: 'Choose a game' });
      const names = () => shelf.getByRole('radio').evaluateAll((radios) => radios.map((radio) => radio.parentElement.dataset.game));
      await shelf.getByRole('radio', { name: 'Quicksum' }).waitFor();
      const count = phone ? 4 : 5;
      const defaults = order.slice(0, count);
      const expansion = shelf.getByRole('button', { name: 'See all' });
      const collapse = shelf.getByRole('button', { name: 'Show less' });
      const fits = async () => {
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        for (const tile of await shelf.locator('label').all()) {
          const box = await tile.boundingBox();
          assert(box && box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width);
        }
      };
      assert.deepEqual(await names(), defaults);
      assert.equal(await expansion.getAttribute('aria-expanded'), 'false');
      await fits();
      await page.locator('.training-home').screenshot({ path: path.join(screenshots, `picker-after-${width}.png`) });
      assert.equal(await (await flightToggle(page)).isChecked(), false);
      await page.getByRole('checkbox', { name: 'Most played' }).check();
      if (width === 390) {
        await page.locator('.training-home').screenshot({ path: path.join(screenshots, 'feature-flights-390.png') });
      }
      await page.keyboard.press('Escape');
      assert(await menu(page).evaluate((button) => button === document.activeElement));
      await shelf.getByRole('heading', { name: 'Pick a game' }).waitFor();
      assert.deepEqual(await names(), defaults);

      const selected = 'multiply';
      const personalized = [selected, ...order.filter((id) => id !== selected)].slice(0, count);
      await page.evaluate(({ key, game }) => {
        localStorage.setItem(key, JSON.stringify(Array.from({ length: 3 }, (_, index) => ({ game, date: Date.now() - index }))));
      }, { key: arrayMultiplyPlayHistoryKey, game: selected });
      await expansion.focus();
      assert(await expansion.evaluate((button) => button.matches(':focus-visible')));
      await page.keyboard.press('Enter');
      assert.equal(await collapse.getAttribute('aria-expanded'), 'true');
      assert.deepEqual(await names(), order);
      await fits();
      const label = shelf.locator(`label[data-game="${selected}"]`);
      await (phone ? label.tap() : label.click());
      const rounds = page.getByRole('combobox', { name: 'Rounds' });
      await rounds.selectOption('2');
      await collapse.click();
      assert(await expansion.evaluate((button) => button === document.activeElement));
      assert.equal(await page.locator('.game-hero').getAttribute('data-game'), selected);
      await shelf.getByRole('heading', { name: 'Most played' }).waitFor();
      assert.deepEqual(await names(), personalized);
      await page.locator('.training-home').screenshot({ path: path.join(screenshots, `most-played-${width}.png`) });

      await expansion.click();
      await (await flightToggle(page)).uncheck();
      await page.keyboard.press('Escape');
      assert.deepEqual(await names(), order);
      assert(await shelf.getByRole('radio', { name: gameCatalog[selected].name }).isChecked());
      await collapse.click();
      assert.deepEqual(await names(), defaults);
      assert.equal(await page.locator('.game-hero').getAttribute('data-game'), selected);
      assert.equal(await rounds.inputValue(), '2');
      await expansion.press('Space');
      assert.deepEqual(await names(), order);
      assert(await shelf.getByRole('radio', { name: gameCatalog[selected].name }).isChecked());
      await page.reload();
      assert.equal(await (await flightToggle(page)).isChecked(), false);
    } finally {
      await page.close();
    }
  }

  const page = await browser.newPage({ reducedMotion: 'reduce' });
  try {
    await page.goto(`${home}?flight=most-played`);
    await page.getByRole('heading', { name: 'Pick a game' }).waitFor();
    assert.equal(page.url(), home, 'the preview URL enables the flight without leaving a sticky URL override');
    const waitForSessions = (count) => page.waitForFunction(([key, count]) =>
      JSON.parse(localStorage.getItem(key) || '[]').length === count, [historyKey, count]);
    const start = () => page.getByRole('button', { name: "Let's play" }).click();
    const arcade = page.getByRole('heading', { name: /Arcade complete!/ });
    await page.getByRole('combobox', { name: 'Rounds' }).selectOption('2');
    await start();
    await solve(page);
    await quit(page);
    await waitForSessions(0);
    await start();
    await solve(page);
    await solve(page);
    await arcade.waitFor();
    await waitForSessions(1);
    await page.getByRole('button', { name: 'Pick another game' }).click();
    await page.getByText('Practice', { exact: true }).click();
    await page.getByRole('button', { name: 'See all' }).click();
    await page.locator('.game-shelf label[data-game=missing]').click();
    await start();
    await solveMissingNumber(page);
    await solveMissingNumber(page);
    await quit(page);
    await waitForSessions(2);
    await page.goto(`${home}?game=quicksum`);
    await quit(page);
    await waitForSessions(2);
    await page.goto(`${home}?game=quicksum`);
    const releaseHistory = await page.evaluateHandle((key) => new Promise((acquired) => {
      void navigator.locks.request(key, () => new Promise((release) => acquired(release)));
    }), historyKey);
    await solve(page);
    const quitButton = page.getByRole('button', { name: 'Quit', exact: true });
    await quitButton.click();
    await page.getByRole('button', { name: 'Quit game', exact: true }).click();
    await page.locator('button.quit-game:disabled').waitFor({ timeout: 1500 });
    await releaseHistory.evaluate((release) => { release(); });
    await page.locator('.training-home').waitFor();
    await waitForSessions(3);
    await page.getByRole('heading', { name: 'Most played' }).waitFor();
    assert.equal(await page.locator('.game-shelf-tiles label').nth(1).getAttribute('data-game'), 'missing');

    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({
      current: 'a'.repeat(32),
      players: [
        { id: 'a'.repeat(32), name: 'Ada', look: 0, existing: true },
        { id: 'b'.repeat(32), name: 'Bo', look: 1, existing: false },
      ],
    })), rosterKey);
    await page.reload();
    assert.equal(await (await flightToggle(page)).isChecked(), false, 'Ada does not inherit guest flight or history');
    await page.getByRole('checkbox', { name: 'Most played' }).check();
    await page.getByRole('heading', { name: 'Pick a game' }).waitFor();
    await page.keyboard.press('Escape');
    async function switchTo(name) {
      await page.locator('#player-toggle').click();
      await page.getByRole('list', { name: 'Players' }).getByRole('button', { name, exact: true }).click();
    }
    await switchTo('Bo');
    assert.equal(await (await flightToggle(page)).isChecked(), false);
    await page.keyboard.press('Escape');
    await switchTo('Ada');
    assert.equal(await (await flightToggle(page)).isChecked(), true);
    await page.reload();
    assert.equal(await (await flightToggle(page)).isChecked(), true);
  } finally {
    await page.close();
  }
};
