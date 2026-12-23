const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const createServer = require('./server.cjs');
const { findCombination } = require('../src/board.ts');
const { findGroup } = require('../src/game.ts');
const { findBonds } = require('../src/number-bonds.ts');

const lockInCopy = 'Find 10s to lock in';

async function assertFits(page) {
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    'page overflows horizontally',
  );
}

async function assertSumSpace(board, size) {
  const notes = board.getByRole('textbox');
  assert.equal(await notes.count(), size * 2);
  assert(
    await notes.evaluateAll((elements) =>
      elements.every((element) => parseFloat(getComputedStyle(element).fontSize) >= 16),
    ),
    'scratch inputs need at least 16px text to avoid iOS focus zoom',
  );
  for (let index = 0; index < size; index++) {
    const rightTile = await board.locator(`[data-tile="${index * size + size - 1}"]`).boundingBox();
    const bottomTile = await board.locator(`[data-tile="${size * (size - 1) + index}"]`).boundingBox();
    const row = board.getByRole('textbox', { name: `Row ${index + 1} sum`, exact: true });
    const column = board.getByRole('textbox', { name: `Column ${index + 1} sum`, exact: true });
    assert.equal(await row.inputValue(), '');
    assert.equal(await column.inputValue(), '');
    const rowBox = await row.boundingBox();
    const columnBox = await column.boundingBox();
    assert(rowBox.x >= rightTile.x + rightTile.width && rowBox.y >= rightTile.y);
    assert(rowBox.y + rowBox.height <= rightTile.y + rightTile.height + 1);
    assert(columnBox.y >= bottomTile.y + bottomTile.height);
    assert.equal(columnBox.x, bottomTile.x);
    assert.equal(columnBox.width, bottomTile.width);
  }
}

function playPosition(page, selector) {
  return page.evaluate((selector) => {
    const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
    return { x, y, width, height, scrollX, scrollY };
  }, selector);
}

async function play(page, screenshots) {
  const board = page.getByRole('group', { name: 'Number board' });
  const tile = (index) => board.locator(`[data-tile="${index}"]`);
  const initial = await board.getByRole('button').allTextContents();
  assert.equal(initial.length, 16);
  assert.equal(await board.locator('[data-color]').count(), 0, 'uncompleted tiles must be neutral');
  assert.equal(
    new Set(
      await board
        .getByRole('button')
        .evaluateAll((tiles) => tiles.map((tile) => getComputedStyle(tile).backgroundColor)),
    ).size,
    1,
  );
  const stale = await page.context().newPage();
  await stale.goto(page.url());
  await stale.getByText(lockInCopy, { exact: true }).waitFor();
  await page.bringToFront();
  const timer = page.getByRole('timer');
  assert.equal(await timer.textContent(), '0:00', 'practice shows the clock before the first move');
  await tile(0).focus();
  await page.keyboard.press('ArrowRight');
  assert(await tile(1).evaluate((element) => element === document.activeElement));
  await page.keyboard.press('Space');
  assert.equal(await tile(1).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.equation strong').textContent(), initial[1]);
  await page.clock.runFor(1100);
  await timer.filter({ hasNotText: /^0:00$/ }).waitFor();
  await page.getByRole('button', { name: 'Clear' }).click();
  assert.equal(await tile(1).getAttribute('aria-pressed'), 'false');

  const values = initial.map(Number);
  const first = values.findIndex((value, i) => values.some((other, j) => j > i && value + other > 10));
  const second = values.findIndex((value, i) => i > first && value + values[first] > 10);
  assert(first >= 0 && second >= 0, 'test board must have an over-target pair');
  await tile(first).click();
  await tile(second).click();
  assert.equal(
    await page.locator('.equation').innerText(),
    `${values[first]} + ${values[second]}`,
    'unfinished selections show the addends without their sum',
  );
  await tile(second).click();
  assert.equal(await tile(second).getAttribute('aria-pressed'), 'false');

  const rowSum = board.getByRole('textbox', { name: 'Row 1 sum', exact: true });
  const columnSum = board.getByRole('textbox', { name: 'Column 1 sum', exact: true });
  await rowSum.fill('24');
  await columnSum.fill('28');
  await page.getByRole('button', { name: 'Hint' }).click();
  const hinted = board.locator('[data-hinted=true]');
  const hint = await hinted.evaluateAll((elements) => elements.map((element) => Number(element.dataset.tile)));
  assert.equal(
    hint.reduce((total, index) => total + Number(initial[index]), 0),
    10,
  );
  const survivor = initial.findIndex((_, index) => !hint.includes(index));
  const before = await tile(survivor).boundingBox();
  for (const index of hint) await tile(index).click();
  await page.clock.runFor(500);
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
  assert.equal(await board.locator('.tile.used:disabled').count(), hint.length);
  for (const index of hint) {
    const used = board.getByRole('button', { name: `${initial[index]}, used in group 1`, exact: true });
    assert(await used.isDisabled());
    assert.equal(await used.locator('small').textContent(), 'G1');
    assert.equal(await used.getAttribute('data-color'), '0');
    assert.equal(
      await used.evaluate((element) => getComputedStyle(element).backgroundColor),
      await page.locator('.completed-group').evaluate((element) => getComputedStyle(element).backgroundColor),
    );
    assert.notEqual(
      await used.evaluate((element) => getComputedStyle(element).color),
      await tile(survivor).evaluate((element) => getComputedStyle(element).color),
      'used numbers should be subdued',
    );
  }
  assert.deepEqual(await tile(survivor).boundingBox(), before, 'a remaining tile moved');
  assert.equal(
    await page.locator('.completed-group strong').textContent(),
    `${hint.map((index) => initial[index]).join(' + ')} = 10`,
  );
  assert.equal(await page.getByLabel('Grouped total').count(), 0);
  assert.equal(await page.getByText('banked', { exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Undo' }).click();
  assert.deepEqual(await board.getByRole('button').allTextContents(), initial);
  assert.equal(await board.locator('[data-color]').count(), 0, 'undo must remove group colors');

  const remaining = initial.map(Number);
  let groups = 0;
  for (let group; (group = findGroup(remaining, 10)); groups++) {
    for (const index of group) {
      const focused = () => tile(index).evaluate((element) => element === document.activeElement);
      for (let step = 0; step < remaining.length && !(await focused()); step++) {
        await page.keyboard.press('ArrowRight');
      }
      assert(await focused(), `tile ${index} is unreachable by keyboard`);
      await page.keyboard.press('Space');
      remaining[index] = null;
    }
    if (groups === 1) {
      await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
      await page.screenshot({ path: path.join(screenshots, 'after-groups-1440.png'), fullPage: true });
    }
  }
  const leftover = remaining.reduce((total, value) => total + (value ?? 0), 0);
  const final = page.getByRole('textbox', { name: 'Your total', exact: true });
  assert(
    await board.locator('button[tabindex="0"]').evaluate((element) => element === document.activeElement),
    'keyboard grouping should leave focus on an unused tile, not the total entry',
  );
  assert.equal(await final.inputValue(), '');
  assert.equal(await page.getByText('Add the leftover tiles', { exact: true }).count(), 0);
  assert.equal(await page.getByText('Tiles left', { exact: true }).count(), 0);
  assert.equal(await page.locator('.equation strong').textContent(), 'What is the grand total?');
  assert.equal(await board.locator('.tile').count(), initial.length, 'all original numbers remain visible');
  assert.equal(await rowSum.inputValue(), '24', 'row notes survive grouping and undo');
  assert.equal(await columnSum.inputValue(), '28', 'column notes are available while adding the grand total');
  await final.fill(String(groups * 10 + leftover + 1));
  await final.press('Enter');
  await page.getByText('Not quite. Try adding again.').waitFor();
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
  await page.screenshot({ path: path.join(screenshots, 'after-total-1440.png'), fullPage: true });
  await final.fill(String(groups * 10 + leftover));
  await final.press('Enter');
  await page.getByText(/Board solved in \d+:\d{2}.*Personal best.*Final answer took/).waitFor();
  assert.equal(await page.locator('.confetti').count(), 1);
  assert.equal(await page.locator('.completed-group').count(), groups);
  await page.clock.runFor(900);
  await page.getByText(lockInCopy, { exact: true }).waitFor();
  assert.equal(await rowSum.inputValue(), '');
  assert.equal(await columnSum.inputValue(), '');
  assert.equal(await page.locator('.completed-group').count(), 0, 'correct total automatically starts a new board');
  assert.equal(await timer.textContent(), '0:00', 'celebration does not start the new board clock');
  assert(await board.locator('button[tabindex="0"]').evaluate((element) => element === document.activeElement));

  await stale.getByRole('button', { name: 'New game' }).click();
  await stale.getByText('Game settings', { exact: true }).click();
  await stale.getByLabel('Play style').selectOption('timed');
  await stale.getByLabel('Sound effects').check();
  await stale.close();
  await page.reload();
  await page.getByText('Game settings', { exact: true }).click();
  assert.equal(await page.getByLabel('Play style').inputValue(), 'timed');
  assert.equal(await page.getByLabel('Sound effects').isChecked(), true);
  await page.getByText(/Beat your best:/).waitFor();
  await page.getByText('My records', { exact: true }).click();
  assert.equal(
    await page.getByText('Boards solved', { exact: true }).locator('xpath=following-sibling::dd').textContent(),
    '1',
  );
  const best = page.getByText('Fastest grand-total answer', { exact: true }).locator('xpath=following-sibling::dd');
  assert.match(await best.textContent(), /^\d+\.\ds$/);
}

async function playTenFrame(page, touch, screenshots, width) {
  const games = page.getByRole('navigation', { name: 'Direct game links' });
  const tenFrame = games.getByRole('link', { name: 'Ten Frame' });
  if (touch) await tenFrame.tap();
  else await tenFrame.click();
  await page.getByRole('heading', { name: 'TrainYoBrain · Ten Frame', exact: true }).waitFor();
  assert.equal(await tenFrame.getAttribute('aria-current'), 'page');
  assert.equal(await page.locator('h1').count(), 1);
  const frame = page.locator('.dot-frame');
  const count = () => frame.locator('.frame-dot:not(.missing)').count();
  const answers = page.getByRole('group', { name: 'Number choices' });
  const choices = answers.getByRole('button');
  const status = page.locator('.frame-feedback');
  const choice = (number) => answers.getByRole('button', { name: String(number), exact: true });
  const key = (number) => (number === 10 ? 't' : String(number));
  for (const size of [10, 5]) {
    for (const mode of ['count', 'missing']) {
      await page.getByText('Game settings', { exact: true }).click();
      await page.getByLabel('Frame size').selectOption(String(size));
      await page.getByLabel('Question').selectOption(mode);
      await page.getByText('Game settings', { exact: true }).click();
      const start = page.getByRole('button', { name: 'Start', exact: true });
      if (touch) await start.tap();
      else {
        await start.focus();
        await page.keyboard.down('Enter');
        await page.keyboard.down('Enter');
        await page.keyboard.up('Enter');
      }
      assert.equal(await status.textContent(), '', 'holding Enter must not submit an answer');
      assert.equal(await frame.locator('.frame-cell').count(), size);
      assert.equal(
        await frame.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length),
        5,
      );
      assert.equal(
        await answers.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length),
        5,
      );
      assert.deepEqual(
        await choices.allTextContents(),
        Array.from({ length: size }, (_, i) => String(i + 1)),
      );
      const boxes = await choices.evaluateAll((elements) =>
        elements.map((element) => {
          const { x, y, width, height } = element.getBoundingClientRect();
          return { x, y, width, height };
        }),
      );
      assert(boxes.every((box) => box.width >= 44 && box.height >= 44));
      assert(boxes.slice(0, 5).every((box) => box.y === boxes[0].y));
      if (size === 10) assert(boxes.slice(5).every((box, index) => box.y > boxes[0].y && box.x === boxes[index].x));
      assert(
        boxes.every((box) => box.y + box.height <= page.viewportSize().height),
        'choices fit without scrolling',
      );
      assert(await choices.first().evaluate((element) => element.matches(':focus')));
      const initial = await count();
      assert(initial >= (mode === 'count' ? 1 : 0) && initial <= (mode === 'count' ? size : size - 1));
      assert.deepEqual(
        await frame
          .locator('.frame-cell')
          .evaluateAll((cells) => cells.map((cell) => Boolean(cell.querySelector('.frame-dot')))),
        Array.from({ length: size }, (_, index) => index < initial),
        'dots must fill top row first, from left to right',
      );
      await assertFits(page);
      await page.screenshot({
        path: path.join(screenshots, `after-frame-${size}-${mode}-${width}.png`),
        fullPage: true,
      });
      const correct = mode === 'missing' ? size - initial : initial;
      const wrong = (correct % size) + 1;
      const position = await playPosition(page, '.frame-choices');
      await page.keyboard.press('0');
      assert.equal(await status.textContent(), '', 'zero is not an answer shortcut');
      if (size === 5) {
        await page.keyboard.press('9');
        assert.equal(await status.textContent(), '', 'out-of-range shortcuts are ignored');
      }
      if (touch) await choice(wrong).tap();
      else await page.keyboard.press(key(wrong));
      assert.match(await status.textContent(), /Not quite/);
      assert.deepEqual(await playPosition(page, '.frame-choices'), position, 'wrong answer moved the choices');
      assert.equal(await count(), initial, 'wrong answers keep the same frame');
      if (touch) await choice(correct).tap();
      else await page.keyboard.down(key(correct));
      assert.match(await status.textContent(), new RegExp(`${initial} \\+ ${size - initial} = ${size}`));
      assert.deepEqual(await playPosition(page, '.frame-choices'), position, 'correct answer moved the choices');
      assert.equal(await frame.locator('.frame-dot.missing').count(), size - initial);
      assert.equal(await page.locator('.confetti').count(), 1);
      if (touch)
        assert.equal(
          await page.locator('.celebrate').evaluate((element) => getComputedStyle(element).animationName),
          'none',
        );
      await page.screenshot({
        path: path.join(screenshots, `after-frame-answer-${size}-${mode}-${width}.png`),
        fullPage: true,
      });
      assert.equal(await page.getByRole('button', { name: 'Next frame', exact: true }).count(), 0);
      await page.clock.runFor(900);
      assert.equal(await status.textContent(), '');
      assert.deepEqual(await playPosition(page, '.frame-choices'), position, 'next frame moved the choices');
      assert.notEqual(await count(), initial, 'correct answers automatically advance to a different count');
      assert(await choices.first().evaluate((element) => element.matches(':focus')));
      if (!touch) {
        await page.keyboard.down(key(correct));
        assert.equal(await status.textContent(), '', 'a held shortcut must not answer the next frame');
        await page.keyboard.up(key(correct));
      }
      const following = await count();
      const nextAnswer = mode === 'missing' ? size - following : following;
      await page.clock.runFor(200);
      if (touch) await choice(nextAnswer).tap();
      else await page.keyboard.press(key(nextAnswer));
      const record = page
        .getByText(`${size}-frame · ${mode === 'count' ? 'Count dots' : `Missing from ${size}`}`, { exact: true })
        .locator('xpath=following-sibling::dd');
      assert.equal(await record.textContent(), '0.2s', 'next answer timing excludes the celebration');
      await choices.first().dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'mouse' });
      await page.clock.runFor(900);
      await choices.first().dispatchEvent('click', { detail: 1 });
      assert.equal(await status.textContent(), '', 'a pointer press from the previous frame must not answer the next');
    }
  }
  const best = page.getByRole('region', { name: 'My best times' }).locator('dd');
  const recorded = await best.allTextContents();
  assert(recorded.every((value) => value === '0.2s'));
  await page.reload();
  await best.nth(1).waitFor();
  assert.deepEqual(await best.allTextContents(), recorded);
  await page.getByText('Game settings', { exact: true }).click();
  assert.equal(await page.getByLabel('Frame size').inputValue(), '5');
  assert.equal(await page.getByLabel('Question').inputValue(), 'missing');
  if (width === 320) {
    const viewport = page.viewportSize();
    await page.getByText('Game settings', { exact: true }).click();
    await page.getByRole('button', { name: 'Start', exact: true }).tap();
    await page.setViewportSize({ width, height: 200 });
    const correct = choice(5 - (await count()));
    await answers.evaluate((element) => {
      window.scrollTo(0, window.scrollY + element.getBoundingClientRect().bottom - innerHeight + 4);
    });
    const position = await playPosition(page, '.frame-choices');
    assert(position.scrollY > 0, 'short viewport needs a scrolled starting position');
    await correct.tap();
    assert(await answers.evaluate((element) => element.matches(':focus')));
    assert.deepEqual(await playPosition(page, '.frame-choices'), position, 'feedback focus scrolled the viewport');
    await answers.evaluate((element) => window.scrollBy(0, element.getBoundingClientRect().bottom + 4));
    assert((await choices.first().boundingBox()).y < 0, 'the first choice is above the viewport');
    const feedbackPosition = await playPosition(page, '.frame-choices');
    await page.clock.runFor(900);
    assert(await answers.evaluate((element) => element.matches(':focus')));
    assert.deepEqual(
      await playPosition(page, '.frame-choices'),
      feedbackPosition,
      'next-problem focus scrolled the viewport',
    );
    await page.setViewportSize(viewport);
  }
  await games.getByRole('link', { name: 'GridSum' }).click();
  await page.getByRole('heading', { name: 'TrainYoBrain · GridSum', exact: true }).waitFor();
}

async function playNumberBonds(page, touch, screenshots, width) {
  const link = page.getByRole('link', { name: 'Number Bonds', exact: true });
  await link.click();
  await page.getByRole('heading', { name: 'TrainYoBrain · Number Bonds', exact: true }).waitFor();
  assert.equal(await link.getAttribute('aria-current'), 'page');
  const board = page.getByRole('group', { name: 'Number bond tiles' });
  const tile = (index) => board.locator(`[data-tile="${index}"]`);
  const status = page.locator('.frame-feedback');
  const numbers = () =>
    board
      .getByRole('button')
      .allTextContents()
      .then((values) => values.map(Number));
  const pick = async (index) => {
    if (touch) await tile(index).tap();
    else {
      await tile(index).focus();
      await page.keyboard.press('Space');
    }
  };
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  let values = await numbers();
  assert.equal(values.length, 5);
  assert(values.every((value) => value >= 1 && value <= 20));
  assert.equal(findBonds(values).length, 1);
  assert.equal(await board.locator('[aria-pressed=true]').count(), 0);
  assert.equal(
    new Set(
      await board
        .getByRole('button')
        .evaluateAll((buttons) => buttons.map((button) => getComputedStyle(button).backgroundColor)),
    ).size,
    1,
    'no initial answer colors',
  );
  await tile(0).focus();
  await page.keyboard.press('ArrowDown');
  assert(await tile(3).evaluate((element) => element.matches(':focus')), 'Down must reach the next row');
  await page.keyboard.press('ArrowUp');
  assert(await tile(0).evaluate((element) => element.matches(':focus')), 'Up must return to the first row');
  await page.keyboard.press('ArrowRight');
  assert(await tile(1).evaluate((element) => element.matches(':focus-visible')), 'arrow focus must be visible');
  await page.screenshot({ path: path.join(screenshots, `number-bonds-${width}.png`), fullPage: true });
  await assertFits(page);
  const boxes = await board.getByRole('button').evaluateAll((buttons) =>
    buttons.map((button) => {
      const { x, y, width, height, bottom } = button.getBoundingClientRect();
      return { x, y, width, height, bottom };
    }),
  );
  assert.deepEqual(
    boxes.map(({ y }) => y),
    [boxes[0].y, boxes[0].y, boxes[0].y, boxes[3].y, boxes[3].y],
    'five tiles must be arranged in rows of three and two',
  );
  assert(boxes[3].y > boxes[0].y);
  assert.equal(boxes[3].x, boxes[0].x);
  assert.equal(boxes[4].x, boxes[1].x);
  assert(
    boxes.every((box) => box.width >= 44 && box.height >= 44 && box.bottom <= page.viewportSize().height),
    'tiles must fit and retain touch-sized targets',
  );
  const layout = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    scrollY,
    headerHeight: document.querySelector('header').getBoundingClientRect().height,
    boardHeight: document.querySelector('.bond-board').getBoundingClientRect().height,
  }));
  assert.equal(layout.scrollY, 0, 'starting a problem must keep the tiles in view');
  if (!touch) assert(layout.headerHeight <= layout.height * 0.15, 'desktop chrome must remain compact');
  console.log(`Number Bonds layout: ${JSON.stringify(layout)}`);

  await pick(0);
  await page.clock.runFor(200);
  await pick(0);
  assert.equal(await board.locator('[aria-pressed=true]').count(), 0);
  await page.clock.runFor(300);
  const bond = findBonds(values)[0];
  const order = [...bond].reverse();
  const position = await playPosition(page, '.bond-board');
  const nextButton = await playPosition(page, '.number-bonds .frame-next');
  for (const index of order.slice(0, 2)) await pick(index);
  if (touch) await pick(order[2]);
  else {
    await tile(order[2]).focus();
    await page.keyboard.down('Enter');
  }
  assert.match(await status.textContent(), /You found it!.*0.5s/);
  assert.deepEqual(await playPosition(page, '.bond-board'), position, 'correct selection moved the board');
  assert.deepEqual(await playPosition(page, '.number-bonds .frame-next'), nextButton, 'feedback moved New game');
  assert.equal(await board.locator('button:disabled').count(), 5);
  assert(await board.evaluate((element) => element.matches(':focus')), 'success must move focus off disabled tiles');
  assert.equal(await page.locator('.confetti').count(), 1);
  if (touch)
    assert.equal(
      await page.locator('.celebrate').evaluate((element) => getComputedStyle(element).animationName),
      'none',
    );
  await page.screenshot({ path: path.join(screenshots, `number-bonds-success-${width}.png`), fullPage: true });
  await page.clock.runFor(900);
  if (!touch) {
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
  }
  assert.equal(await status.textContent(), '0 of 3 selected');
  assert.deepEqual(await playPosition(page, '.bond-board'), position, 'next bond moved the board');
  assert(await tile(0).evaluate((element) => element.matches(':focus')));
  const record = () => page.locator('.records dd');
  await page.getByText('My records', { exact: true }).click();
  assert.equal(await record().textContent(), '0.5s');
  values = await numbers();
  const nextBond = findBonds(values)[0];
  await page.clock.runFor(200);
  for (const index of nextBond) await pick(index);
  assert.match(await status.textContent(), /0.2s/, 'timing must exclude celebration');
  assert.equal(await record().textContent(), '0.2s');
  await tile(0).dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'mouse' });
  await page.clock.runFor(900);
  await tile(0).dispatchEvent('click', { detail: 1 });
  assert.equal(await status.textContent(), '0 of 3 selected', 'stale pointer input must not select on the next board');
  await tile(0).focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  assert.equal(await board.locator('[aria-pressed=true]').count(), 1, 'held Enter must not select twice');
  await pick(0);
  values = await numbers();
  const solution = findBonds(values)[0];
  const wrong = [0, 1, 2, 3, 4].filter((i) => i !== solution[0]).slice(0, 3);
  for (const index of wrong) await pick(index);
  assert.match(await status.textContent(), /Not quite/);
  assert.equal(await board.locator('button:disabled').count(), 0);
  for (const index of wrong) await pick(index);
  for (const index of solution) await pick(index);
  assert.match(await status.textContent(), /You found it/);
  assert.equal(await record().textContent(), '0.2s', 'retried solves do not replace first-try records');

  await page.getByText('Game settings', { exact: true }).click();
  const settings = async (tiles, maximum) => {
    await page.getByLabel('Tiles to show').selectOption(String(tiles));
    await page.getByLabel('Maximum number', { exact: true }).fill(String(maximum));
    await page.getByRole('button', { name: 'Apply settings', exact: true }).click();
  };
  await settings(8, 3);
  await page
    .getByRole('alert')
    .filter({ hasText: /at least 13/ })
    .waitFor();
  assert.equal(await board.getByRole('button').count(), 0);
  assert.equal(await page.getByLabel('Maximum number', { exact: true }).inputValue(), '3');
  await page.clock.runFor(1000);
  assert.equal(await board.getByRole('button').count(), 0, 'changing settings cancels the celebration timer');
  await settings(8, 13);
  assert.equal((await numbers()).length, 8);
  assert.equal(findBonds(await numbers()).length, 1);
  assert.equal(await record().textContent(), '—', 'new settings have separate records');
  await assertFits(page);
  await page.screenshot({ path: path.join(screenshots, `number-bonds-eight-${width}.png`), fullPage: true });
  if (width === 320) {
    const viewport = page.viewportSize();
    for (const index of findBonds(await numbers())[0]) await pick(index);
    await page.setViewportSize({ width, height: 160 });
    await status.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    assert((await tile(0).boundingBox()).y < 0, 'the first bond tile is above the viewport');
    const position = await playPosition(page, '.bond-board');
    await page.clock.runFor(900);
    assert.equal(await status.textContent(), '0 of 3 selected');
    assert.deepEqual(await playPosition(page, '.bond-board'), position, 'automatic bond advance scrolled the viewport');
    await page.setViewportSize(viewport);
  }
  await settings(3, 3);
  assert.deepEqual(
    (await numbers()).sort((a, b) => a - b),
    [1, 2, 3],
  );
  await page.reload();
  await page.getByRole('button', { name: 'Start', exact: true }).waitFor();
  await page.getByText('Game settings', { exact: true }).click();
  assert.equal(await page.getByLabel('Tiles to show').inputValue(), '3');
  assert.equal(await page.getByLabel('Maximum number', { exact: true }).inputValue(), '3');
  await settings(5, 20);
  await page.getByText('My records', { exact: true }).click();
  assert.equal(await record().textContent(), '0.2s', 'original settings records survive reload and settings changes');
}

async function playQuicksum(page, touch, screenshots, width) {
  const link = page.getByRole('link', { name: 'Quicksum', exact: true });
  await link.click();
  await page.getByRole('heading', { name: 'TrainYoBrain · Quicksum', exact: true }).waitFor();
  assert.match(await page.title(), /^Quicksum · TrainYoBrain/);
  assert.equal(await link.getAttribute('aria-current'), 'page');
  const expression = page.locator('#quicksum-numbers');
  const status = page.locator('.quicksum [role=status]');
  const group = page.getByRole('group', { name: 'Answer choices' });
  const choices = group.getByRole('button');
  await choices.first().waitFor();
  const addends = () => expression.innerText().then((text) => text.split(' + ').map(Number));
  const numbers = await addends();
  assert.equal(numbers.length, 4);
  assert(numbers.every((number) => number >= 1 && number <= 9));
  const total = numbers.reduce((sum, number) => sum + number);
  const options = (await choices.allTextContents()).map(Number);
  assert.equal(options.length, 4);
  assert.equal(new Set(options).size, 4);
  assert(options.includes(total));
  await assertFits(page);
  const navLinksFit = await page
    .getByRole('navigation', { name: 'Direct game links' })
    .getByRole('link')
    .evaluateAll((links) =>
      links.every((link) => {
        const { left, right, height } = link.getBoundingClientRect();
        return left >= 0 && right <= document.documentElement.clientWidth && height > 0;
      }),
    );
  assert(navLinksFit, 'game navigation must stay visible inside the viewport');
  await page.screenshot({ path: path.join(screenshots, `quicksum-${width}.png`) });

  const wrong = group.getByRole('button', { name: String(options.find((option) => option !== total)), exact: true });
  if (touch) await wrong.tap();
  else await wrong.press('Space');
  assert.match(await status.textContent(), /Not quite/);
  assert.deepEqual(await addends(), numbers, 'a wrong answer must not advance the problem');
  const correct = group.getByRole('button', { name: String(total), exact: true });
  await page.clock.runFor(300);
  if (touch) {
    const box = await correct.boundingBox();
    assert(box.width >= 44 && box.height >= 44, 'choices must retain touch-sized targets');
    await correct.tap();
    assert.equal(
      await page.locator('.quicksum .celebrate').evaluate((element) => getComputedStyle(element).animationName),
      'none',
    );
  } else {
    await correct.focus();
    await page.keyboard.down('Enter');
  }
  assert.match(await status.textContent(), /Correct!.*0.3s/);
  assert.equal(await group.locator('button:disabled').count(), 4);
  assert(await status.evaluate((element) => element.matches(':focus')));
  await page.clock.runFor(900);
  await group.locator('button:enabled').first().waitFor();
  if (!touch) {
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
  }
  assert(await choices.first().evaluate((element) => element.matches(':focus')));
  assert.equal(await status.textContent(), '', 'held input must not answer the next problem');
  await choices.first().dispatchEvent('click', { detail: 1 });
  assert.equal(await status.textContent(), '', 'a stale pointer click must not answer the next problem');

  await page.getByText('Game settings', { exact: true }).click();
  assert.equal(await page.getByLabel('Numbers to add').inputValue(), '4');
  assert.equal(await page.getByLabel('Maximum number', { exact: true }).inputValue(), '9');
  await page.getByLabel('Numbers to add').selectOption('8');
  await page.getByLabel('Maximum number', { exact: true }).fill('1');
  await page.getByRole('button', { name: 'Apply settings', exact: true }).click();
  assert.deepEqual(await addends(), Array(8).fill(1));
  assert.equal(await choices.count(), 4);
  const eight = group.getByRole('button', { name: '8', exact: true });
  await page.clock.runFor(200);
  if (touch) await eight.tap();
  else await eight.press('Enter');
  assert.match(await status.textContent(), /Correct!.*0.2s/, 'timing must exclude the previous problem');
  await page.clock.runFor(900);
  assert.deepEqual(await addends(), Array(8).fill(1), 'the next problem must keep the applied settings');
  await assertFits(page);
}

async function assertBrandIcons(page) {
  const asset = async (rel, mimeType) => {
    const url = new URL(await page.locator(`link[rel="${rel}"]`).getAttribute('href'), page.url());
    assert.equal(url.origin, new URL(page.url()).origin);
    assert(url.pathname.startsWith('/trainyobrain/brand/'), `${rel} must be scoped to TrainYoBrain`);
    const response = await page.request.get(url.href);
    assert(response.ok(), `${rel}: ${response.status()}`);
    assert(response.headers()['content-type']?.startsWith(mimeType), `${rel} must serve ${mimeType}`);
    return { url, response };
  };
  await asset('icon', 'image/svg+xml');
  const { url: touchIcon } = await asset('apple-touch-icon', 'image/png');
  const { url: manifestUrl, response } = await asset('manifest', 'application/json');
  const manifest = await response.json();
  assert.equal(new URL(manifest.start_url, manifestUrl).href, page.url());
  assert(manifest.icons.some((icon) => new URL(icon.src, manifestUrl).pathname === touchIcon.pathname));
  assert(
    await page.evaluate(async (url) => {
      const icon = new Image();
      icon.src = url;
      await icon.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 192;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(icon, 0, 0);
      return (
        icon.naturalWidth === 192 &&
        icon.naturalHeight === 192 &&
        ctx.getImageData(0, 0, 192, 192).data.every((value, index) => index % 4 !== 3 || value === 255)
      );
    }, touchIcon.href),
    'home-screen artwork must be opaque at 192 x 192',
  );
}

async function checkLobbyHeights(page, touch, screenshots) {
  const viewport = page.viewportSize();
  const widths = viewport.width === 390 ? [390, 430, 560] : viewport.width === 1440 ? [1440, 768] : [viewport.width];
  const hero = page.locator('.game-hero');
  const shelf = page.getByRole('group', { name: 'Choose a game' });
  const choose = async (name) => {
    const label = shelf.getByRole('radio', { name, exact: true }).locator('..');
    await (touch ? label.tap() : label.click());
    await hero.getByRole('heading', { name, exact: true }).waitFor();
  };
  for (const width of widths) {
    await page.setViewportSize({ ...viewport, width });
    let firstHeight;
    for (const name of ['GridSum', 'Ten Frame', 'Number Bonds', 'Quicksum']) {
      await choose(name);
      const height = await hero.evaluate((element) => element.getBoundingClientRect().height);
      firstHeight ??= height;
      assert.equal(height, firstHeight, `hero height changed on ${name} at ${width}px`);
      const tiles = await shelf
        .locator('.shelf-art')
        .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().height));
      assert(
        Math.max(...tiles) - Math.min(...tiles) < 0.1,
        `shelf tile heights differ on ${name} at ${width}px: ${tiles.join(', ')}`,
      );
      if (width === 390) {
        const slug = name.toLowerCase().replaceAll(' ', '-');
        await page.screenshot({ path: path.join(screenshots, `training-lobby-${slug}-390.png`), fullPage: true });
      }
    }
  }
  await page.setViewportSize(viewport);
  await choose('GridSum');
}

async function playLobby(page, touch, screenshots, width) {
  const link = page.getByRole('link', { name: 'Home', exact: true });
  const activate = (control) => (touch ? control.tap() : control.press('Enter'));
  const pick = (name) => page.getByRole('radio', { name, exact: true });
  const lobby = page.getByRole('heading', { name: 'Small games. Big play.' });
  const menu = page.getByRole('button', { name: 'Games', exact: true });
  const settings = page.locator('.lobby-settings summary');
  const hero = page.locator('.game-hero');
  const tapGame = (name) => pick(name).locator('..').tap();
  await lobby.waitFor();
  const brand = page.locator('.training-brand');
  assert.equal(await page.getByRole('heading', { level: 1, name: 'TrainYoBrain', exact: true }).count(), 1);
  assert.equal(await brand.getByRole('img').count(), 0, 'artwork must not repeat the title for screen readers');
  for (const selector of ['.training-brand-mark', '.training-brand-wordmark']) {
    const image = brand.locator(selector);
    await image.evaluate((img) => img.decode());
    const box = await image.boundingBox();
    assert(box && box.width > 0 && box.x >= 0 && box.x + box.width <= width);
  }
  if (width === 1440) await assertBrandIcons(page);
  await activate(menu);
  assert.equal(await link.getAttribute('aria-current'), 'page');
  await activate(menu);
  assert.equal(await page.getByRole('group', { name: 'Number board' }).count(), 0);
  assert(await pick('Regular').isChecked());
  assert.equal(await page.getByLabel('Rounds', { exact: true }).count(), 0);
  await page.getByText('Find 10s to lock in', { exact: true }).waitFor();
  await assertFits(page);
  const shelf = page.getByRole('group', { name: 'Choose a game' });
  const boxes = [];
  for (const name of ['GridSum', 'Ten Frame', 'Number Bonds', 'Quicksum']) {
    const label = shelf.getByRole('radio', { name, exact: true }).locator('..');
    const box = await label.boundingBox();
    assert(box && box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width);
    boxes.push(box);
  }
  assert(
    boxes.every((box) => box.y === boxes[0].y),
    'all four games must fit side by side',
  );
  assert.equal(await shelf.locator('.shelf-selected:visible').count(), 1);
  assert(await pick('GridSum').locator('..').locator('.shelf-selected').isVisible());
  const viewport = page.viewportSize();
  if (touch) {
    const play = await page.getByRole('button', { name: "Let's play", exact: true }).boundingBox();
    assert(play && play.y + play.height <= viewport.height, 'the Play button must fit in the initial phone viewport');
  }
  await page.screenshot({ path: path.join(screenshots, `training-lobby-${width}.png`), fullPage: true });
  await checkLobbyHeights(page, touch, screenshots);
  if (touch) {
    await tapGame('Number Bonds');
    await hero.getByRole('heading', { name: 'Number Bonds' }).waitFor();
    await activate(settings);
    await page.getByRole('group', { name: 'Number Bonds settings' }).waitFor();
    await activate(settings);
    await page.setViewportSize({ width, height: 460 });
    const surface = await hero.boundingBox();
    assert(surface);
    const protocol = await page.context().newCDPSession(page);
    const drag = async (x, y, dx, dy) => {
      await protocol.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let step = 1; step <= 8; step++) {
        await protocol.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: x + (dx * step) / 8, y: y + (dy * step) / 8 }],
        });
      }
      await protocol.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    try {
      const y = Math.round(surface.y + surface.height / 2);
      await drag(surface.x + surface.width * 0.1, y, surface.width * 0.8, 0);
      await hero.getByRole('heading', { name: 'Ten Frame' }).waitFor();
      assert(await pick('Ten Frame').isChecked());
      const scrollY = await page.evaluate(() => window.scrollY);
      await page.evaluate(() => {
        document.documentElement.dataset.lobbyScrollEnded = 'false';
        document.addEventListener(
          'scrollend',
          () => {
            document.documentElement.dataset.lobbyScrollEnded = 'true';
          },
          { once: true },
        );
      });
      await drag(surface.x + surface.width / 2, y, 0, -Math.min(160, y - 10));
      await page.locator('html[data-lobby-scroll-ended=true]').waitFor();
      assert(
        (await page.evaluate(() => window.scrollY)) > scrollY,
        'swiping vertically over the hero must scroll the page',
      );
      assert(await pick('Ten Frame').isChecked(), 'vertical gestures must not select a different game');
    } finally {
      await protocol.detach();
    }
  } else {
    await pick('GridSum').press('ArrowRight');
  }
  assert(await pick('Ten Frame').isChecked());
  await hero.getByRole('heading', { name: 'Ten Frame' }).waitFor();
  await activate(settings);
  await page.getByLabel('Frame size').selectOption('5');
  await page.getByLabel('Question').selectOption('missing');
  await activate(settings);
  const start = page.getByRole('button', { name: "Let's play" });
  await activate(start);
  await page.getByRole('heading', { name: 'How many more make 5?' }).waitFor();
  assert.equal(await page.getByRole('status').filter({ hasText: 'rounds completed' }).count(), 0);
  await activate(link);
  await lobby.waitFor();
  if (touch) await page.setViewportSize(viewport);
  if (touch) await tapGame('Ten Frame');
  else await pick('GridSum').press('ArrowRight');
  await activate(settings);
  assert.equal(await page.getByLabel('Frame size').inputValue(), '5', 'Regular frame size persists on returning home');
  assert.equal(await page.getByLabel('Question').inputValue(), 'missing', 'Regular question style persists');
  if (width === 1440) {
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('Storage is full', 'QuotaExceededError');
      };
    });
    await activate(start);
    await page.getByRole('status').filter({ hasText: 'This browser cannot save your progress.' }).waitFor();
    const question = await page.getByRole('heading', { name: 'How many more make 5?' }).boundingBox();
    const settings = await page.getByText('Game settings', { exact: true }).boundingBox();
    assert(question && settings && question.x + question.width <= settings.x, 'the warning must not displace play');
  }
}

async function playArcade(page, touch, screenshots, width) {
  const menu = page.getByRole('button', { name: 'Games', exact: true });
  if (await menu.isVisible()) {
    if (touch) await menu.tap();
    else await menu.click();
  }
  const link = page.getByRole('link', { name: 'Home', exact: true });
  await link.click();
  await page.getByRole('heading', { name: 'Small games. Big play.' }).waitFor();
  const game = (name) => page.getByRole('radio', { name, exact: true });
  const selectGame = (name) => (touch ? game(name).locator('..').tap() : game(name).press('Space'));
  const settings = page.locator('.lobby-settings summary');
  const arcade = page.getByRole('radio', { name: 'Arcade', exact: true });
  if (touch) await arcade.locator('..').tap();
  else await arcade.press('Space');
  const rounds = page.getByLabel('Rounds', { exact: true });
  const start = page.getByRole('button', { name: "Let's play" });
  const complete = page.getByRole('heading', { name: 'Arcade complete!' });
  const celebration = page.locator('svg.arcade-celebration');
  const progress = (count, goal) => page.getByText(`${count} of ${goal} rounds completed`, { exact: true });
  const playAgain = page.getByRole('button', { name: 'Play again' });
  const restart = () => (touch ? playAgain.tap() : playAgain.click());
  const advance = async () => {
    await page.clock.runFor(950);
  };
  const activate = (button) => (touch ? button.tap() : button.press('Enter'));
  const average = (time) => page.getByText(`Average time per question: ${time}`, { exact: true }).waitFor();
  const reducedMotion = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const activeAnimations = () => celebration.evaluate((svg) => svg.getAnimations({ subtree: true }).length);
  const assertRestingPose = async () => {
    assert.equal(await activeAnimations(), 0);
    assert.equal(await celebration.locator('.eyes-happy').evaluate((eyes) => getComputedStyle(eyes).opacity), '1');
    assert.equal(await celebration.locator('.eyes-open').evaluate((eyes) => getComputedStyle(eyes).opacity), '0');
  };
  const checkCelebration = async (variant) => {
    assert.equal(await celebration.getAttribute('data-variant'), variant);
    assert.equal(await celebration.getAttribute('aria-hidden'), 'true');
    assert(
      (await playAgain.isVisible()) && (await playAgain.isEnabled()),
      'Play again is ready as soon as the artwork appears',
    );
    await assertFits(page);
    if (reducedMotion) {
      await assertRestingPose();
    } else {
      assert((await activeAnimations()) > 0, 'artwork is playing when the result is ready');
      if (width === 390) {
        await celebration.evaluate((svg) => {
          for (const animation of svg.getAnimations({ subtree: true })) {
            animation.pause();
            animation.currentTime = 1900;
          }
        });
        await page.screenshot({ path: path.join(screenshots, `arcade-${variant}-${width}.png`) });
        await celebration.evaluate((svg) =>
          svg.getAnimations({ subtree: true }).forEach((animation) => animation.play()),
        );
      }
    }
  };

  assert.equal(await rounds.inputValue(), '10');
  await assertFits(page);
  await selectGame('Quicksum');
  await activate(settings);
  await page.getByLabel('Numbers to add').selectOption('2');
  await page.getByLabel('Maximum number').fill('0');
  await activate(settings);
  await activate(start);
  await page.getByRole('alert').filter({ hasText: 'Quicksum: enter a whole-number maximum' }).waitFor();
  assert.equal(await settings.locator('..').getAttribute('open'), null);
  await activate(settings);
  await page.getByLabel('Maximum number').fill('1');
  await activate(settings);
  await page.screenshot({ path: path.join(screenshots, `arcade-setup-${width}.png`), fullPage: true });
  await rounds.fill('1.5');
  await start.click();
  assert.equal(await rounds.evaluate((input) => input.validity.stepMismatch), true);
  await page.getByRole('alert').filter({ hasText: 'Enter a positive whole number of rounds.' }).waitFor();
  await rounds.fill('0');
  await start.click();
  assert.equal(await rounds.evaluate((input) => input.validity.rangeUnderflow), true);
  await rounds.fill('10');
  await page.clock.runFor(8000);
  await activate(start);
  const choices = page.getByRole('group', { name: 'Answer choices', exact: true });
  const correct = choices.getByRole('button', { name: '2', exact: true });
  for (let count = 1; count <= 10; count++) {
    await progress(count - 1, 10).waitFor();
    await choices.locator('button:enabled').first().waitFor();
    assert.equal(await page.locator('#quicksum-numbers').innerText(), '1 + 1');
    await page.clock.runFor(200);
    await activate(correct);
    await progress(count, 10).waitFor();
    assert.equal(await celebration.count(), 0, 'run celebration does not mount during play');
    await advance();
    if (count < 10) assert.equal(await complete.count(), 0);
  }
  await average('0.2s');
  assert(await complete.evaluate((heading) => heading.matches(':focus')));
  await checkCelebration('lift');
  await restart();

  assert(await game('Quicksum').evaluate((picker) => picker.matches(':focus')));
  assert.equal(await celebration.count(), 0, 'leaving the result removes the artwork');
  await rounds.fill('2');
  if (width === 390) {
    await activate(start);
    await progress(0, 2).waitFor();
    await activate(correct);
    await progress(1, 2).waitFor();
    await link.click();
    await start.waitFor();
    await advance();
    assert.equal(await celebration.count(), 0, 'quitting a partial run never mounts the artwork');
    await arcade.locator('..').tap();
    await selectGame('Quicksum');
    await activate(settings);
    await page.getByLabel('Numbers to add').selectOption('2');
    await page.getByLabel('Maximum number').fill('1');
    await activate(settings);
    await rounds.fill('2');
  }
  await page.clock.runFor(6000);
  await activate(start);
  await page.clock.runFor(300);
  const wrong = choices.getByRole('button').filter({ hasNotText: /^2$/ }).first();
  await activate(wrong);
  await progress(0, 2).waitFor();
  await page.clock.runFor(300);
  await activate(correct);
  await progress(1, 2).waitFor();
  await advance();
  await choices.locator('button:enabled').first().waitFor();
  await page.clock.runFor(1400);
  await activate(correct);
  await progress(2, 2).waitFor();
  await advance();
  await average('1.0s');
  await checkCelebration('flip');
  await celebration.evaluate((svg) =>
    Promise.all(svg.getAnimations({ subtree: true }).map((animation) => animation.finished)),
  );
  await assertRestingPose();
  await page.clock.runFor(5000);
  await average('1.0s');
  assert.equal(await choices.count(), 0);
  await assertFits(page);
  await page.screenshot({ path: path.join(screenshots, `arcade-summary-${width}.png`) });

  if (width !== 1440) return;
  const saved = await page.evaluate(() => JSON.stringify(localStorage));
  await restart();
  await rounds.fill('1');
  await selectGame('Ten Frame');
  await activate(settings);
  await page.getByLabel('Frame size').selectOption('5');
  await page.getByLabel('Question').selectOption('missing');
  await activate(start);
  await page.getByRole('heading', { name: 'How many more make 5?' }).waitFor();
  const dots = await page.locator('.frame-dot').count();
  await page.clock.runFor(500);
  await activate(
    page.getByRole('group', { name: 'Number choices' }).getByRole('button', { name: String(5 - dots), exact: true }),
  );
  await progress(1, 1).waitFor();
  await advance();
  await average('0.5s');
  assert.equal(await celebration.getAttribute('data-variant'), 'lift');

  await restart();
  await selectGame('Number Bonds');
  await activate(settings);
  await page.getByLabel('Tiles to show').selectOption('5');
  await page.getByLabel('Maximum number').fill('3');
  await activate(start);
  await page.getByRole('alert').filter({ hasText: 'maximum of at least 7' }).waitFor();
  await page.getByLabel('Tiles to show').selectOption('3');
  await activate(start);
  const tiles = page.getByRole('group', { name: 'Number bond tiles' }).getByRole('button');
  assert.deepEqual((await tiles.allTextContents()).map(Number).sort(), [1, 2, 3]);
  await page.clock.runFor(700);
  for (const tile of await tiles.all()) await activate(tile);
  await progress(1, 1).waitFor();
  await advance();
  await average('0.7s');
  assert.equal(await celebration.getAttribute('data-variant'), 'flip');

  await restart();
  await selectGame('GridSum');
  await activate(settings);
  await page.getByLabel('Difficulty').selectOption('hard');
  await page.getByLabel('Play style').selectOption('timed');
  await page.getByLabel('Sound effects').check();
  await page.evaluate(() => {
    const close = AudioContext.prototype.close;
    AudioContext.prototype.close = async function () {
      await close.call(this);
      document.documentElement.dataset.gridAudioClosed = this.state;
    };
  });
  await activate(start);
  const grid = await page.getByRole('group', { name: 'Number board' }).getByRole('button').allTextContents();
  assert.equal(grid.length, 36);
  const total = page.getByLabel('Your total');
  await page.clock.runFor(1200);
  await total.fill(String(grid.map(Number).reduce((sum, tile) => sum + tile, 0)));
  await total.press('Enter');
  await progress(1, 1).waitFor();
  await advance();
  await average('1.2s');
  assert.equal(await celebration.getAttribute('data-variant'), 'lift');
  await page.locator('html[data-grid-audio-closed="closed"]').waitFor();
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), saved);
}

async function run() {
  const site = process.argv[2] ? null : createServer(path.resolve(__dirname, '../dist'));
  let browser;
  try {
    if (site) await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
    const base = process.argv[2] || `http://127.0.0.1:${site.address().port}`;
    const channel = process.env.PLAYWRIGHT_CHANNEL || 'msedge';
    browser = await chromium.launch({
      ...(channel === 'chromium' ? {} : { channel }),
      ignoreDefaultArgs: ['--hide-scrollbars'],
      args: ['--disable-features=OverlayScrollbar,FluentOverlayScrollbar'],
    });
    const screenshots = path.resolve(__dirname, '../.tmp/browser-check');
    fs.mkdirSync(screenshots, { recursive: true });

    for (const [width, height, scale, touch] of [
      [1440, 900, 1, false],
      [1227, 870, 1.5, false],
      [390, 844, 1, true],
      [320, 740, 1, true],
    ]) {
      const options = {
        viewport: { width, height },
        deviceScaleFactor: scale,
        hasTouch: touch,
        reducedMotion: touch ? 'reduce' : 'no-preference',
      };
      const context = await browser.newContext(options);
      const seedRandom = () => {
        let seed = 15;
        Math.random = () => {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          return seed / 2 ** 32;
        };
      };
      const errors = [];
      const openHome = async (browserContext) => {
        const page = await browserContext.newPage();
        await page.addInitScript(seedRandom);
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('response', (response) => {
          if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
        });
        assert.equal((await page.goto(new URL('/trainyobrain/', base).href)).status(), 200);
        await page.getByRole('heading', { name: 'TrainYoBrain', exact: true }).waitFor();
        return page;
      };
      const pauseClock = async (page) => {
        await page.clock.install({ time: new Date('2026-12-22T12:00:00Z') });
        await page.clock.pauseAt(new Date('2026-12-22T12:00:01Z'));
      };
      const lobbyContext = await browser.newContext({ ...options, isMobile: touch });
      const lobbyPage = await openHome(lobbyContext);
      await playLobby(lobbyPage, touch, screenshots, width);
      if (touch) {
        if (width === 390) await lobbyPage.emulateMedia({ reducedMotion: 'no-preference' });
        await pauseClock(lobbyPage);
        await playArcade(lobbyPage, true, screenshots, width);
      }
      await lobbyContext.close();
      const page = await openHome(context);
      await pauseClock(page);
      await page.getByRole('button', { name: 'Games', exact: true }).click();
      await page.getByRole('link', { name: 'GridSum', exact: true }).click();
      await page.getByRole('heading', { name: 'TrainYoBrain · GridSum', exact: true }).waitFor();
      assert.equal(await page.locator('h1').count(), 1);
      assert.equal(
        await page.locator('.game').evaluate((game) => getComputedStyle(game).color),
        'rgb(255, 248, 255)',
        'TrainYoBrain uses its own palette',
      );
      assert.match(await page.title(), /^GridSum · TrainYoBrain/);
      await page.getByText(lockInCopy, { exact: true }).waitFor();
      const numberBoard = page.getByRole('group', { name: 'Number board' });
      await assertSumSpace(numberBoard, 4);
      const total = page.getByRole('textbox', { name: 'Your total', exact: true });
      assert(await total.isVisible());
      assert(await total.isEnabled());
      const equationBox = await page.locator('.equation').boundingBox();
      const totalBox = await page.getByRole('form', { name: 'Board total', exact: true }).boundingBox();
      const numberBoardBox = await numberBoard.boundingBox();
      assert(totalBox.y + totalBox.height <= numberBoardBox.y, 'the total panel belongs above the board');
      if (touch) {
        assert(totalBox.y >= equationBox.y + equationBox.height, 'the total stacks under the prompt on phones');
      } else {
        assert.equal(totalBox.y, equationBox.y, 'the total and grouping prompt align at the top');
        assert(totalBox.x >= equationBox.x + equationBox.width, 'the total sits beside the prompt on desktop');
      }
      await assertFits(page);
      await page.screenshot({ path: path.join(screenshots, `grid-sum-${width}.png`) });

      const values = (await page.locator('[data-tile]').allTextContents()).map(Number);
      let multiple;
      for (const [first, a] of values.entries()) {
        for (const [second, b] of values.entries()) {
          if (first === second || a + b <= 10) continue;
          const third = values.findIndex((c, i) => i !== first && i !== second && a + b + c === 20);
          if (third >= 0) {
            multiple = [first, second, third];
            break;
          }
        }
        if (multiple) break;
      }
      assert(multiple, `test board must have a playable group of 20: ${values}`);
      for (const index of multiple) {
        const tile = page.locator(`[data-tile="${index}"]`);
        if (touch) await tile.tap();
        else await tile.click();
      }
      assert.equal(
        await page.locator('.completed-group strong').textContent({ timeout: 5000 }),
        `${multiple.map((index) => values[index]).join(' + ')} = 20`,
      );
      await page.getByText('Nice! You made 20.', { exact: true }).waitFor();
      assert.equal(await page.locator('.tile.used:disabled').count(), 3);
      await assertFits(page);
      await page.screenshot({ path: path.join(screenshots, `grid-sum-multiple-${width}.png`), fullPage: true });
      await page.reload();
      await page.getByText(lockInCopy, { exact: true }).waitFor();
      await page.evaluate(() => window.scrollTo(0, 0));

      if (width === 1440) {
        await play(page, screenshots);
      } else {
        const originalTotal = (await page.locator('[data-tile]').allTextContents()).reduce(
          (total, text) => total + Number(text),
          0,
        );
        await total.fill(String(originalTotal));
        for (let group = 0; group < 2; group++) {
          await page.getByRole('button', { name: 'Hint', exact: true }).click();
          const indexes = await page
            .locator('[data-hinted=true]')
            .evaluateAll((tiles) => tiles.map((tile) => tile.dataset.tile));
          for (const index of indexes) {
            const tile = page.locator(`[data-tile="${index}"]`);
            if (touch) await tile.tap();
            else await tile.click();
          }
        }
        await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
        await assertFits(page);
        assert.equal(await page.locator('.completed-group').count(), 2);
        await page.screenshot({ path: path.join(screenshots, `after-groups-${width}.png`), fullPage: true });
        const actions = await playPosition(page, '.actions');
        while (await page.getByRole('button', { name: 'Hint', exact: true }).isEnabled()) {
          await page.getByRole('button', { name: 'Hint', exact: true }).click();
          const indexes = await page
            .locator('[data-hinted=true]')
            .evaluateAll((tiles) => tiles.map((tile) => tile.dataset.tile));
          for (const index of indexes) {
            const tile = page.locator(`[data-tile="${index}"]`);
            if (touch) await tile.tap();
            else await tile.click();
          }
        }
        assert.deepEqual(await playPosition(page, '.actions'), actions, 'finishing the groups moved the actions');
        assert(
          await page.evaluate(() => !document.activeElement.matches('input')),
          'finishing the groups must not focus a text entry',
        );
        assert.equal(await total.inputValue(), String(originalTotal), 'grouping must preserve an entered total');
        await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
        await assertFits(page);
        await page.screenshot({ path: path.join(screenshots, `after-total-${width}.png`), fullPage: true });
        const remaining = page.locator('[data-tile]').first();
        const groupCount = await page.locator('.completed-group').count();
        if (touch) await remaining.tap();
        else await remaining.click();
        assert.equal(await remaining.getAttribute('aria-pressed'), 'true');
        assert.equal(await page.locator('.equation strong').textContent(), await remaining.textContent());
        assert.equal(await page.locator('.completed-group').count(), groupCount);
        await page.getByRole('button', { name: 'Clear', exact: true }).click();
        assert.equal(await remaining.getAttribute('aria-pressed'), 'false');
        assert(
          await page.evaluate(() => !document.activeElement.matches('input')),
          'clearing a selection must not focus a text entry',
        );
        const board = await playPosition(page, '.board');
        const beforeCheck = await playPosition(page, '.actions');
        if (touch) await page.getByRole('button', { name: 'Check', exact: true }).tap();
        else await total.press('Enter');
        assert.deepEqual(await playPosition(page, '.actions'), beforeCheck, 'checking the total moved the actions');
        if (touch)
          assert.equal(
            await page.locator('.celebrate').evaluate((element) => getComputedStyle(element).animationName),
            'none',
          );
        await page.clock.runFor(900);
        await page.getByText(lockInCopy, { exact: true }).waitFor();
        assert.deepEqual(await playPosition(page, '.board'), board, 'next GridSum board moved the play area');
        assert.equal(await page.getByRole('timer').textContent(), '0:00');
      }
      if (width === 390) {
        const check = page.getByRole('button', { name: 'Check', exact: true });
        const rowNote = page.getByRole('textbox', { name: 'Row 1 sum', exact: true });
        const original = (await page.locator('[data-tile]').allTextContents()).map(Number);
        const answer = original.reduce((sum, tile) => sum + tile, 0);
        await rowNote.fill('1');
        await total.tap();
        assert(await total.evaluate((input) => input.matches(':focus')), 'a deliberate tap still focuses the answer');
        await page.clock.runFor(1500);
        assert.equal(await page.getByRole('timer').textContent(), '0:01', 'focusing the answer starts the board clock');
        await total.fill(String(answer + 1));
        const beforeIncorrect = await playPosition(page, '.actions');
        await check.tap();
        await page.getByText('Not quite. Try adding again.', { exact: true }).waitFor();
        assert(
          await total.evaluate((input) => !input.matches(':focus')),
          'checking a wrong answer by touch must not refocus the answer',
        );
        assert.deepEqual(await playPosition(page, '.actions'), beforeIncorrect, 'incorrect answer moved the actions');
        assert.deepEqual((await page.locator('[data-tile]').allTextContents()).map(Number), original);
        assert.equal(await rowNote.inputValue(), '1', 'a wrong grand total leaves scratch notes intact');
        await total.fill(String(answer));
        await check.tap();
        await page.getByText('You did it!', { exact: true }).waitFor();
        await page.getByText(/Board solved in 0:01!.*Final answer took 1\.5s/).waitFor();
        assert(await total.isVisible());
        assert(await total.isDisabled());
        assert(await check.isDisabled());
        await page.clock.runFor(900);
        await page.getByText(lockInCopy, { exact: true }).waitFor();
        assert(await total.isEnabled());
        assert.equal(await total.inputValue(), '');
        assert.equal(await rowNote.inputValue(), '', 'an early solve still clears scratch notes on the next board');
      }
      if (touch) {
        const tiles = page.locator('[data-tile]');
        await tiles.first().tap();
        assert.equal(await tiles.first().getAttribute('aria-pressed'), 'true');
        assert.equal(await tiles.first().evaluate((element) => getComputedStyle(element).transitionDuration), '0s');
        await page.getByText('Game settings', { exact: true }).tap();
        await page.getByLabel('Difficulty').selectOption('hard');
        assert.equal(await tiles.count(), 36);
        for (const tile of await tiles.all()) {
          const box = await tile.boundingBox();
          assert(box.width >= 44 && box.height >= 44, 'Hard tiles must retain 44px touch targets');
        }
        await assertSumSpace(page.getByRole('group', { name: 'Number board' }), 6);
        await page.evaluate(() => window.scrollTo(0, 0));
        const hardBoard = await playPosition(page, '.board');
        const values = (await tiles.allTextContents()).map(Number);
        const first = values.findIndex((value, i) => values.some((other, j) => i !== j && value + other > 10));
        assert(first >= 0);
        const second = values.findIndex((value, i) => i !== first && value + values[first] > 10);
        const selected = new Set([first, second]);
        let selectionTotal = values[first] + values[second];
        for (const index of values.keys()) {
          if (selected.has(index) || (selectionTotal + values[index]) % 10 === 0) continue;
          selected.add(index);
          selectionTotal += values[index];
          if (selected.size > 6) break;
        }
        assert(selected.size > 6, 'test board must allow a long, unfinished selection');
        for (const index of selected) {
          await tiles.nth(index).tap();
          assert.deepEqual(await playPosition(page, '.board'), hardBoard, 'over-target selection moved the board');
        }
        assert.equal(
          await page.locator('.equation strong').textContent(),
          `${selected.size} tiles selected`,
          'a long selection shows its tile count, not its sum',
        );
        const removable = [...selected].find((index) => (selectionTotal - values[index]) % 10 !== 0);
        assert.notEqual(removable, undefined);
        await tiles.nth(removable).tap();
        assert.deepEqual(await playPosition(page, '.board'), hardBoard, 'removing a selection moved the board');
        if (width === 320) {
          const viewport = page.viewportSize();
          await page.setViewportSize({ width, height: 240 });
          const restart = page.getByRole('button', { name: 'New game', exact: true });
          await restart.focus();
          assert((await tiles.first().boundingBox()).y < 0, 'restart begins below the board');
          await page.keyboard.press('Enter');
          const focusedTile = page.locator('.board button:focus');
          const { y, height } = await focusedTile.boundingBox();
          assert(y >= 4 && y + height <= 236, 'keyboard restart reveals the focused tile with room for its outline');
          const nextValues = (await tiles.allTextContents()).map(Number);
          const sum = nextValues.reduce((value, tile) => value + tile, 0);
          const bottomGroup = findCombination(nextValues.slice(24), 10);
          assert(bottomGroup, 'the bottom two rows contain a group');
          await page.locator('[data-tile="30"]').evaluate((tile) => tile.scrollIntoView({ block: 'center' }));
          assert((await tiles.first().boundingBox()).y < 0, 'grouping starts below the first tile');
          const beforeGroup = await playPosition(page, '.board');
          for (const index of bottomGroup) await page.locator(`[data-tile="${index + 24}"]`).tap();
          assert.equal(await page.locator('.completed-group').count(), 1);
          assert.deepEqual(await playPosition(page, '.board'), beforeGroup, 'completing a group scrolled the board');
          const undo = page.getByRole('button', { name: 'Undo', exact: true });
          await undo.evaluate((button) => button.scrollIntoView({ block: 'center' }));
          const beforeUndo = await playPosition(page, '.actions');
          await undo.tap();
          assert.equal(await page.locator('.completed-group').count(), 0);
          assert.deepEqual(await playPosition(page, '.actions'), beforeUndo, 'undoing a group scrolled the board');
          await total.evaluate((input) => input.scrollIntoView({ block: 'end' }));
          await total.fill(String(sum));
          assert((await tiles.first().boundingBox()).y >= 240, 'the board begins below the visible answer');
          const answerPosition = await playPosition(page, '.answer');
          await total.press('Enter');
          await page.getByText('You did it!', { exact: true }).waitFor();
          assert.deepEqual(await playPosition(page, '.answer'), answerPosition, 'correct answer scrolled');
          await page.clock.runFor(900);
          await page.getByText(lockInCopy, { exact: true }).waitFor();
          assert.deepEqual(await playPosition(page, '.answer'), answerPosition, 'automatic advance scrolled');
          await page.keyboard.press('Tab');
          assert(await total.evaluate((input) => input.matches(':focus')), 'Tab returns to the visible answer');
          await page.addStyleTag({ content: 'html::-webkit-scrollbar { width: 17px; }' });
          for (const testWidth of [320, 730, 781]) {
            await page.setViewportSize({ width: testWidth, height: viewport.height });
            assert(
              await page.evaluate(() => innerWidth - document.documentElement.clientWidth === 17),
              'the native scrollbar must reserve a 17px gutter',
            );
            assert(
              (await tiles.first().boundingBox()).width >= 44,
              `Hard tiles must retain 44px touch targets at ${testWidth}px with a scrollbar`,
            );
          }
          await page.setViewportSize(viewport);
          await page.getByLabel('Difficulty').selectOption('advanced');
          await page.getByText('Find 20s to lock in', { exact: true }).waitFor();
        }
        await assertFits(page);
      }
      await playTenFrame(page, touch, screenshots, width);
      await playNumberBonds(page, touch, screenshots, width);
      await playQuicksum(page, touch, screenshots, width);
      if (!touch) await playArcade(page, false, screenshots, width);
      assert.deepEqual(errors, [], `browser errors at ${width}×${height}`);
      await context.close();
    }
    console.log(`TrainYoBrain browser play passed on desktop and phone (${base}).`);
  } finally {
    if (browser) await browser.close();
    if (site) site.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
