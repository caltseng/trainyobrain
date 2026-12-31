const assert = require('node:assert/strict');
const path = require('node:path');

const dismissalKey = 'trainyobrain.first-visit.v1';
const playersKey = 'trainyobrain.players.v1';

async function guestState(page) {
  await page.locator('#training-lobby').waitFor();
  return page.evaluate(() => ({
    lobby: document.querySelector('.training-home').textContent,
    game: document.querySelector('input[name="game"]:checked')?.parentElement.dataset.game,
    local: { ...localStorage },
    session: { ...sessionStorage },
    url: location.href,
  }));
}

async function assertShelfNamesWrapBetweenWords(page, context, { enlarged = false } = {}) {
  const problems = await page.locator('.game-shelf-tiles > label').evaluateAll((tiles, enlarged) => tiles.flatMap((tile) => {
    const name = tile.querySelector('.shelf-name').firstChild;
    const gap = parseFloat(getComputedStyle(tile.parentElement).columnGap);
    const box = tile.getBoundingClientRect();
    const range = document.createRange();
    const found = [];
    for (const match of name.textContent.matchAll(/\S+/g)) {
      range.setStart(name, match.index);
      range.setEnd(name, match.index + match[0].length);
      const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
      const word = range.getBoundingClientRect();
      if (!enlarged && lines.size !== 1) found.push(`${match[0]} splits across lines`);
      if (word.left < box.left - gap / 2 || word.right > box.right + gap / 2) found.push(`${match[0]} reaches the next tile`);
    }
    return found;
  }), enlarged);
  assert.deepEqual(problems, [], enlarged ? `enlarged game names stay off neighboring tiles at ${context}` : `game names wrap only between words at ${context}`);
}

module.exports = async function checkFirstVisit(browser, home, screenshots) {
  const welcome = (page) => page.locator('#first-visit-heading')
    .and(page.getByRole('heading', { name: 'Better, Faster, Smarter', exact: true }));
  const form = (page) => page.locator('.first-visit-form');
  const name = (page) => page.getByRole('textbox', { name: 'Player name (optional)' });
  const grade = (page) => page.getByRole('combobox', { name: 'Grade (optional)' });
  const pick = (page, label) => form(page).getByRole('button', { name: label });
  const skip = (page) => pick(page, 'Skip for now');
  const play = (page) => pick(page, "Let's play");
  const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), playersKey);

  for (const [width, height, scale] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 740, 1]]) {
    const phone = width < 500;
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor: scale, hasTouch: phone, isMobile: phone,
    });
    try {
      await page.goto(home);
      await welcome(page).waitFor();
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
      const heading = await welcome(page).evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getClientRects().length === 1 && element.scrollWidth <= element.clientWidth;
      });
      assert(heading, `headline fits on one line at ${width}px`);
      const names = await form(page).getByRole('group', { name: 'Suggested nicknames' }).getByRole('button').all();
      const boxes = await Promise.all(names.map((button) => button.boundingBox()));
      assert.equal(boxes.length, 3);
      assert(boxes.every((box) => box.y === boxes[0].y && box.height >= 44), `nicknames share one touch-friendly row at ${width}px`);
      assert.equal(await form(page).locator('button[aria-pressed=true]').count(), 0);
      await page.screenshot({ path: path.join(screenshots, `first-visit-${width}.png`) });
      if (phone) {
        assert.equal(await name(page).evaluate((input) => input !== document.activeElement), true, 'do not autofocus the soft keyboard');
        await page.keyboard.press('Tab');
        assert(await name(page).evaluate((input) => input === document.activeElement && input.matches(':focus-visible')));
        await page.keyboard.press('Tab');
        assert(await names[0].evaluate((button) => button === document.activeElement));
        await page.keyboard.press('Enter');
        assert(await name(page).evaluate((input) => input === document.activeElement));
        assert.equal(await name(page).inputValue(), 'Brainy');
        await page.keyboard.press('End');
        await page.keyboard.type(' Jr');
        assert.equal(await name(page).inputValue(), 'Brainy Jr');
        await page.setViewportSize({ width, height: 360 });
        assert(await name(page).evaluate((input) => input === document.activeElement));
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
        await page.setViewportSize({ width, height });
      }
      await skip(page).click();
      const lobby = page.locator('#training-lobby:focus')
        .and(page.getByRole('heading', { name: 'Better, Faster, Smarter', exact: true }));
      await lobby.waitFor();
      assert(await lobby.evaluate((element) =>
        element.getBoundingClientRect().height <= parseFloat(getComputedStyle(element).lineHeight) + 1 &&
        element.scrollWidth <= element.clientWidth &&
        document.documentElement.scrollWidth <= document.documentElement.clientWidth
      ), `lobby tagline fits on one line without horizontal overflow at ${width}px`);
      await page.mouse.click(1, 1);
      await assertShelfNamesWrapBetweenWords(page, `${width}px`);
      await page.screenshot({ path: path.join(screenshots, `standard-lobby-${width}.png`) });
      if (width === 320) {
        await page.getByRole('button', { name: 'Menu', exact: true }).click();
        await page.getByRole('link', { name: 'Stats', exact: true }).click();
        await page.getByRole('heading', { name: 'My progress', exact: true }).waitFor();
        await page.goBack();
        await page.locator('#training-lobby').waitFor();
        await assertShelfNamesWrapBetweenWords(page, `${width}px after Stats`);
      }
    } finally {
      await page.close();
    }
  }

  for (const width of [320, 720]) {
    const enlarged = await browser.newPage({ viewport: { width, height: 900 } });
    try {
      await enlarged.goto(home);
      await welcome(enlarged).waitFor();
      await enlarged.addStyleTag({ content: 'html { font-size: 200%; }' });
      assert(await welcome(enlarged).evaluate((element) => {
        const root = document.documentElement;
        const heading = element.getBoundingClientRect();
        const form = document.querySelector('.first-visit-form').getBoundingClientRect();
        return root.scrollWidth <= root.clientWidth && element.scrollWidth <= element.clientWidth &&
          (heading.right <= form.left || heading.bottom <= form.top);
      }), `enlarged headline fits without overlapping the form at ${width}px`);
    } finally {
      await enlarged.close();
    }
  }

  for (const width of [320, 390]) {
    const enlarged = await browser.newPage({ viewport: { width, height: 900 } });
    try {
      await enlarged.goto(home);
      await skip(enlarged).click();
      await enlarged.locator('#training-lobby').waitFor();
      await enlarged.addStyleTag({ content: 'html { font-size: 200%; }' });
      await enlarged.mouse.click(1, 1);
      await assertShelfNamesWrapBetweenWords(enlarged, `${width}px`, { enlarged: true });
      assert(await enlarged.locator('.game-shelf-tiles').evaluate((tiles) => {
        const box = tiles.getBoundingClientRect();
        const spill = parseFloat(getComputedStyle(tiles).columnGap) / 2 + 0.5;
        return [...tiles.querySelectorAll('*')].every((element) => {
          const rect = element.getBoundingClientRect();
          return (rect.width === 0 && rect.height === 0) || (rect.left >= box.left - spill && rect.right <= box.right + spill);
        });
      }), `the enlarged game shelf adds no horizontal overflow at ${width}px`);
    } finally {
      await enlarged.close();
    }
  }

  const outcomes = [];
  for (const action of ['blank', 'whitespace', 'skip']) {
    const page = await browser.newPage();
    try {
      await page.goto(home);
      if (action === 'skip') {
        await name(page).fill('Discard me');
        await grade(page).selectOption('First Grade');
        await pick(page, 'blue moon').click();
        await skip(page).click();
      } else {
        if (action === 'whitespace') await name(page).fill('   ');
        await play(page).click();
      }
      const initial = await guestState(page);
      assert.deepEqual(initial.local, { [dismissalKey]: 'done' });
      assert.equal(initial.game, 'quicksum');
      assert.equal(initial.url, home);
      await page.reload();
      const reloaded = await guestState(page);
      assert.deepEqual(reloaded, initial);
      outcomes.push(reloaded);
    } finally {
      await page.close();
    }
  }
  assert.deepEqual(outcomes[0], outcomes[2], 'blank submission matches skip');
  assert.deepEqual(outcomes[1], outcomes[2], 'whitespace submission matches skip');

  for (const input of [
    { nickname: 'Brainy', expectedName: 'Brainy', expectedLook: 0 },
    { level: 'Pre-K', expectedName: 'Player', expectedLook: 0, game: 'Missing Number' },
    { color: 'coral star', expectedName: 'Player', expectedLook: 0 },
    { nickname: 'Sparky', level: 'First Grade', color: 'blue moon', expectedName: 'Sparky', expectedLook: 1, game: 'Number Bonds' },
    { level: 'Kindergarten', expectedName: 'Player', expectedLook: 0, game: 'First Letter' },
    { level: 'Adult', expectedName: 'Player', expectedLook: 0, game: 'GridSum' },
  ]) {
    const page = await browser.newPage();
    try {
      await page.goto(home);
      if (input.nickname) await pick(page, input.nickname).click();
      if (input.level) await grade(page).selectOption(input.level);
      if (input.color) {
        await pick(page, input.color).click();
        assert.equal(await pick(page, input.color).getAttribute('aria-pressed'), 'true');
        const look = (locator) => locator.locator('svg > path').nth(1).getAttribute('fill');
        assert.equal(await look(page.locator('.first-visit-art')), await look(pick(page, input.color)));
      }
      await play(page).click();
      await page.locator('#training-lobby').waitFor();
      const roster = await saved(page);
      assert.equal(roster.players.length, 1);
      const [{ id, name: playerName, look, grade: playerGrade }] = roster.players;
      assert.equal(roster.current, id);
      assert.equal(playerName, input.expectedName);
      assert.equal(look, input.expectedLook);
      assert.equal(playerGrade, input.level);
      assert.equal(page.url(), home);
      await page.reload();
      await page.locator('#training-lobby').waitFor();
      assert.deepEqual(await saved(page), roster);
      if (input.game) assert(await page.getByRole('radio', { name: input.game, exact: true }).isChecked());
      if (input.level === 'Kindergarten') {
        const maximum = page.getByRole('combobox', { name: 'Max number', exact: true });
        const direct = `${home}?game=array-multiply`;
        await page.goto(direct);
        assert.equal(await maximum.inputValue(), '5');
        await page.getByRole('button', { name: 'Start', exact: true }).click();
        await page.getByRole('group', { name: 'First factor' }).waitFor();
        await page.goto(home);
        await page.locator('.player-toggle').click();
        const panel = page.locator('.player-panel');
        await panel.getByRole('button', { name: 'Edit Player', exact: true }).click();
        const edit = panel.locator('.player-edit');
        await edit.getByRole('combobox', { name: 'Grade', exact: true }).selectOption('Adult');
        await edit.getByRole('button', { name: 'Save', exact: true }).click();
        await panel.getByText('Profile saved.', { exact: true }).waitFor();
        await page.keyboard.press('Escape');
        assert(await page.getByRole('radio', { name: 'GridSum', exact: true }).isChecked());
        await page.goto(direct);
        assert.equal(await maximum.inputValue(), '12');
        await page.goto(home);
        const multiply = page.getByRole('radio', { name: 'Array Multiply', exact: true });
        await multiply.locator('..').click();
        await page.locator('.player-toggle').click();
        await panel.getByRole('button', { name: 'Edit Player', exact: true }).click();
        await edit.getByRole('combobox', { name: 'Grade', exact: true }).selectOption('');
        await edit.getByRole('button', { name: 'Save', exact: true }).click();
        await panel.getByText('Profile saved.', { exact: true }).waitFor();
        await page.keyboard.press('Escape');
        assert(await multiply.isChecked());
      }
      if (input.level === 'Adult') {
        const multiply = page.getByRole('radio', { name: 'Array Multiply', exact: true });
        const maximum = page.getByRole('combobox', { name: 'Max number', exact: true });
        await multiply.locator('..').click();
        await page.getByRole('button', { name: 'Customize', exact: true }).click();
        assert.equal(await maximum.inputValue(), '12');
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        assert(await page.getByRole('radio', { name: 'First Letter', exact: true }).isVisible());
        await page.goto(`${home}?game=array-multiply`);
        assert.equal(await maximum.inputValue(), '12');
        await maximum.selectOption('9');
        await page.getByRole('button', { name: 'Start', exact: true }).click();
        await page.reload();
        assert.equal(await maximum.inputValue(), '9');
      }
    } finally {
      await page.close();
    }
  }

  const returningContext = await browser.newContext();
  try {
    const page = await returningContext.newPage();
    await page.goto(`${home}?game=quicksum`);
    await page.locator('.play-area').waitFor();
    assert.equal(await welcome(page).count(), 0);
    await page.goto(`${home}?view=stats`);
    await page.getByRole('heading', { name: 'My progress', exact: true }).waitFor();
    assert.equal(await welcome(page).count(), 0);
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), dismissalKey), null);
    const id = 'a'.repeat(32);
    const roster = { players: [{ id, name: 'Returning player', look: 2, grade: 'Kindergarten', existing: false }], current: id };
    await page.evaluate(([key, value]) => localStorage.setItem(key, JSON.stringify(value)), [playersKey, roster]);
    const returning = await returningContext.newPage();
    await returning.goto(home);
    await returning.locator('#training-lobby').waitFor();
    assert.equal(await welcome(returning).count(), 0);
    assert.deepEqual(await saved(returning), roster);
    assert.equal(await returning.getByRole('button', { name: /Returning player/ }).count(), 1);
  } finally {
    await returningContext.close();
  }

  const guest = await browser.newPage();
  try {
    const flightKey = 'trainyobrain.most-played-flight.v1';
    await guest.goto(home);
    await welcome(guest).waitFor();
    await name(guest).fill('Draft');
    await guest.evaluate((key) => localStorage.setItem(key, 'on'), flightKey);
    await play(guest).click();
    assert.deepEqual((await guestState(guest)).local, { [dismissalKey]: 'done', [flightKey]: 'on' });
    await guest.evaluate((key) => localStorage.removeItem(key), dismissalKey);
    await guest.reload();
    assert.deepEqual((await guestState(guest)).local, { [flightKey]: 'on' });
  } finally {
    await guest.close();
  }

  for (const key of [
    'trainyobrain.play-history.v1',
    'trainyobrain.first-letter-play-history.v1',
    'trainyobrain.array-multiply-play-history.v1',
  ]) {
    const returningGuest = await browser.newPage();
    try {
      await returningGuest.addInitScript((historyKey) => localStorage.setItem(historyKey, '{}'), key);
      await returningGuest.goto(home);
      assert.deepEqual((await guestState(returningGuest)).local, { [key]: '{}' });
    } finally {
      await returningGuest.close();
    }
  }
};

module.exports.dismissalKey = dismissalKey;
