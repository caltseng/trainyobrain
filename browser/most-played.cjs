const assert = require('node:assert/strict');
const path = require('node:path');
const { openCustomize, closeCustomize, customize } = require('./customize.cjs');
const { gameCatalog, gameIds } = require('../src/arcade-stats.ts');
const { arrayMultiplyPlayHistoryKey, mostPlayedFlightKey } = require('../src/players.ts');

const order = ['quicksum', ...gameIds.filter((id) => id !== 'quicksum')];
const first = (...games) => [...games, ...order.filter((id) => !games.includes(id))];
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

async function openSettings(page) {
  await menu(page).click();
  await page.getByRole('button', { name: 'Parent settings', exact: true }).click();
  await page.getByRole('dialog', { name: 'Parent settings', exact: true }).waitFor();
}

async function closeSettings(page) {
  await page.getByRole('dialog', { name: 'Parent settings', exact: true }).getByRole('button', { name: 'Close', exact: true }).click();
}

async function flightToggle(page) {
  await openSettings(page);
  return page.getByRole('checkbox', { name: 'Most played' });
}

async function checkMixedRow(browser, home, screenshots) {
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 720, 1]]) {
    const phone = width < 721;
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, hasTouch: phone, reducedMotion: 'reduce' });
    try {
      await page.goto(home);
      const player = page.locator('#player-toggle');
      async function add(name, grade) {
        await player.click();
        const panel = page.getByRole('dialog', { name: 'Players' });
        const addTrigger = panel.getByRole('button', { name: 'Add a player', exact: true });
        if (await addTrigger.count()) await addTrigger.click();
        await panel.getByRole('textbox', { name: 'Player name' }).fill(name);
        await panel.getByRole('combobox', { name: 'Grade' }).selectOption(grade);
        await panel.getByRole('button', { name: 'Add player', exact: true }).click();
        await panel.waitFor({ state: 'hidden' });
      }
      await add('Ada', 'Second Grade');
      assert.match(await player.innerText(), /Ada\s+Second Grade/);
      const mixed = page.locator('.game-shelf-tiles');
      const ids = (section) => section.locator('label').evaluateAll((tiles) => tiles.map((tile) => tile.dataset.game));
      const defaults = first('quicksum', 'grid', 'wordmix', 'bonds');
      const last = mixed.getByText('Last played', { exact: true });
      assert.deepEqual(await ids(mixed), defaults);
      assert.equal(await last.count(), 0);
      assert.equal(await mixed.getByText('Suggested', { exact: true }).count(), 4);
      await mixed.locator('label[data-game=grid]').click();
      assert.equal(await last.count(), 0);
      const settings = await openCustomize(page);
      const level = settings.getByRole('combobox', { name: 'Difficulty' });
      assert.equal(await level.inputValue(), 'hard');
      await level.selectOption('easy');
      await closeCustomize(page);
      const start = () => page.getByRole('button', { name: "Let's play" }).click();
      await mixed.locator('label[data-game=quicksum]').click();
      await customize(page, (dialog) => dialog.getByRole('radio', { name: 'Practice' }).locator('..').click());
      await start();
      await solve(page);
      await quit(page);
      await last.waitFor();
      assert.deepEqual(await ids(mixed), defaults);
      const tiles = await mixed.locator('label').all();
      const boxes = await Promise.all(tiles.map((tile) => tile.boundingBox()));
      assert(boxes.every((box) => box && box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await page.locator('.training-home').screenshot({ path: path.join(screenshots, `grade-after-${width}.png`) });
      if (width === 320) {
        await mixed.locator('label[data-game=missing]').click();
        await customize(page, async (dialog) => {
          await dialog.getByRole('radio', { name: 'Arcade' }).locator('..').click();
          await dialog.getByRole('combobox', { name: 'Rounds' }).selectOption('1');
        });
        await start();
        await solveMissingNumber(page);
        await page.getByRole('button', { name: 'Pick another game' }).click();
        assert.deepEqual(await ids(mixed), first('missing', 'quicksum', 'grid', 'wordmix', 'bonds'));
        await add('Bo', 'Pre-K');
        assert.deepEqual(await ids(mixed), first('missing', 'firstletter', 'frame', 'bonds'));
        assert.equal(await last.count(), 0);
        await player.click();
        await page.getByRole('button', { name: 'Ada Second Grade', exact: true }).click();
        await player.filter({ hasText: 'Ada' }).waitFor();
        await page.evaluate(({ rosterKey, mostPlayedFlightKey, historyKey }) => {
          const { current } = JSON.parse(localStorage.getItem(rosterKey));
          const key = (name) => name.replace('trainyobrain.', `trainyobrain.player.${current}.`);
          localStorage.setItem(key(mostPlayedFlightKey), 'on');
          const history = JSON.parse(localStorage.getItem(key(historyKey)));
          localStorage.setItem(key(historyKey), JSON.stringify([...history,
            { game: 'frame', date: history[0].date - 1 },
            { game: 'frame', date: history[0].date - 2 },
          ]));
        }, { rosterKey, mostPlayedFlightKey, historyKey });
        await page.reload();
        await last.waitFor();
        assert.deepEqual(await ids(mixed), first('missing', 'quicksum', 'grid', 'wordmix', 'bonds', 'frame'));
        await openSettings(page);
        const previews = page.getByRole('checkbox', { name: 'Animated game previews' });
        const mostPlayed = page.getByRole('checkbox', { name: 'Most played' });
        const sound = page.getByRole('checkbox', { name: 'Game sounds' });
        const category = page.getByRole('combobox', { name: 'Preferred lobby category' });
        assert(await mostPlayed.isChecked());
        await mostPlayed.uncheck();
        await previews.uncheck();
        await sound.uncheck();
        await category.selectOption('Numbers');
        await closeSettings(page);
        await last.waitFor();
        await player.click();
        await page.getByRole('button', { name: 'Bo Pre-K', exact: true }).click();
        await openSettings(page);
        assert(await previews.isChecked());
        assert(await sound.isChecked());
        assert.equal(await mostPlayed.isChecked(), false, 'a grade profile opts in independently');
        await mostPlayed.check();
        assert.equal(await category.inputValue(), 'All');
        await closeSettings(page);
        await player.click();
        await page.getByRole('button', { name: 'Ada Second Grade', exact: true }).click();
        await openSettings(page);
        assert.equal(await previews.isChecked(), false);
        assert.equal(await sound.isChecked(), false);
        assert.equal(await mostPlayed.isChecked(), false);
        assert.equal(await category.inputValue(), 'Numbers');
        await closeSettings(page);
        assert.deepEqual(await ids(mixed), first('missing', 'quicksum', 'grid', 'bonds')
          .filter((id) => !['wordmix', 'firstletter', 'picturepick'].includes(id)));
        await mixed.locator('label[data-game=grid]').click();
        await openCustomize(page);
        assert.equal(await level.inputValue(), 'easy');
      }
    } finally {
      await page.close();
    }
  }
}

module.exports = async function checkMostPlayed(browser, base, screenshots) {
  const home = new URL('./', `${base.replace(/\/$/, '')}/`).href;
  await checkMixedRow(browser, home, screenshots);
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 720, 1]]) {
    const phone = width < 721;
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, hasTouch: phone, reducedMotion: 'reduce' });
    try {
      await page.goto(home);
      const shelf = page.getByRole('group', { name: 'Choose a game' });
      const names = () => shelf.getByRole('radio').evaluateAll((radios) => radios.map((radio) => radio.parentElement.dataset.game));
      await shelf.getByRole('radio', { name: 'Quicksum' }).waitFor();
      const fits = async () => {
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        for (const tile of await shelf.locator('label').all()) {
          const box = await tile.boundingBox();
          assert(box && box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width);
        }
      };
      assert.deepEqual(await names(), order);
      await fits();
      await page.locator('.training-home').screenshot({ path: path.join(screenshots, `picker-after-${width}.png`) });
      assert.equal(await (await flightToggle(page)).isChecked(), true);
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), mostPlayedFlightKey), null);
      if (width === 390) {
        await page.locator('.settings-page').screenshot({ path: path.join(screenshots, 'feature-flights-390.png') });
      }
      await closeSettings(page);
      await shelf.getByRole('heading', { name: 'Pick a game' }).waitFor();
      assert.deepEqual(await names(), order);

      const selected = 'multiply';
      const personalized = first(selected);
      await page.evaluate(({ key, game }) => {
        localStorage.setItem(key, JSON.stringify(Array.from({ length: 3 }, (_, index) => ({ game, date: Date.now() - index }))));
      }, { key: arrayMultiplyPlayHistoryKey, game: selected });
      await page.reload();
      const label = shelf.locator(`label[data-game="${selected}"]`);
      await (phone ? label.tap() : label.click());
      await customize(page, (dialog) => dialog.getByRole('combobox', { name: 'Rounds' }).selectOption('2'));
      assert.equal(await page.locator('.game-hero').getAttribute('data-game'), selected);
      await shelf.getByRole('heading', { name: 'Most played' }).waitFor();
      assert.deepEqual(await names(), personalized);
      await page.locator('.training-home').screenshot({ path: path.join(screenshots, `most-played-${width}.png`) });

      await (await flightToggle(page)).uncheck();
      await closeSettings(page);
      await shelf.getByRole('heading', { name: 'Pick a game' }).waitFor();
      assert.deepEqual(await names(), order);
      await label.click();
      const dialog = await openCustomize(page);
      assert.equal(await dialog.getByRole('combobox', { name: 'Rounds' }).inputValue(), '2');
      await closeCustomize(page, 'Cancel');
      await page.reload();
      assert.equal(await (await flightToggle(page)).isChecked(), false);
      await closeSettings(page);
      await shelf.getByRole('heading', { name: 'Pick a game' }).waitFor();
      assert.deepEqual(await names(), order);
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
    await customize(page, (dialog) => dialog.getByRole('combobox', { name: 'Rounds' }).selectOption('2'));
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
    await customize(page, (dialog) => dialog.getByRole('radio', { name: 'Practice' }).locator('..').click());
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
    await page.getByRole('heading', { name: 'Pick a game' }).waitFor();
    const adaToggle = await flightToggle(page);
    assert.equal(await adaToggle.isChecked(), true);
    await adaToggle.uncheck();
    await closeSettings(page);
    async function switchTo(name) {
      const player = page.locator('#player-toggle');
      await player.click();
      await page.getByRole('list', { name: 'Players' }).getByRole('button', { name, exact: true }).click();
      await player.filter({ hasText: name }).waitFor();
    }
    await switchTo('Bo');
    assert.equal(await (await flightToggle(page)).isChecked(), true);
    await closeSettings(page);
    await switchTo('Ada');
    assert.equal(await (await flightToggle(page)).isChecked(), false);
    await page.reload();
    await openSettings(page);
    assert.equal(await page.getByRole('checkbox', { name: 'Most played' }).isChecked(), false);
  } finally {
    await page.close();
  }
};
