const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const createServer = require('./server.cjs');
const checkFirstVisit = require('./first-visit.cjs');
const { openCustomize, closeCustomize, customize } = require('./customize.cjs');
const { openFilters, filterGames } = require('./filter-games.cjs');
const { findCombination } = require('../src/board.ts');
const { findGroup } = require('../src/game.ts');
const { findBonds } = require('../src/number-bonds.ts');
const { arrayChoicePresets, arrayMaximumPresets } = require('../src/array-multiply.ts');

const lockInCopy = 'Lock in 10s to help.';

async function assertTryAgain(status, attempted, outline = false) {
  await status.getByText('Try again!', { exact: true }).waitFor();
  assert.equal(await status.locator('.retry-icon[aria-hidden=true]').count(), 1);
  assert.equal(
    await status.locator('.try-again').evaluate((element) => getComputedStyle(element).color),
    'rgb(255, 207, 222)',
    'wrong-answer feedback uses the shared alert color',
  );
  assert.equal(await attempted.getAttribute('data-retry'), 'true');
  assert.equal(await attempted.evaluate((element, outline) => {
    const style = getComputedStyle(element);
    return outline ? style.outlineStyle : style.borderTopStyle;
  }, outline), 'dashed');
}

async function assertFits(page, context = 'page') {
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    `${context} overflows horizontally`,
  );
}

async function checkGameplayLayout(browser, home, screenshots) {
  const problems = [];
  for (const [width, height, scale] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 568, 1]]) {
    const phone = width < 500;
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor: scale, hasTouch: phone, isMobile: phone,
      reducedMotion: 'reduce',
    });
    try {
      const picker = page.getByRole('group', { name: 'Choose a game' });
      await page.goto(home);
      const games = await picker.getByRole('radio').evaluateAll((radios) =>
        radios.map((radio) => radio.getAttribute('aria-label')));
      assert.equal(games.length, 10);
      const panelStates = new Set();
      for (const name of games) {
        await page.goto(home);
        const tile = picker.getByRole('radio', { name, exact: true }).locator('..');
        const play = page.getByRole('button', { name: "Let's play", exact: true });
        await (phone ? tile.tap() : tile.click());
        await (phone ? play.tap() : play.click());
        const board = page.locator('.game > .play-area');
        await board.waitFor();
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        const { offset, overflow, panels, sideBelow, game } = await board.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const sides = [...element.parentElement.querySelectorAll(':scope > .side')];
          return {
            offset: box.left + box.width / 2 - innerWidth / 2,
            overflow: document.documentElement.scrollWidth > innerWidth + 1,
            panels: sides.length,
            sideBelow: sides.every((side) => {
              const rect = side.getBoundingClientRect();
              return rect.width > 0 && rect.height > 0 && rect.top >= box.bottom - 1;
            }),
            game: element.dataset.game,
          };
        });
        panelStates.add(Boolean(panels));
        if (Math.abs(offset) > 1 || overflow || !sideBelow) {
          problems.push(`${name} at ${width}px: center offset ${offset}px, overflow=${overflow}, panels below=${sideBelow}`);
        }
        if (screenshots) await page.screenshot({ path: path.join(screenshots, `${width}-${game}.jpg`), quality: 85 });
      }
      assert.equal(panelStates.size, 2, 'layout covers games with and without side panels');
    } finally {
      await page.close();
    }
  }
  assert.deepEqual(problems, [], 'gameplay stays centered and fits with accessible panels below');
}

async function checkLobbyFilter(browser, home) {
  for (const [width, height, scale] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 568, 1]]) {
    const phone = width < 500;
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor: scale, hasTouch: phone, isMobile: phone,
    });
    try {
      await page.goto(home);
      const toggle = page.locator('.training-intro').getByRole('button', { name: /^Filter games/ });
      const filters = page.getByRole('group', { name: 'Filter games' });
      const games = page.getByRole('group', { name: 'Choose a game' }).getByRole('radio');
      const activate = (control) => (phone ? control.tap() : control.click());
      const isFocused = () => toggle.evaluate((element) => element === document.activeElement);
      const assertState = async (name, open) => {
        assert.equal(await toggle.getAttribute('aria-label'), name);
        assert.equal(await toggle.getAttribute('aria-expanded'), String(open));
        assert.equal(await filters.isVisible(), open);
      };
      await toggle.waitFor();
      await assertState('Filter games', false);
      const idle = await toggle.evaluate((element) => getComputedStyle(element).color);
      const toggleBox = await toggle.boundingBox();
      const soundBox = await page.getByRole('switch', { name: 'Sound', exact: true }).boundingBox();
      assert(toggleBox.width >= 44 && toggleBox.height >= 44 && Math.abs(toggleBox.y - soundBox.y) <= 2,
        'the filter button shares the header row');

      await activate(toggle);
      await assertState('Filter games', true);
      await assertFits(page, 'open lobby filters');
      for (const radio of await filters.getByRole('radio').all()) {
        const box = await radio.locator('..').boundingBox();
        assert(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width, 'filters stay reachable');
      }
      await activate(toggle);
      await assertState('Filter games', false);
      assert(await isFocused(), 'the filter button keeps focus when it closes the panel');

      await filterGames(page, 'Reading', activate);
      await assertState('Filter games: Reading', false);
      assert(await isFocused(), 'choosing a filter returns focus to the button');
      assert.notEqual(await toggle.evaluate((element) => getComputedStyle(element).color), idle, 'an active filter is visible');
      assert.equal(await games.count(), 3);

      await toggle.press('Enter');
      await page.keyboard.press('Tab');
      await page.keyboard.press('ArrowLeft');
      await assertState('Filter games: Numbers', true);
      assert.equal(await games.count(), 7);
      await page.keyboard.press('Escape');
      await assertState('Filter games: Numbers', false);
      assert(await isFocused(), 'Escape returns focus to the button');
      await toggle.press('Space');
      await page.keyboard.press('Tab');
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('Enter');
      await assertState('Filter games', false);
      assert(await isFocused(), 'Enter returns focus to the button');
      assert.equal(await games.count(), 10);

      await openFilters(page);
      await activate(page.getByRole('radio', { name: 'GridSum', exact: true }).locator('..'));
      await assertState('Filter games', false);
      await openFilters(page);
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await assertState('Filter games', false);
      assert(await page.getByRole('switch', { name: 'Sound', exact: true }).evaluate((element) => element === document.activeElement),
        'Tab leaves the filters for the next header control');
    } finally {
      await page.close();
    }
  }
}

async function checkLobbyPlayBar(browser, home) {
  for (const [width, height, scale] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 568, 1]]) {
    const phone = width < 500;
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor: scale, hasTouch: phone, isMobile: phone,
    });
    try {
      await page.goto(home);
      const play = page.getByRole('button', { name: "Let's play", exact: true });
      const bar = page.locator('.lobby-play-actions');
      await play.waitFor();
      assert.equal(await page.getByText(/^Free math and word games for kids/).count(), 0);
      assert.equal(await page.getByRole('navigation', { name: 'Game guides' }).count(), 0);
      const sound = page.getByRole('switch', { name: 'Sound', exact: true });
      assert.equal(await sound.count(), 1, 'the lobby has one sound control');
      const soundBox = await sound.boundingBox();
      const menuBox = await page.getByRole('button', { name: 'Menu', exact: true }).boundingBox();
      assert(soundBox && menuBox && soundBox.width >= 44 && soundBox.height >= 44);
      assert(soundBox.x + soundBox.width <= menuBox.x && menuBox.x - soundBox.x - soundBox.width <= 8);
      assert(Math.abs(soundBox.y - menuBox.y) <= 2, 'sound and menu share the header row');
      const headingBox = await page.getByRole('heading', { name: 'Difficulty', exact: true }).boundingBox();
      const customizeTrigger = page.getByRole('button', { name: 'Customize' });
      const customizeBox = await customizeTrigger.boundingBox();
      assert(headingBox && customizeBox && customizeBox.height >= 44);
      assert(headingBox.x + headingBox.width <= customizeBox.x &&
        Math.abs(headingBox.y + headingBox.height / 2 - customizeBox.y - customizeBox.height / 2) <= 2,
        'Difficulty and Customize share a row');
      assert.equal(await page.locator('.lobby-form [type=submit]').count(), 1, 'the lobby has one submit control');
      if (!phone) {
        assert.equal(await bar.evaluate((element) => getComputedStyle(element).position), 'static');
        await assertFits(page, 'desktop lobby');
        continue;
      }

      const picker = page.getByRole('group', { name: 'Choose a game' });
      const assertPinned = async (name) => {
        assert.equal((await bar.textContent()).trim(), "Let's play");
        assert(await page.locator('.game-hero').getByRole('heading', { name, exact: true }).isVisible());
        assert(await picker.getByRole('radio', { name, exact: true }).isChecked());
        const box = await bar.boundingBox();
        assert(box && Math.abs(box.y + box.height - height) <= 1 && box.height < 80, 'the slim bar meets the viewport bottom');
        const button = await play.boundingBox();
        assert(button && button.height >= 44, 'Play keeps its touch target');
        assert(Math.abs(button.x - 16) <= 1 && Math.abs(button.width - (width - 32)) <= 1,
          'Play fills the bar between the side padding');
        await assertFits(page, 'phone lobby');
        return box.y;
      };
      const top = await assertPinned('Quicksum');
      const radios = picker.getByRole('radio');
      assert.equal(await radios.count(), 10);
      await page.evaluate(() => window.scrollTo({ top: document.scrollingElement.scrollHeight, behavior: 'instant' }));
      if (width === 320) assert(await page.evaluate(() => window.scrollY > 0), 'the short lobby scrolls');
      assert.equal(await assertPinned('Quicksum'), top);
      for (const radio of await radios.all()) {
        const name = await radio.getAttribute('aria-label');
        if (name === 'Quicksum' || name === 'Array Multiply') continue;
        await radio.locator('..').tap();
        assert.equal(await assertPinned(name), top);
      }
      await page.getByRole('radio', { name: 'Array Multiply', exact: true }).locator('..').tap();
      assert.equal(await assertPinned('Array Multiply'), top);
      await customizeTrigger.tap();
      assert.equal(await bar.isVisible(), false, 'Customize hides the Play bar');
      await page.getByRole('radio', { name: 'Practice', exact: true }).locator('..').tap();
      const lastSetting = page.getByRole('combobox', { name: 'Answer choices', exact: true });
      await lastSetting.selectOption('8');
      await closeCustomize(page);
      assert(await customizeTrigger.evaluate((button) => button === document.activeElement), 'Customize restores focus');
      assert.match(await page.locator('.lobby-setup-summary').innerText(), /Practice$/);
      assert.doesNotMatch(await page.locator('.lobby-setup-summary').innerText(), /\brounds?\b/);

      const help = page.getByRole('button', { name: 'How to play', exact: true });
      await help.tap();
      await page.getByRole('dialog', { name: 'How to play Array Multiply' }).waitFor();
      assert.equal(await bar.isVisible(), false, 'a modal hides the bar');
      await page.getByRole('button', { name: 'Close', exact: true }).tap();
      await assertPinned('Array Multiply');

      await customizeTrigger.focus();
      await page.keyboard.press('Tab');
      assert(await page.getByRole('group', { name: 'Difficulty' }).getByRole('radio').evaluateAll(
        (radios) => radios.includes(document.activeElement)), 'the presets follow Customize in keyboard order');
      await page.keyboard.press('Tab');
      assert(await play.evaluate((button) => button === document.activeElement && button.matches(':focus-visible')),
        'Play follows the presets in keyboard order with a visible focus indicator');
      await page.keyboard.press('Enter');
      await page.getByRole('button', { name: 'Quit', exact: true }).waitFor();
      assert.equal(await bar.count(), 0, 'starting play removes the lobby bar');
    } finally {
      await page.close();
    }
  }
}

async function checkRetryCue(browser, home) {
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const touch = reducedMotion === 'reduce';
    const page = await browser.newPage({
      viewport: touch ? { width: 320, height: 740 } : { width: 1440, height: 900 },
      hasTouch: touch,
      reducedMotion,
      forcedColors: touch ? 'active' : 'none',
    });
    try {
      await trackSound(page);
      await page.goto(`${home}?game=quicksum`);
      const group = page.getByRole('group', { name: 'Answer choices' });
      const status = page.locator('.quicksum .frame-feedback');
      const total = (await page.locator('#quicksum-numbers').innerText()).split('+').reduce((sum, n) => sum + Number(n), 0);
      const value = (await group.getByRole('button').allTextContents()).map(Number).find((n) => n !== total);
      const wrong = group.getByRole('button', { name: String(value), exact: true });
      const activate = () => touch ? wrong.tap() : wrong.press('Enter');
      const icon = status.locator('.retry-icon');
      const check = async () => {
        await status.getByText('Try again!', { exact: true }).waitFor();
        assert.equal(await icon.getAttribute('aria-hidden'), 'true');
        assert.equal(await wrong.getAttribute('data-retry'), 'true');
        assert.deepEqual(await page.locator('.quicksum').evaluate((section) => {
          const animated = [...section.querySelectorAll('*')].filter((el) =>
            getComputedStyle(el).animationName.split(',').some((name) => name.trim() === 'retry-wiggle'));
          return animated.map((el) => ({ icon: el.matches('.retry-icon'), duration: getComputedStyle(el).animationDuration }));
        }), touch ? [] : [{ icon: true, duration: '0.2s' }]);
        if (touch) {
          assert(await wrong.evaluate((el) => {
            const style = getComputedStyle(el);
            return style.borderTopStyle === 'dashed' && style.borderTopColor !== style.backgroundColor;
          }), 'the attempted control is still marked in forced colors');
        } else {
          assert(await wrong.evaluate((el) => el.matches(':focus-visible')), 'retry preserves keyboard focus');
        }
      };
      await activate();
      await check();
      let offset = await expectNotes(page, 0, [392, 330]);
      await icon.evaluate((el) => { el.setAttribute('data-previous-icon', 'true'); });
      await activate();
      await check();
      assert.equal(await icon.getAttribute('data-previous-icon'), null, 'repeating the same pick restarts the cue');
      offset = await expectNotes(page, offset, [392, 330]);

      const sound = page.getByRole('switch', { name: 'Sound', exact: true });
      await sound.click();
      assert.equal(await sound.isChecked(), false);
      await activate();
      await check();
      assert.equal(await notesPlayed(page), offset, 'muted attempts add no audio notes');
      await assertFits(page);
    } finally {
      await page.close();
    }
  }
}

async function checkGameRules(browser, base, screenshots) {
  const games = [
    ['Quicksum', 'quicksum', /add all the numbers/i],
    ['GridSum', 'grid-sum', /grand total/i],
    ['Ten Frame', 'ten-frame', /empty spaces with dashed outlines/i],
    ['Number Bonds', 'number-bonds', /Rows.*Petals/],
    ['WordMix', 'wordmix', /pick letter tiles in order/i],
    ['Missing Number', 'missing-number', /count up by one/i],
    ['First Letter', 'first-letter', /pick the letter or letter combo the word starts with/i],
    ['Array Multiply', 'array-multiply', /pick the total number of dots/i],
  ];
  const home = new URL('/trainyobrain/', base).href;
  for (const [width, height, scale] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [360, 740, 1], [320, 740, 1]]) {
    const touch = width < 500;
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch,
      reducedMotion: touch ? 'reduce' : 'no-preference',
    });
    try {
      await page.addInitScript(() => {
        let now = 1000;
        performance.now = () => now;
        window.advanceRulesClock = (ms) => { now += ms; };
      });
      const requestedDemos = [];
      page.on('request', (request) => {
        const pathname = new URL(request.url()).pathname;
        if (pathname.includes('/gameplay/')) requestedDemos.push(pathname.split('/').at(-1));
      });
      await page.goto(home);
      const hero = page.locator('.game-hero');
      const art = hero.locator('.game-hero-preview .game-art');
      const preview = hero.locator('.living-artwork');
      const assertStaticHero = async (tiles) => {
        await art.waitFor();
        if (tiles) assert.deepEqual(await art.locator('span').allTextContents(), tiles);
        assert.equal(await preview.count(), 0);
        await assertFits(page, 'static lobby artwork');
      };
      if (touch) await assertStaticHero(['1', '+', '4', '?']);
      else {
        await preview.waitFor();
        await assertFits(page, 'default animated lobby artwork');
      }
      const savedPreviews = () => page.evaluate(() => localStorage.getItem('trainyobrain.animated-previews-flight.v1'));
      assert.equal(await savedPreviews(), null, 'loading the default does not save a preference');
      assert.deepEqual(requestedDemos, [], 'default lobby does not request gameplay media');
      const menu = page.getByRole('button', { name: 'Menu', exact: true });
      const settings = page.getByRole('button', { name: 'Parent settings', exact: true });
      const preference = page.getByRole('checkbox', { name: 'Animated game previews' });
      const togglePreviews = async (wasEnabled) => {
        if (touch) {
          await menu.tap();
          await settings.tap();
          assert.equal(await preference.isChecked(), wasEnabled);
          await preference.locator('..').tap();
        } else {
          await menu.press('Enter');
          await settings.press('Enter');
          await preference.focus();
          assert(await preference.evaluate((element) => element === document.activeElement && element.matches(':focus-visible')));
          assert.equal(await preference.isChecked(), wasEnabled);
          await page.keyboard.press('Space');
        }
        assert.equal(await preference.isChecked(), !wasEnabled);
        await page.getByRole('dialog', { name: 'Parent settings', exact: true }).getByRole('button', { name: 'Close', exact: true }).click();
      };
      await togglePreviews(true);
      await assertStaticHero(['1', '+', '4', '?']);
      await page.reload();
      await assertStaticHero(['1', '+', '4', '?']);
      assert.equal(await savedPreviews(), 'off');
      await page.screenshot({ path: path.join(screenshots, `hero-static-${width}.png`) });
      await togglePreviews(false);
      await page.reload();
      assert.equal(await savedPreviews(), 'on');
      if (touch) await assertStaticHero(['1', '+', '4', '?']);
      else await preview.waitFor();
      if (touch) await page.emulateMedia({ reducedMotion: 'no-preference' });
      const trigger = page.getByRole('button', { name: 'How to play', exact: true });
      const open = async (name, rule, keyboard = !touch) => {
        assert((await trigger.boundingBox()).height >= 44);
        if (keyboard) await trigger.press('Enter');
        else await trigger.tap();
        const dialog = page.getByRole('dialog', { name: `How to play ${name}`, exact: true });
        await dialog.getByText(rule).waitFor();
        const close = dialog.getByRole('button', { name: 'Close', exact: true });
        assert(await close.evaluate((element) => element === document.activeElement), 'Close receives initial focus');
        const box = await dialog.boundingBox();
        assert(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height);
        assert((await close.boundingBox()).height >= 44);
        await assertFits(page, 'rules dialog');
        return { dialog, close };
      };
      const dismiss = async ({ dialog, close }, escape = !touch) => {
        if (escape) await page.keyboard.press('Escape');
        else if (touch) await close.tap();
        else await close.click();
        await dialog.waitFor({ state: 'hidden' });
        assert(await trigger.evaluate((element) => element === document.activeElement), 'focus returns to How to play');
      };
      const play = page.getByRole('button', { name: "Let's play", exact: true });
      const heroSize = () => hero.evaluate((element) => [
        element.offsetWidth / element.closest('.lobby-form').offsetWidth, element.offsetHeight,
      ]);
      const initialSize = await heroSize();
      const results = {
        'quicksum': 'Correct!', 'grid-sum': 'Made 10!', 'ten-frame': '7 + 3 = 10', 'number-bonds': '2 + 3 = 5',
        'wordmix': 'Correct!', 'missing-number': 'Nice! 3, 4, 5.', 'first-letter': 'Correct!', 'array-multiply': 'Nice!',
      };
      const readPreviewStep = (step, selector) => page.waitForFunction(({ step, selector }) => {
        const scene = document.querySelector(`.living-artwork[data-preview-step="${step}"]`);
        return scene && [...scene.querySelectorAll(selector)].map((node) => node.textContent);
      }, { step, selector }, { timeout: 7000 }).then((handle) => handle.jsonValue());
      for (const [name, slug, rule] of games) {
        await page.getByRole('radio', { name, exact: true }).locator('..').click();
        await preview.scrollIntoViewIfNeeded();
        if (name === 'GridSum') {
          const tiles = '.tile[aria-pressed=true]';
          assert.deepEqual(await readPreviewStep(1, tiles), ['7'], '7 is selected before 3');
          assert.deepEqual(await readPreviewStep(2, `${tiles}, .used`), ['7', '3'], '3 gets its own tap before the lock');
          assert.deepEqual(await readPreviewStep(3, '.used[data-group="1"]'), ['7G1', '3G1']);
          await preview.and(page.locator('[data-preview-state=settled]')).waitFor();
        } else if (name === 'Array Multiply' || name === 'WordMix') {
          const entry = name === 'WordMix' ? '.wordmix-slots > span' : '.array-equation > span';
          const expected = name === 'WordMix' ? [['M', '', ''], ['M', 'I', '']] : [['2', '?', '?'], ['2', '3', '?']];
          for (const [i, values] of expected.entries()) {
            assert.deepEqual(await readPreviewStep((i + 1) * 2, entry), values);
          }
        }
        await preview.getByText(results[slug], { exact: true }).waitFor();
        assert(await preview.evaluate((element) => element.inert), 'decorative controls are not interactive');
        const fitsHero = await preview.evaluate((element) => {
          const scene = element.getBoundingClientRect();
          const area = element.parentElement.getBoundingClientRect();
          return scene.top >= area.top && scene.bottom <= area.bottom && scene.width <= area.width
            && element.scrollWidth <= element.clientWidth;
        });
        assert(fitsHero, `${name} artwork fits its hero area at ${width}px`);
        assert.deepEqual(await heroSize(), initialSize, `${name} keeps the lobby hero the same size`);
        await assertFits(page, 'lobby preview');
        await hero.screenshot({ path: path.join(screenshots, `hero-${slug}-${width}.png`) });
        assert.equal(await trigger.count(), 1);
        if (touch) {
          await page.emulateMedia({ reducedMotion: 'reduce' });
          await assertStaticHero();
          assert.deepEqual(await heroSize(), initialSize, 'switching to the still keeps the hero the same size');
        }
        const help = await open(name, rule);
        assert.equal(await help.dialog.locator('img, picture, .living-artwork').count(), 0, 'help shows text only');
        assert.equal(await help.dialog.getByRole('button').count(), 1, 'Close is the only help control');
        assert.deepEqual(requestedDemos, [], 'help does not request gameplay media');
        if (name === 'Quicksum') {
          await page.screenshot({ path: path.join(screenshots, `rules-open-${width}.png`) });
        }
        await dismiss(help);
        assert(await play.isVisible(), 'help does not launch a game');
        assert(await page.getByRole('radio', { name, exact: true }).isChecked(), 'help does not switch games');
        if (touch) await page.emulateMedia({ reducedMotion: 'no-preference' });
      }
      await togglePreviews(true);
      await page.getByRole('radio', { name: 'Array Multiply', exact: true }).locator('..').click();
      await assertStaticHero(['', '', '', '', '', '']);
      for (const [name] of games) {
        await page.getByRole('radio', { name, exact: true }).locator('..').click();
        await assertStaticHero();
      }
      requestedDemos.length = 0;
      await page.reload();
      await assertStaticHero(['1', '+', '4', '?']);
      assert.deepEqual(requestedDemos, [], 'opting out persists without requesting the hero GIF');
      if (width === 1440) {
        await page.evaluate(() => localStorage.setItem('trainyobrain.animated-previews-flight.v1', 'invalid'));
        requestedDemos.length = 0;
        await page.reload();
        await assertStaticHero(['1', '+', '4', '?']);
        assert.deepEqual(requestedDemos, [], 'invalid preference does not request the hero GIF');
        assert(await page.getByText('Feature flights could not be loaded or saved.').isVisible());
      }
      if (touch) {
        await page.getByRole('radio', { name: 'Array Multiply', exact: true }).locator('..').click();
        await page.evaluate(() => window.scrollTo(0, 0));
        const box = await play.boundingBox();
        assert(box && box.y + box.height <= height, 'help keeps Play in the initial phone viewport');
        await play.tap();
        await page.getByRole('heading', { name: 'What multiplication matches?', exact: true }).waitFor();
        assert.equal(await hero.count(), 0, 'starting the selected game removes the lobby preview');
      }
      if (width !== 1440) continue;
      for (const [name, slug, rule] of games) {
        await page.goto(`${home}?game=${slug}`);
        await trigger.waitFor();
        assert.equal(await page.locator('summary').filter({ hasText: /^How to play$/ }).count(), 0,
          `${name} uses the rules dialog without a duplicate sidebar panel`);
        const gridAnswer = numberPicker(page, totalLabel);
        if (slug === 'grid-sum') {
          await gridAnswer.press('ArrowDown');
          assert.equal(await gridAnswer.inputValue(), '0');
        }
        const help = await open(name, rule);
        await dismiss(help, false);
        if (slug === 'grid-sum') {
          assert.equal(await gridAnswer.inputValue(), '0', 'help keeps the pending selection');
          assert.equal(await gridAnswer.getAttribute('aria-invalid'), null, 'help does not check an unconfirmed answer');
          await gridAnswer.press('Enter');
          assert.equal(await gridAnswer.getAttribute('aria-invalid'), 'true', 'the selection is still ready to check');
        }
      }
      await page.goto(home);
      await setLobbyRounds(page, 2);
      await play.click();
      const prompt = page.locator('.quicksum-problem strong');
      const original = await prompt.textContent();
      const advance = (ms) => page.evaluate((duration) => window.advanceRulesClock(duration), ms);
      await advance(200);
      for (const escape of [true, false]) {
        const help = await open('Quicksum', games[0][2]);
        await advance(10000);
        await dismiss(help, escape);
      }
      assert.equal(await prompt.textContent(), original, 'help keeps the current problem');
      await advance(300);
      const choices = page.getByRole('group', { name: 'Answer choices' });
      const answer = async () => {
        const total = (await prompt.textContent()).split(' + ').reduce((sum, addend) => sum + Number(addend), 0);
        await choices.getByRole('button', { name: String(total), exact: true }).click();
      };
      await answer();
      await page.getByRole('status').getByText('0.5s', { exact: true }).waitFor();
      const holdHelp = async () => {
        const help = await open('Quicksum', games[0][2]);
        await new Promise((resolve) => setTimeout(resolve, 1100));
        assert(await help.dialog.isVisible(), 'help stays open past the celebration delay');
        return help;
      };
      const betweenRounds = await holdHelp();
      assert.equal(await prompt.textContent(), original, 'the solved round remains behind help');
      await dismiss(betweenRounds);
      await choices.locator('button:enabled').first().waitFor();
      await advance(500);
      await answer();
      const afterLastRound = await holdHelp();
      assert.equal(await page.locator('.arcade-summary').count(), 0, 'the summary waits for help to close');
      await dismiss(afterLastRound, false);
      await page.getByRole('heading', { name: /^Arcade complete!/ }).waitFor();
    } finally {
      await page.close();
    }
  }
}

async function checkHeaderAndQuicksum(browser, base) {
  const games = [
    ['GridSum', 'grid-sum'],
    ['Ten Frame', 'ten-frame'],
    ['Number Bonds', 'number-bonds'],
    ['Quicksum', 'quicksum'],
    ['WordMix', 'wordmix'],
    ['First Letter', 'first-letter'],
  ];
  for (const width of [320, 390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 500 });
    await page.addInitScript(() => {
      Math.random = () => 0.99999;
    });
    const home = new URL('/trainyobrain/', base).href;
    await page.goto(home);
    await page.locator('.training-home').waitFor();
    // The Main Branch header is checked in caltseng/churchtree. Here the standalone header keeps only its
    // screen-reader title: the lobby lockup, Quit and Back to Home replace the old link strip.
    const verify = async () => {
      assert.equal(await page.getByRole('button', { name: 'Games', exact: true, includeHidden: true }).count(), 0);
      assert.equal(await page.getByRole('heading', { level: 1, name: /^TrainYoBrain/ }).count(), 1);
      assert.equal(await page.getByRole('navigation', { name: 'Direct game links' }).count(), 0);
      const header = await page.locator('#standalone-header').boundingBox();
      assert(header && header.height <= 1, 'the hidden header reserves no space');
      await assertFits(page);
    };
    await verify();
    await page.getByText(/Arcade · 10 rounds$/).waitFor();
    let lastMode = 'Arcade';
    for (const [name, slug] of games) {
      await page.goto(`${home}?game=${slug}`);
      await page.locator('.play-area').waitFor();
      assert.equal(await page.locator('.arcade-progress').count(), 0, 'direct links still open Practice');
      assert(await page.getByRole('button', { name: 'Quit', exact: true }).isVisible(), `${name} direct play offers Quit`);
      await verify();
      for (const mode of ['Arcade', 'Practice']) {
        await page.goto(home);
        await verify();
        const choice = page.getByRole('radio', { name, exact: true });
        await choice.check({ force: true });
        await customize(page, async (dialog) => {
          assert(await dialog.getByRole('radio', { name: lastMode, exact: true }).isChecked(), `${name} restores the saved play mode`);
          await dialog.getByRole('radio', { name: mode, exact: true }).locator('..').click();
        });
        lastMode = mode;
        await page.getByRole('button', { name: "Let's play", exact: true }).click();
        await page.locator('.play-area').waitFor();
        assert(await page.getByRole('button', { name: 'Quit', exact: true }).isVisible(), `${name} ${mode} play offers Quit`);
        if (mode === 'Arcade') {
          const rounds = slug === 'grid-sum' ? 5 : 10;
          await page.getByRole('status').filter({ hasText: `0 of ${rounds} rounds completed` }).waitFor();
        } else {
          assert.equal(await page.locator('.arcade-progress').count(), 0, `${name} still starts Practice`);
        }
        await verify();
      }
    }
    await page.goto(`${home}?game=quicksum`);
    const prompt = page.locator('.quicksum-problem strong');
    await prompt.waitFor();
    let metrics = await prompt.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        font: parseFloat(style.fontSize),
        height: el.getBoundingClientRect().height,
        line: parseFloat(style.lineHeight),
      };
    });
    assert(
      metrics.font >= (width >= 1280 ? 44 : width === 390 ? 40 : 0),
      `default problem font at ${width}px: ${JSON.stringify(metrics)}`,
    );
    assert(
      metrics.height <= metrics.line + 1,
      `default problem must fit on one line at ${width}px: ${JSON.stringify(metrics)}`,
    );
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 1000));
    const total = (await prompt.textContent()).split(' + ').reduce((sum, number) => sum + Number(number), 0);
    await page.locator('.quicksum-choices').getByRole('button', { name: String(total), exact: true }).click();
    const badge = page.locator('.correct-badge');
    await badge.waitFor();
    const position = await badge.evaluate((element) => {
      for (const animation of element.getAnimations()) {
        animation.pause();
        animation.currentTime = 300;
      }
      return element.getBoundingClientRect().top;
    });
    assert(position >= (await prompt.boundingBox()).y + metrics.height, 'the badge clears the one-line sum');
    await assertFits(page);
    await page.clock.runFor(900);
    await page.clock.resume();
    await page.getByText('Game settings', { exact: true }).click();
    await page.getByLabel('Numbers to add').selectOption('8');
    await setPickerValue(page, 'Maximum number', 100);
    await page.getByRole('button', { name: 'Apply settings', exact: true }).click();
    assert.equal(await prompt.textContent(), Array(8).fill('100').join(' + '));
    metrics = await prompt.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        font: parseFloat(style.fontSize),
        height: el.getBoundingClientRect().height,
        line: parseFloat(style.lineHeight),
      };
    });
    assert(metrics.font >= 28 && metrics.height > metrics.line, 'long problems wrap at readable size');
    await assertFits(page);
    const choices = page.locator('.quicksum-choices');
    const before = await choices.boundingBox();
    await page.evaluate(() => {
      Math.random = () => 0;
    });
    await choices.getByRole('button', { name: '800', exact: true }).click();
    await page.waitForTimeout(1000);
    assert.equal(await prompt.textContent(), Array(8).fill('1').join(' + '));
    const after = await choices.boundingBox();
    assert.equal(after.y, before.y, 'answer position stays fixed between problems');
    await page.close();
  }
}

function numberPicker(page, label) {
  return page.getByRole('combobox', { name: label, exact: true });
}

const totalLabel = 'Total';

async function assertPickerTargets(page, label) {
  const metrics = await numberPicker(page, label).evaluate((select) => ({
    width: select.getBoundingClientRect().width,
    height: select.getBoundingClientRect().height,
    font: parseFloat(getComputedStyle(select).fontSize),
  }));
  assert(metrics.width >= 44 && metrics.height >= 44 && metrics.font >= 16, `${label} needs a readable touch target`);
}

async function pickerValue(page, label) {
  const value = await numberPicker(page, label).inputValue();
  return value === '' ? null : Number(value);
}

async function setPickerValue(page, label, value) {
  await numberPicker(page, label).focus();
  await numberPicker(page, label).selectOption(String(value));
  assert.equal(await pickerValue(page, label), value);
}

function setLobbyRounds(page, value) {
  return customize(page, () => setPickerValue(page, 'Rounds', value));
}

async function lobbyRounds(page) {
  await openCustomize(page);
  const value = await pickerValue(page, 'Rounds');
  await closeCustomize(page, 'Cancel');
  return value;
}

function setLobbyMode(page, name) {
  return customize(page, (dialog) => dialog.getByRole('radio', { name, exact: true }).locator('..').click());
}

// Number Bonds offers preset maximums; Custom reveals a picker for any other maximum.
const bondMaximumPresets = [10, 20, 50];
const bondMaximumGroup = (page) => page.getByRole('group', { name: 'Maximum number', exact: true });

async function bondMaximum(page) {
  const group = bondMaximumGroup(page);
  if (await group.getByRole('radio', { name: 'Custom', exact: true }).isChecked()) return pickerValue(page, 'Custom maximum');
  for (const preset of bondMaximumPresets) {
    if (await group.getByRole('radio', { name: String(preset), exact: true }).isChecked()) return preset;
  }
  return null;
}

async function setBondMaximum(page, value) {
  const group = bondMaximumGroup(page);
  const preset = bondMaximumPresets.includes(value);
  await group.getByRole('radio', { name: preset ? String(value) : 'Custom', exact: true }).locator('..').click();
  if (!preset) await setPickerValue(page, 'Custom maximum', value);
  assert.equal(await bondMaximum(page), value);
}

async function assertBoardFill(board, size) {
  assert.equal(await board.locator('select, .sum-note').count(), 0, 'the board has no scratch sum boxes');
  const boardBox = await board.boundingBox();
  const tiles = board.locator('.tile');
  assert.equal(await tiles.count(), size * size);
  const first = await tiles.first().boundingBox();
  const last = await tiles.last().boundingBox();
  assert(Math.abs(first.x - boardBox.x) <= 1 && Math.abs(first.y - boardBox.y) <= 1, 'tiles start at the board corner');
  assert(Math.abs(last.x + last.width - (boardBox.x + boardBox.width)) <= 1, 'tiles fill the board width');
  assert(Math.abs(last.y + last.height - (boardBox.y + boardBox.height)) <= 1, 'tiles fill the board height');
  assert(
    await tiles.evaluateAll((elements) =>
      elements.every((element) => {
        const { width, height } = element.getBoundingClientRect();
        return width >= 44 && height >= 44;
      }),
    ),
    'tiles need touch-sized targets',
  );
  assert(
    await board.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    'the page must not scroll horizontally',
  );
}

function playPosition(page, selector) {
  return page.evaluate((selector) => {
    const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
    return { x, y, width, height, scrollX, scrollY };
  }, selector);
}

function assertSteadyGridPosition(actual, expected, message) {
  const { y: actualY, ...actualGeometry } = actual;
  const { y: expectedY, ...expectedGeometry } = expected;
  assert.deepEqual(actualGeometry, expectedGeometry, message);
  // Allow subpixel vertical layout differences without allowing any viewport scroll.
  assert(Math.abs(actualY - expectedY) < 1, `${message}: y changed from ${expectedY} to ${actualY}`);
}

async function checkGridColors(browser, base, screenshots) {
  for (const [name, width, height, scale] of [
    ['desktop', 1440, 900, 1],
    ['scaled', 1227, 870, 1.5],
    ['phone', 390, 844, 1],
    ['small-phone', 320, 740, 1],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: scale,
      hasTouch: width < 500,
      reducedMotion: 'reduce',
    });
    try {
      // A random draw of zero generates 18 pairs of 1 and 9, then rotates the board by one.
      await page.addInitScript(() => { Math.random = () => 0; });
      await page.goto(new URL('/trainyobrain/?game=grid-sum', base).href);
      await page.getByText('Game settings', { exact: true }).click();
      await page.getByLabel('Difficulty').selectOption('hard');
      await page.getByLabel('Board mode').selectOption('perfect');
      const board = page.getByRole('group', { name: 'Number board' });
      const tile = (index) => board.locator(`[data-tile="${index}"]`);
      const background = (element) => element.evaluate((el) => getComputedStyle(el).backgroundColor);
      await tile(0).focus();
      await page.keyboard.press('ArrowRight');
      assert(await tile(1).evaluate((el) => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle === 'solid'));
      const activeFill = await background(tile(1));
      await tile(1).press('Space');
      const selectedFill = await background(tile(1));
      await page.getByRole('button', { name: 'Hint', exact: true }).click();
      assert.equal(await background(board.locator('[data-hinted=true]').first()), activeFill);
      await assertBoardFill(board, 6);

      const groups = () => page.evaluate(() => {
        const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const luminance = (color) => {
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          const rgb = Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3).map((n) => n / 255);
          const [r, g, b] = rgb.map((n) => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const appearance = (el) => {
          const style = getComputedStyle(el);
          const fill = style.backgroundColor;
          const bg = luminance(fill);
          const contrast = Math.min(...[el, ...el.children].map((part) => {
            const fg = luminance(getComputedStyle(part).color);
            return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
          }));
          return { fill, edge: style.borderInlineStartColor, pattern: style.borderInlineStartStyle, contrast };
        };
        return Array.from(document.querySelectorAll('.completed-group'), (entry) => {
          const id = entry.dataset.group;
          const tiles = Array.from(document.querySelectorAll(`.used[data-group="${id}"]`));
          return {
            bank: appearance(entry),
            tiles: tiles.map(appearance),
            labels: tiles.map((tile) => tile.querySelector('small').textContent),
          };
        });
      });
      for (let index = 1; index < 36; index += 2) {
        await tile(index).click();
        await tile((index + 1) % 36).click();
      }
      const full = await groups();
      assert.equal(full.length, 18);
      assert.equal(new Set(full.map(({ bank }) => bank.fill)).size, 18, 'rendered group fills must be unique');
      assert.equal(new Set(full.map(({ bank }) => bank.edge)).size, 18, 'rendered group edges must be unique');
      assert(new Set(full.map(({ bank }) => bank.pattern)).size > 1, 'edges should provide a non-color cue');
      for (const [index, { bank, tiles, labels }] of full.entries()) {
        assert.equal(tiles.length, 2);
        assert.deepEqual(labels, [`G${index + 1}`, `G${index + 1}`]);
        for (const tile of tiles) {
          assert.deepEqual([tile.fill, tile.edge, tile.pattern], [bank.fill, bank.edge, bank.pattern]);
          assert(tile.contrast >= 4.5, `G${index + 1} tile text must meet AA contrast`);
        }
        assert(bank.contrast >= 4.5, `Group ${index + 1} bank text must meet AA contrast`);
        assert(![activeFill, selectedFill].includes(bank.fill), 'group fills must differ from active, hinted and selected tiles');
      }
      await assertFits(page);
      if (name === 'desktop' || name === 'phone') {
        await page.evaluate(() => scrollTo(0, 0));
        await page.mouse.move(0, 0);
        await page.screenshot({ path: path.join(screenshots, `gridsum-after-${name}.png`) });
      }
      await page.getByRole('button', { name: 'Undo', exact: true }).click();
      assert.deepEqual(await groups(), full.slice(0, -1), 'undo must not recolor surviving groups');
      assert.equal(await board.locator('.used').count(), 34);
      assert.equal(await background(tile(35)), activeFill);
      await tile(35).click();
      await tile(0).click();
      assert.deepEqual(await groups(), full, 'adding a group back must not recolor earlier groups');
    } finally {
      await page.close();
    }
  }
}

function waitForGridSoundSave(page, enabled) {
  return page.waitForFunction((enabled) => {
    const preferences = JSON.parse(localStorage.getItem('trainyobrain.make-10.v1'))?.preferences;
    return preferences?.soundChosen === true && preferences.sound === enabled;
  }, enabled, { polling: 50 });
}

async function play(page, screenshots) {
  const board = page.getByRole('group', { name: 'Number board' });
  const tile = (index) => board.locator(`[data-tile="${index}"]`);
  const tiles = board.locator('[data-tile]');
  const initial = await tiles.allTextContents();
  assert.equal(initial.length, 16);
  assert.equal(await board.locator('[data-group]').count(), 0, 'uncompleted tiles must be neutral');
  assert.equal(
    new Set(await tiles.evaluateAll((tiles) => tiles.map((tile) => getComputedStyle(tile).backgroundColor))).size,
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
  assert.equal(await page.locator('.grid-sum-prompt strong').textContent(), initial[1]);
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
    await page.locator('.grid-sum-prompt').innerText(),
    `${values[first]} + ${values[second]}`,
    'unfinished selections show the addends without their sum',
  );
  await tile(second).click();
  assert.equal(await tile(second).getAttribute('aria-pressed'), 'false');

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
    assert.equal(await used.getAttribute('data-group'), '1');
    assert.equal(
      await used.evaluate((element) => getComputedStyle(element).backgroundColor),
      await page.locator('.completed-group').evaluate((element) => getComputedStyle(element).backgroundColor),
    );
    assert.notEqual(
      await used.evaluate((element) => getComputedStyle(element).color),
      await tile(survivor).evaluate((element) => getComputedStyle(element).color),
      'used numbers should not use the active tile text color',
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
  assert.deepEqual(await tiles.allTextContents(), initial);
  assert.equal(await board.locator('[data-group]').count(), 0, 'undo must remove group colors');

  const remaining = initial.map(Number);
  let groups = 0;
  for (let group; (group = findGroup(remaining, 10)); groups++) {
    const afterGroup = remaining.map((value, index) => group.includes(index) ? null : value);
    if (!findGroup(afterGroup, 10)) {
      await page.screenshot({ path: path.join(screenshots, 'grid-total-before-1440.png') });
    }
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
  assert(
    await board.locator('button[tabindex="0"]').evaluate((element) => element === document.activeElement),
    'keyboard grouping should leave focus on an unused tile, not the total entry',
  );
  assert.equal(await pickerValue(page, totalLabel), null);
  assert.equal(await page.getByText('Add the leftover tiles', { exact: true }).count(), 0);
  assert.equal(await page.getByText('Tiles left', { exact: true }).count(), 0);
  assert.equal(await page.locator('.grid-sum-prompt strong').textContent(), 'Add up every tile.');
  assert.equal(await board.locator('.tile').count(), initial.length, 'all original numbers remain visible');
  await page.screenshot({ path: path.join(screenshots, 'grid-total-after-1440.png') });
  await setPickerValue(page, totalLabel, groups * 10 + leftover + 1);
  await assertTryAgain(page.locator('.answer-status'), numberPicker(page, totalLabel));
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
  await page.screenshot({ path: path.join(screenshots, 'after-total-1440.png'), fullPage: true });
  await numberPicker(page, totalLabel).selectOption(String(groups * 10 + leftover));
  await page.getByText(/Board: \d+:\d{2} · Final answer:/).waitFor();
  assert.equal(await page.locator('.correct-celebration[data-board=grid]').count(), 1);
  assert.equal(await page.locator('.personal-best').count(), 0, 'a first board time quietly sets the mark');
  assert.equal(await page.locator('.completed-group').count(), groups);
  await page.clock.runFor(900);
  await page.getByText(lockInCopy, { exact: true }).waitFor();
  assert.equal(await page.locator('.completed-group').count(), 0, 'correct total automatically starts a new board');
  assert.equal(await timer.textContent(), '0:00', 'celebration does not start the new board clock');
  assert(await board.locator('button[tabindex="0"]').evaluate((element) => element === document.activeElement));

  await stale.getByRole('button', { name: 'New game' }).click();
  await stale.getByText('Game settings', { exact: true }).click();
  await stale.getByLabel('Play style').selectOption('timed');
  await stale.getByRole('switch', { name: 'Sound' }).click();
  await waitForGridSoundSave(stale, false);
  await stale.close();
  await page.reload();
  await page.getByText('Game settings', { exact: true }).click();
  assert.equal(await page.getByLabel('Play style').inputValue(), 'timed');
  const sound = page.getByRole('switch', { name: 'Sound' });
  assert.equal(await sound.isChecked(), false);
  await page.getByText(/Beat your best:/).waitFor();
  await page.getByText('My records', { exact: true }).click();
  assert.equal(
    await page.getByText('Boards solved', { exact: true }).locator('xpath=following-sibling::dd').textContent(),
    '1',
  );
  const best = page.getByText('Fastest grand-total answer', { exact: true }).locator('xpath=following-sibling::dd');
  assert.match(await best.textContent(), /^\d+\.\ds$/);
  await sound.click();
  await waitForGridSoundSave(page, true);
}

async function playTenFrame(page, touch, screenshots, width) {
  await page.goto(new URL('?game=ten-frame', page.url()).href);
  await page.getByRole('heading', { name: 'TrainYoBrain · Ten Frame', exact: true }).waitFor();
  assert.equal(await page.locator('h1').count(), 1);
  const frame = page.locator('.dot-frame');
  const filledDots = frame.locator('.frame-dot:not(.missing)');
  const emptySpaces = frame.locator('.frame-dot.missing');
  const count = () => filledDots.count();
  const assertFrameOutlines = async (hasDots, hasEmptySpaces) => {
    const dotStyle = () => filledDots.first().evaluate((dot) => {
      const { outlineStyle, outlineWidth, outlineColor, backgroundColor } = getComputedStyle(dot);
      return { outlineStyle, outlineWidth, outlineColor, backgroundColor };
    });
    if (hasDots) assert.equal((await dotStyle()).outlineStyle, 'none');
    await page.emulateMedia({ forcedColors: 'active' });
    try {
      if (hasDots) {
        const style = await dotStyle();
        assert.equal(style.outlineStyle, 'solid');
        assert.equal(style.outlineWidth, '2px');
        assert.notEqual(style.outlineColor, style.backgroundColor, 'the filled dot must contrast with its background');
      }
      if (hasEmptySpaces) {
        assert.deepEqual(await emptySpaces.first().evaluate((space) => {
          const { borderTopStyle, outlineStyle } = getComputedStyle(space);
          return [borderTopStyle, outlineStyle];
        }), ['dashed', 'none']);
      }
    } finally {
      await page.emulateMedia({ forcedColors: 'none' });
    }
  };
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
          .evaluateAll((cells) => cells.map((cell) => Boolean(cell.querySelector('.frame-dot:not(.missing)')))),
        Array.from({ length: size }, (_, index) => index < initial),
        'dots must fill top row first, from left to right',
      );
      assert.equal(await emptySpaces.count(), mode === 'missing' ? size - initial : 0);
      await assertFrameOutlines(initial > 0, mode === 'missing');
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
      await assertTryAgain(status, choice(wrong));
      assert.deepEqual(await playPosition(page, '.frame-choices'), position, 'wrong answer moved the choices');
      assert.equal(await count(), initial, 'wrong answers keep the same frame');
      assert.equal(await frame.locator('.frame-dot.missing').count(), mode === 'missing' ? size - initial : 0);
      if (touch) await choice(correct).tap();
      else await page.keyboard.down(key(correct));
      assert.match(await status.textContent(), new RegExp(`${initial} \\+ ${size - initial} = ${size}`));
      assert.deepEqual(await playPosition(page, '.frame-choices'), position, 'correct answer moved the choices');
      assert.equal(await frame.locator('.frame-dot.missing').count(), size - initial);
      assert.equal(await page.locator('.correct-celebration[data-board=frame]').count(), 1);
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
      if (initial === 0) await assertFrameOutlines(true, false);
      const nextAnswer = mode === 'missing' ? size - following : following;
      await page.clock.runFor(200);
      if (touch) await choice(nextAnswer).tap();
      else await page.keyboard.press(key(nextAnswer));
      const record = page
        .getByText(`${size}-frame · ${mode === 'count' ? 'Count dots' : `Missing from ${size}`}`, { exact: true })
        .locator('xpath=following-sibling::dd');
      await record.filter({ hasText: /\d/ }).waitFor();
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
  await page.goto(new URL('?game=grid-sum', page.url()).href);
  await page.getByRole('heading', { name: 'TrainYoBrain · GridSum', exact: true }).waitFor();
}

async function playNumberBonds(page, touch, screenshots, width) {
  await page.goto(new URL('?game=number-bonds', page.url()).href);
  await page.getByRole('heading', { name: 'TrainYoBrain · Number Bonds', exact: true }).waitFor();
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
  assert(await board.evaluate((element) => element.classList.contains('petal-board')), 'fresh visits play Petals');
  await page.getByText('Game settings', { exact: true }).click();
  assert.equal(await page.getByLabel('Layout').inputValue(), 'petals', 'Petals is the default layout');
  await page.getByLabel('Layout').selectOption('rows');
  await page.getByRole('button', { name: 'Apply settings', exact: true }).click();
  await page.getByText('Game settings', { exact: true }).click();
  await page.evaluate(() => scrollTo(0, 0));
  let values = await numbers();
  assert.equal(values.length, 5);
  assert(values.every((value) => value >= 1 && value <= 10));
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
  assert.equal(await page.locator('.correct-celebration[data-board=rows]').count(), 1);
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
  await record().filter({ hasText: /\d/ }).waitFor();
  assert.equal(await record().textContent(), '0.5s');
  values = await numbers();
  const nextBond = findBonds(values)[0];
  await page.clock.runFor(200);
  const bestPosition = await playPosition(page, '.bond-board');
  for (const index of nextBond) await pick(index);
  await status.filter({ hasText: 'Personal best!' }).waitFor();
  assert.match(await status.textContent(), /0.2s.*Personal best!/, 'timing must exclude celebration');
  assert.equal(await record().textContent(), '0.2s');
  const personalBest = page.locator('.personal-best');
  assert.equal(await personalBest.count(), 1, 'beating 0.5s is a personal best');
  assert.equal(await page.locator('.correct-celebration').count(), 0, 'the personal best replaces the usual celebration');
  assert.equal(await personalBest.getAttribute('aria-hidden'), 'true', 'the status announces it once');
  assert.equal(await personalBest.locator('text').allTextContents().then((text) => text.join(' / ')), 'Personal best / 0.2s');
  assert.deepEqual(await playPosition(page, '.bond-board'), bestPosition, 'the personal best moved the board');
  const bestAnimations = () => personalBest.evaluate((overlay) => overlay.getAnimations({ subtree: true }).length);
  if (touch) assert.equal(await bestAnimations(), 0, 'reduced motion shows a still pose');
  else assert((await bestAnimations()) > 0, 'the personal best is animated');
  await assertFits(page);
  await page.screenshot({ path: path.join(screenshots, `number-bonds-personal-best-${width}.png`), fullPage: true });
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
  await assertTryAgain(status, board, true);
  assert.equal(await board.locator('button[data-retry]').count(), 0, 'mark the trio, not its individual tiles');
  assert.equal(await board.locator('button:disabled').count(), 0);
  for (const index of wrong) await pick(index);
  for (const index of solution) await pick(index);
  assert.match(await status.textContent(), /You found it/);
  assert.equal(
    await board
      .locator('button:not([aria-pressed=true])')
      .first()
      .evaluate((element) => getComputedStyle(element).opacity),
    '0.53',
    'unchosen tiles dim after a solve, like the other games',
  );
  assert.equal(await record().textContent(), '0.2s', 'retried solves do not replace first-try records');
  assert.equal(await page.locator('.personal-best').count(), 0, 'retried solves are never personal bests');

  await page.getByText('Game settings', { exact: true }).click();
  assert.equal(await bondMaximum(page), 10, 'Number Bonds defaults to a maximum of 10');
  assert.equal(await numberPicker(page, 'Custom maximum').count(), 0, 'the custom picker stays hidden until Custom is chosen');
  for (const choice of await bondMaximumGroup(page).locator('.max-choices span').all()) {
    assert((await choice.boundingBox()).height >= 44, 'maximum choices need 44px touch targets');
  }
  await assertFits(page);
  await page.screenshot({ path: path.join(screenshots, `number-bonds-maximum-${width}.png`), fullPage: true });
  const settings = async (tiles, maximum) => {
    await page.getByLabel('Tiles to show').selectOption(String(tiles));
    await setBondMaximum(page, maximum);
    await page.getByRole('button', { name: 'Apply settings', exact: true }).click();
  };
  await settings(8, 3);
  await page
    .getByRole('alert')
    .filter({ hasText: /at least 13/ })
    .waitFor();
  assert.equal(await board.getByRole('button').count(), 0);
  assert.equal(await bondMaximum(page), 3);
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
  assert.equal(await bondMaximum(page), 3, 'a saved custom maximum reopens with Custom selected');
  await settings(5, 10);
  await page.getByText('My records', { exact: true }).click();
  assert.equal(await record().textContent(), '0.2s', 'original settings records survive reload and settings changes');

  await page.getByLabel('Layout').selectOption('petals');
  await page.getByRole('button', { name: 'Apply settings', exact: true }).click();
  assert.equal(await record().textContent(), '0.2s', 'changing only the layout keeps best times');
  for (const tiles of [5, 3, 8]) {
    if (tiles !== 5) await settings(tiles, 100);
    await assertPetals(page, board, tiles, width);
    await page.screenshot({ path: path.join(screenshots, `number-bonds-petals-${tiles}-${width}.png`), fullPage: true });
  }
  await tile(0).focus();
  for (const [key, index] of [
    ['ArrowRight', 1],
    ['ArrowDown', 2],
    ['ArrowLeft', 1],
    ['ArrowUp', 0],
    ['ArrowLeft', 7],
    ['ArrowRight', 0],
  ]) {
    await page.keyboard.press(key);
    assert(await tile(index).evaluate((element) => element.matches(':focus-visible')), `${key} goes around the flower`);
  }
  values = await numbers();
  const petalBond = findBonds(values)[0];
  const petalPosition = await playPosition(page, '.bond-board');
  for (const index of petalBond.slice(0, 2)) await pick(index);
  await page.screenshot({ path: path.join(screenshots, `number-bonds-petals-selected-${width}.png`), fullPage: true });
  await pick(petalBond[2]);
  assert.match(await status.textContent(), /You found it/);
  assert.equal(await page.locator('.correct-celebration[data-board=petals]').count(), 1);
  assert.equal(await board.locator('button:disabled').count(), 8);
  await page.screenshot({ path: path.join(screenshots, `number-bonds-petals-success-${width}.png`), fullPage: true });
  await page.clock.runFor(900);
  assert.equal(await status.textContent(), '0 of 3 selected');
  assert.deepEqual(await playPosition(page, '.bond-board'), petalPosition, 'next flower moved the board');
  await page.reload();
  await page.getByRole('button', { name: 'Start', exact: true }).waitFor();
  await page.getByText('Game settings', { exact: true }).click();
  assert.equal(await page.getByLabel('Layout').inputValue(), 'petals', 'layout is saved');
  await page.getByLabel('Layout').selectOption('rows');
  await settings(5, 10);
  await page.getByText('My records', { exact: true }).click();
  assert.equal(await record().textContent(), '0.2s');
}

// Petals sit clockwise from the top, apart from each other, inside the page and with upright, readable numbers.
async function assertPetals(page, board, count, width) {
  assert.equal(await board.evaluate((element) => element.classList.contains('petal-board')), true);
  assert.equal(await board.getByRole('button').count(), count);
  await board.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await assertFits(page);
  const problems = await board.evaluate((element) => {
    const found = [];
    const buttons = [...element.querySelectorAll('button')];
    const centers = buttons.map((button) => {
      const { left, top, width, height } = button.getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2 };
    });
    const flower = element.getBoundingClientRect();
    const middle = { x: flower.left + flower.width / 2, y: flower.top + flower.height / 2 };
    buttons.forEach((button, index) => {
      const rect = button.getBoundingClientRect();
      if (button.offsetWidth < 44 || button.offsetHeight < 44) found.push(`petal ${index} is under 44px`);
      if (rect.left < 0 || rect.right > innerWidth) found.push(`petal ${index} leaves the page`);
      const hit = document.elementFromPoint(centers[index].x, centers[index].y)?.closest('button');
      if (hit !== button) found.push(`petal ${index} is covered`);
      const next = centers[(index + 1) % buttons.length];
      const gap = document.elementFromPoint((centers[index].x + next.x) / 2, (centers[index].y + next.y) / 2);
      if (gap?.closest('button')) found.push(`petals ${index} and ${(index + 1) % buttons.length} touch`);
      const angle = Math.atan2(centers[index].x - middle.x, middle.y - centers[index].y);
      const expected = (index * 2 * Math.PI) / buttons.length;
      const turn = Math.abs(((angle - expected + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      if (turn > 0.05) found.push(`petal ${index} is out of clockwise order`);
      const label = button.querySelector('span');
      const original = label.textContent;
      label.textContent = '100';
      const text = label.getBoundingClientRect();
      if (Math.abs(text.width - label.offsetWidth) > 1) found.push(`petal ${index} number is not upright`);
      for (const [x, y] of [
        [text.left + 1, text.top + 1],
        [text.right - 1, text.top + 1],
        [text.left + 1, text.bottom - 1],
        [text.right - 1, text.bottom - 1],
      ]) {
        if (document.elementFromPoint(x, y)?.closest('button') !== button) found.push(`100 overflows petal ${index}`);
      }
      label.textContent = original;
    });
    return found;
  });
  assert.deepEqual(problems, [], `${count} petals at ${width}px`);
}

async function playQuicksum(page, touch, screenshots, width) {
  await page.goto(new URL('?game=quicksum', page.url()).href);
  await page.getByRole('heading', { name: 'TrainYoBrain · Quicksum', exact: true }).waitFor();
  assert.match(await page.title(), /^Quicksum · TrainYoBrain/);
  const expression = page.locator('#quicksum-numbers');
  const status = page.locator('.quicksum [role=status]');
  const group = page.getByRole('group', { name: 'Answer choices' });
  const choices = group.getByRole('button');
  await choices.first().waitFor();
  const addends = () => expression.innerText().then((text) => text.split(' + ').map(Number));
  const numbers = await addends();
  assert.equal(numbers.length, 3);
  assert(numbers.every((number) => number >= 1 && number <= 9));
  const total = numbers.reduce((sum, number) => sum + number);
  const options = (await choices.allTextContents()).map(Number);
  assert.equal(options.length, 4);
  assert.equal(new Set(options).size, 4);
  assert(options.includes(total));
  await assertFits(page);
  await page.screenshot({ path: path.join(screenshots, `quicksum-${width}.png`) });

  const wrong = group.getByRole('button', { name: String(options.find((option) => option !== total)), exact: true });
  if (touch) await wrong.tap();
  else await wrong.press('Space');
  await assertTryAgain(status, wrong);
  assert.deepEqual(await addends(), numbers, 'a wrong answer must not advance the problem');
  const correct = group.getByRole('button', { name: String(total), exact: true });
  await page.clock.runFor(300);
  if (touch) {
    const box = await correct.boundingBox();
    assert(box.width >= 44 && box.height >= 44, 'choices must retain touch-sized targets');
    await correct.tap();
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
  assert.equal(await page.getByLabel('Numbers to add').inputValue(), '3');
  assert.equal(await pickerValue(page, 'Maximum number'), 9);
  await page.getByLabel('Numbers to add').selectOption('8');
  await setPickerValue(page, 'Maximum number', 1);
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
  const widths = viewport.width === 390 ? [390, 430, 560] : viewport.width === 1440 ? [1440, 790, 768] : [viewport.width];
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
        .locator('.shelf-art:visible')
        .evaluateAll((elements) => elements.map((element) => {
          const { width, height } = element.getBoundingClientRect();
          return { width, height };
        }));
      assert(tiles.every((tile) => tile.width >= 44), `shelf targets are too narrow at ${width}px`);
      assert.equal(tiles.length, 10, `complete tile count at ${width}px`);
      const heights = tiles.map((tile) => tile.height);
      assert(
        Math.max(...heights) - Math.min(...heights) < 0.1,
        `shelf tile heights differ on ${name} at ${width}px: ${heights.join(', ')}`,
      );
      if (width === 390) {
        const slug = name.toLowerCase().replaceAll(' ', '-');
        await page.screenshot({ path: path.join(screenshots, `training-lobby-${slug}-390.png`), fullPage: true });
      }
    }
  }
  await page.setViewportSize(viewport);
  await choose('Quicksum');
}

async function playLobby(page, touch, screenshots, width) {
  const activate = (control) => (touch ? control.tap() : control.press('Enter'));
  const pick = (name) => page.getByRole('radio', { name, exact: true });
  const lobby = page.getByRole('heading', { name: 'Better, Faster, Smarter', exact: true });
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
  assert.equal(await page.getByRole('navigation', { name: 'Direct game links' }).count(), 0, 'the lobby shows only its own brand');
  assert.equal(await page.getByRole('group', { name: 'Number board' }).count(), 0);
  await page.getByText(/Arcade · 10 rounds$/).waitFor();
  await page.getByText('Add fast, pick the total', { exact: true }).waitFor();
  await assertFits(page);
  const shelf = page.getByRole('group', { name: 'Choose a game' });
  assert.deepEqual(
    await shelf.locator('label').evaluateAll((labels) => labels.map((label) => label.dataset.game)),
    ['quicksum', 'grid', 'frame', 'bonds', 'wordmix', 'missing', 'firstletter', 'multiply', 'fraction', 'picturepick'],
    'Quicksum leads the shelf and the other games keep their order',
  );
  await openCustomize(page);
  assert.equal(await page.getByLabel('Numbers to add').inputValue(), '3', 'Quicksum defaults to three numbers');
  assert.equal(await pickerValue(page, 'Maximum number'), 9, 'Quicksum defaults to a maximum of 9');
  await closeCustomize(page, 'Cancel');
  const boxes = [];
  for (const name of ['Quicksum', 'GridSum', 'Ten Frame', 'Number Bonds', 'WordMix', 'Missing Number', 'First Letter', 'Array Multiply', 'Fraction Sprint', 'Picture Pick']) {
    const label = shelf.getByRole('radio', { name, exact: true }).locator('..');
    const box = await label.boundingBox();
    assert(box && box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width);
    boxes.push(box);
  }
  // Below a 330px lobby, five columns are too narrow for one-word names, so the shelf uses four.
  const controlsWidth = await page.locator('.lobby-controls').evaluate((element) => element.clientWidth);
  const columns = controlsWidth < 330 ? 4 : 5;
  const rows = [];
  for (let start = 0; start < boxes.length; start += columns) rows.push(boxes.slice(start, start + columns));
  assert(rows.every((row) => row.every((box) => box.y === row[0].y)), `the shelf keeps ${columns} games per row`);
  assert(rows.every((row, index) => index === 0 || row[0].y > rows[index - 1][0].y),
    `all games fit in ${rows.length} compact rows`);
  assert.equal(await shelf.locator('.shelf-selected:visible').count(), 1);
  assert(await pick('Quicksum').locator('..').locator('.shelf-selected').isVisible());
  const viewport = page.viewportSize();
  if (touch) {
    const play = await page.getByRole('button', { name: "Let's play", exact: true }).boundingBox();
    assert(play && play.y + play.height <= viewport.height, `the Play button must fit in the initial ${width}x${viewport.height} phone viewport (bottom: ${play && play.y + play.height})`);
  }
  await page.screenshot({ path: path.join(screenshots, `training-lobby-${width}.png`), fullPage: true });
  await checkLobbyHeights(page, touch, screenshots);
  if (touch) {
    await tapGame('Number Bonds');
    await hero.getByRole('heading', { name: 'Number Bonds' }).waitFor();
    await openCustomize(page);
    await page.getByRole('group', { name: 'Number Bonds settings' }).waitFor();
    await closeCustomize(page, 'Cancel');
    await page.setViewportSize({ width, height: 460 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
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
      assert(await hero.getByRole('heading', { name: 'Number Bonds' }).isVisible(), 'the hero is not a carousel');
      const scrollY = await page.evaluate(() => window.scrollY);
      await drag(surface.x + surface.width / 2, y, 0, -Math.min(160, y - 10));
      await page.waitForFunction((start) => window.scrollY > start, scrollY);
      assert(await hero.getByRole('heading', { name: 'Number Bonds' }).isVisible(),
        'vertical gestures must not select a different game');
    } finally {
      await protocol.detach();
    }
    await tapGame('Ten Frame');
  } else {
    await pick('GridSum').press('ArrowRight');
  }
  assert(await pick('Ten Frame').isChecked());
  await hero.getByRole('heading', { name: 'Ten Frame' }).waitFor();
  await openCustomize(page);
  await page.getByLabel('Frame size').selectOption('5');
  await page.getByLabel('Question').selectOption('missing');
  const start = page.getByRole('button', { name: "Let's play" });
  if (touch) await pick('Practice').locator('..').tap();
  else await pick('Arcade').press('ArrowLeft');
  assert(await pick('Practice').isChecked());
  assert.equal(await numberPicker(page, 'Rounds').count(), 0);
  await closeCustomize(page);
  await activate(start);
  const practiceQuestion = page.getByRole('heading', { name: 'How many more make 5?' });
  const questionPosition = () => practiceQuestion.evaluate((element) => {
    const { x, y } = element.getBoundingClientRect();
    return { x: x + scrollX, y: y + scrollY };
  });
  await practiceQuestion.waitFor();
  const normalQuestionPosition = width === 1440 ? await questionPosition() : null;
  assert.equal(await page.getByRole('status').filter({ hasText: 'rounds completed' }).count(), 0);
  await page.goto(new URL('./', page.url()).href);
  await lobby.waitFor();
  if (touch) await page.setViewportSize(viewport);
  if (touch) await tapGame('Ten Frame');
  else await pick('GridSum').press('ArrowRight');
  await openCustomize(page);
  assert.equal(await page.getByLabel('Frame size').inputValue(), '5', 'Practice frame size persists on returning home');
  assert.equal(await page.getByLabel('Question').inputValue(), 'missing', 'Practice question style persists');
  if (width === 1440) {
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('Storage is full', 'QuotaExceededError');
      };
    });
    await page.getByLabel('Frame size').selectOption('10');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'This browser cannot save your progress.' }).waitFor();
    await closeCustomize(page, 'Cancel');
    await activate(start);
    assert.deepEqual(await questionPosition(), normalQuestionPosition, 'the warning must not displace play');
  } else await closeCustomize(page, 'Cancel');
}

async function checkLegacyBondsArcade(browser, base, screenshots) {
  const legacyKey = 'trainyobrain.number-bonds.v1';
  const legacy = JSON.stringify({ settings: { tiles: 8, maximum: 3 }, best: { '5:10': 500 } });
  const home = new URL('/trainyobrain/', base);
  for (const [width, height, deviceScaleFactor, hasTouch] of lobbyViewports) {
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor, hasTouch,
      storageState: { cookies: [], origins: [{ origin: home.origin, localStorage: [
        { name: legacyKey, value: legacy },
        { name: checkFirstVisit.dismissalKey, value: 'done' },
      ] }] },
    });
    try {
      await page.goto(home.href);
      await page.addStyleTag({ content: 'html::-webkit-scrollbar { width: 17px; } body { min-height: calc(100vh + 1px); }' });
      const bonds = page.getByRole('radio', { name: 'Number Bonds', exact: true });
      if (hasTouch) await bonds.locator('..').tap();
      else await bonds.press('Space');
      const saved = () => page.evaluate(() => ({ ...localStorage }));
      const before = await saved();
      const play = page.getByRole('button', { name: "Let's play", exact: true });
      if (hasTouch) await play.tap();
      else await play.press('Enter');
      const alert = page.getByRole('alert').filter({ hasText: /8 different tiles.*at least 13.*Open Customize/ });
      await alert.waitFor({ timeout: 5000 });
      assert(await alert.evaluate((element) => element.matches(':focus')), 'focus moves to the recovery message');
      if (!hasTouch) {
        await page.keyboard.press('Tab');
        assert(await play.evaluate((button) => button.matches(':focus-visible')), 'the next Tab returns to play');
      }
      const progress = page.locator('.arcade-progress');
      const tiles = page.getByRole('group', { name: 'Number bond tiles' }).getByRole('button');
      assert.equal(await progress.count(), 0, 'invalid settings never mount an Arcade run');
      assert.equal(await tiles.count(), 0, 'invalid settings never mount a board');
      assert.deepEqual(await saved(), before, 'blocked start leaves legacy settings, records, and history untouched');
      await assertFits(page, 'Number Bonds recovery');
      await page.screenshot({ path: path.join(screenshots, `legacy-bonds-after-${width}.png`), fullPage: true });

      const edit = page.getByRole('button', { name: 'Customize', exact: true });
      assert((await edit.boundingBox()).height >= 44, 'Customize remains touch accessible');
      if (hasTouch) await edit.tap();
      else await edit.press('Enter');
      const dialog = await openCustomize(page);
      assert.equal(await dialog.getByLabel('Tiles to show').inputValue(), '8');
      assert.equal(await bondMaximum(dialog), 3);
      await setBondMaximum(dialog, 20);
      await assertFits(page, 'Number Bonds Customize');
      await closeCustomize(page);
      assert.equal(await alert.count(), 0);
      assert(await edit.evaluate((button) => button.matches(':focus')), 'Customize restores focus');
      await play.click();
      await progress.getByRole('status').getByText(/0 of \d+ rounds completed/).waitFor();
      assert.equal(await tiles.count(), 8, 'corrected Arcade starts an eight-tile board');
      assert.equal(findBonds((await tiles.allTextContents()).map(Number)).length, 1);

      await page.getByRole('button', { name: 'Quit', exact: true }).click();
      await page.getByRole('button', { name: 'Quit game', exact: true }).click();
      await setLobbyMode(page, 'Practice');
      await play.click();
      await tiles.last().waitFor();
      assert.equal(await tiles.count(), 8, 'valid Practice still starts');
      assert.equal(await progress.count(), 0);
      assert.equal((await saved())[legacyKey], legacy, 'saving the correction preserves legacy records');
    } finally {
      await page.close();
    }
  }
}

async function checkArcadeRounds(browser, base, screenshots) {
  await checkLegacyBondsArcade(browser, base, screenshots);
  for (const [width, height, scale] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 740, 1]]) {
    const touch = width < 500;
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch,
    });
    try {
      await page.goto(new URL('/trainyobrain/?game=arcade', base).href);
      const choose = (name) => {
        const radio = page.getByRole('radio', { name, exact: true });
        return touch ? radio.locator('..').tap() : radio.press('Space');
      };
      assert.equal(await lobbyRounds(page), 10, 'the arcade deep link opens Quicksum at ten rounds');
      await assertFits(page);
      await page.screenshot({ path: path.join(screenshots, `arcade-rounds-after-${width}.png`), fullPage: true });
      const dialog = await openCustomize(page);
      await assertFits(page, 'Customize');
      await page.screenshot({ path: path.join(screenshots, `customize-${width}.png`) });
      await dialog.getByRole('radio', { name: 'Practice' }).locator('..').click();
      await dialog.getByRole('combobox', { name: 'Numbers to add' }).selectOption('8');
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      assert.match(await page.locator('.lobby-setup-summary').innerText(), /3 numbers up to 9 · Arcade · 10 rounds/);
      await openCustomize(page);
      assert.equal(await dialog.getByRole('combobox', { name: 'Numbers to add' }).inputValue(), '3');
      await closeCustomize(page, 'Cancel');
      await choose('Ten Frame');
      assert.equal(await lobbyRounds(page), 10);
      await choose('GridSum');
      assert.equal(await lobbyRounds(page), 5);
      await setLobbyRounds(page, 99);
      await choose('Ten Frame');
      assert.equal(await lobbyRounds(page), 10, 'GridSum changes do not affect Ten Frame');
      await setLobbyRounds(page, 1);
      await choose('GridSum');
      assert.equal(await lobbyRounds(page), 99);
      await choose('Ten Frame');
      assert.equal(await lobbyRounds(page), 1);
      await assertFits(page);

      await choose('GridSum');
      await setLobbyRounds(page, 1);
      await page.getByRole('button', { name: "Let's play" }).click();
      const tiles = page.getByRole('group', { name: 'Number board' }).locator('[data-tile]');
      await tiles.first().waitFor();
      const values = (await tiles.allTextContents()).map(Number);
      const total = values.reduce((sum, tile) => sum + tile, 0);
      if (width === 1440) {
        const group = findGroup(values, 10);
        assert(group && group.length > 1, 'GridSum has a multi-tile group');
        for (const index of group) await tiles.nth(index).click();
      }
      await numberPicker(page, totalLabel).selectOption(String(total));
      const latestScore = () => page.evaluate(() =>
        JSON.parse(localStorage.getItem('trainyobrain.arcade-stats.v1')).recent[0].firstTries);
      if (width === 1440) {
        await page.getByRole('button', { name: 'Pick another game' }).waitFor();
        assert.deepEqual(await latestScore(), [true], 'valid GridSum grouping is not a retry');
      }
      await page.getByRole('button', { name: 'Play again' }).click();
      await page.getByRole('status').filter({ hasText: /^0 of 1 rounds completed$/ }).waitFor();
      if (width === 1440) {
        await page.goto(new URL('/trainyobrain/?game=arcade', base).href);
        await setLobbyRounds(page, 2);
        await page.getByRole('button', { name: "Let's play" }).click();
        const expression = page.locator('#quicksum-numbers');
        const choices = page.locator('.quicksum-choices');
        const button = (value) => choices.getByRole('button', { name: String(value), exact: true });
        const answer = async () => (await expression.innerText()).split('+').reduce((sum, n) => sum + Number(n), 0);
        await expression.waitFor();
        const first = await answer();
        const wrong = (await choices.getByRole('button').allTextContents()).map(Number).find((n) => n !== first);
        await button(wrong).click();
        await page.getByText('Try again!', { exact: true }).waitFor();
        await button(first).click();
        await choices.locator('button:enabled').first().waitFor();
        const second = await answer();
        await button(second).click();
        await page.getByRole('button', { name: 'Pick another game' }).waitFor();
        assert.deepEqual(await latestScore(), [false, true], 'the retry flag resets between questions');
        await page.getByRole('link', { name: 'Show stats', exact: true }).click();
        await page.getByRole('button', { name: 'Look at your answers', exact: true }).click();
        const questions = page.locator('.stats-round-times summary');
        await questions.first().click();
        await questions.last().click();
        assert.deepEqual(await page.locator('.stats-answer dd').allTextContents().then((values) =>
          values.filter((_, index) => index % 3 !== 0)), [wrong, first, second, second].map(String));
      }
    } finally {
      await page.close();
    }
  }

  await checkLobbyPresets();

  async function checkLobbyPresets() {
    const page = await browser.newPage();
    try {
      await page.goto(new URL('/trainyobrain/', base).href);
      const difficulty = page.getByRole('group', { name: 'Difficulty', exact: true });
      for (const [name, hints] of [
        ['GridSum', [/4.*4/, /5.*5/, /6.*6/]],
        ['Ten Frame', [/Count up to 5/, /Count up to 10/, /missing from 10/]],
        ['Number Bonds', [/5 tiles.*10/, /6 tiles.*20/, /7 tiles.*50/]],
        ['Quicksum', [/2 numbers up to 5/, /3 numbers up to 9/, /4 numbers up to 20/]],
        ['WordMix', [/3 letters/, /5 letters/, /7 letters/]],
        ['Array Multiply', arrayMaximumPresets.map((max, index) =>
          new RegExp(`Factors up to ${max}.*${arrayChoicePresets[index]} choices.*Arcade.*10 rounds`))],
        ['Missing Number', []],
        ['First Letter', []],
      ]) {
        await page.getByRole('radio', { name, exact: true }).locator('..').click();
        assert.equal(await difficulty.getByRole('radio').count(), hints.length);
        if (!hints.length) {
          assert.equal(await page.getByRole('heading', { name: 'Difficulty' }).count(), 0);
          assert(await page.getByRole('button', { name: 'Customize' }).isVisible());
        }
        for (const [index, hint] of hints.entries()) {
          const radio = difficulty.getByRole('radio', { name: ['Easy', 'Medium', 'Hard'][index], exact: true });
          const label = radio.locator('..');
          assert.equal(await label.locator('img').count(), index + 1);
          await label.click();
          assert(await radio.isChecked());
          assert.match(await page.locator('.lobby-setup-summary').textContent(), hint);
        }
      }
      await page.reload();
      await page.getByRole('radio', { name: 'Quicksum', exact: true }).locator('..').click();
      assert(await difficulty.getByRole('radio', { name: 'Hard' }).isChecked());
      assert.equal(await lobbyRounds(page), 10);
      for (const mode of ['Arcade', 'Practice']) {
        await customize(page, async (dialog) => {
          assert.equal(await dialog.getByRole('combobox', { name: 'Numbers to add' }).inputValue(), '4');
          assert.equal(await dialog.getByRole('combobox', { name: 'Maximum number' }).inputValue(), '20');
          await dialog.getByRole('radio', { name: mode, exact: true }).locator('..').click();
        });
        await page.evaluate(() => { Math.random = () => 0.999; });
        await page.getByRole('button', { name: "Let's play", exact: true }).click();
        const problem = page.locator('#quicksum-numbers');
        await problem.waitFor();
        assert.deepEqual((await problem.innerText()).split('+').map(Number), [20, 20, 20, 20], mode);
        await page.locator('.quicksum-choices').getByRole('button', { name: '80', exact: true }).waitFor();
        await page.reload();
      }
      await customize(page, (dialog) => dialog.getByRole('combobox', { name: 'Maximum number' }).selectOption('9'));
      await page.reload();
      assert.equal(await page.locator('.lobby-setup-summary').textContent(), 'Custom difficulty · Practice');
      const dialog = await openCustomize(page);
      assert.equal(await dialog.getByRole('combobox', { name: 'Numbers to add' }).inputValue(), '4');
      assert.equal(await dialog.getByRole('combobox', { name: 'Maximum number' }).inputValue(), '9');
    } finally {
      await page.close();
    }
  }
}

async function checkGridControls(browser, base, screenshots) {
  for (const [width, height, scale] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 740, 1]]) {
    for (const arcade of [false, true]) {
      const touch = width < 500;
      const page = await browser.newPage({
        viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch,
        reducedMotion: 'reduce',
      });
      try {
        await page.addInitScript(() => {
          localStorage.setItem('trainyobrain.make-10.v1', JSON.stringify({
            preferences: { level: 'hard', mode: 'perfect', timed: false, sound: false },
            records: { boards: 0, groups: 0, best: {} },
          }));
          // This deal reaches a ten-tile hint after earlier groups have been banked.
          let seed = 18316;
          Math.random = () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 2 ** 32;
          };
        });
        const activate = (button) => touch ? button.tap() : button.click();
        await page.goto(new URL(`/trainyobrain/?game=${arcade ? 'arcade' : 'grid-sum'}`, base).href);
        if (arcade) {
          await activate(page.getByRole('radio', { name: 'GridSum', exact: true }).locator('..'));
          await activate(page.getByRole('button', { name: "Let's play", exact: true }));
        }

        if (touch) {
          const sound = page.getByRole('switch', { name: 'Sound', exact: true });
          const timer = page.getByRole('timer', { name: 'Elapsed time' });
          const [toggle, clock, tools] = await Promise.all([
            sound.boundingBox(), timer.boundingBox(), page.locator('.grid-sum-tools').boundingBox(),
          ]);
          assert(toggle && clock && tools, 'the sound switch and timer are visible');
          assert(toggle.width >= 44 && toggle.height >= 44, 'sound retains its touch target');
          assert(clock.y >= toggle.y && clock.y + clock.height <= toggle.y + toggle.height,
            `the clock and sound switch share one row at ${width}px`);
          assert(clock.x >= tools.x && clock.x + clock.width <= toggle.x
            && toggle.x + toggle.width <= tools.x + tools.width, 'the controls fit without overlap');
          if (arcade) {
            const progress = await page.locator('.arcade-progress').boundingBox();
            assert(progress && progress.y + progress.height <= tools.y, 'Arcade progress stays visible above the controls');
          }
        }

        const board = page.getByRole('group', { name: 'Number board' });
        const tiles = board.locator('[data-tile]');
        const prompt = page.locator('.grid-sum-prompt');
        const totalPanel = page.getByRole('group', { name: 'Board total' });
        const total = totalPanel.getByRole('combobox');
        const position = () => board.evaluate((el) => el.getBoundingClientRect().top + scrollY);
        const top = await position();
        const checkLayout = async () => {
          const copy = await prompt.boundingBox();
          const box = await totalPanel.boundingBox();
          const target = await total.boundingBox();
          if (width <= 360) {
            assert(box.y >= copy.y + copy.height - 1, `the total wraps below the prompt at ${width}px`);
          } else {
            assert.equal(copy.y, box.y, 'the prompt and total align in one row');
            assert(copy.x + copy.width < box.x, 'the total sits beside the prompt');
          }
          assert(target.height >= 44 && target.width >= 44, `total ${target.width} × ${target.height}px at ${width}px`);
          if (box.height > 64) {
            const blocks = await page.locator('.grid-sum-controls :is(strong, p, .answer-status, label, select)').evaluateAll((els) =>
              els.map((el) => ({ text: el.textContent, height: el.getBoundingClientRect().height })));
            assert.fail(`row ${box.height}px at ${width}px for ${JSON.stringify(blocks)}`);
          }
          assert(Math.abs(await position() - top) < 1, `changing the prompt must not move the board at ${width}px (${await position() - top}px, ${await prompt.innerText()})`);
          const overflow = await prompt.evaluate((el) => {
            const bounds = el.getBoundingClientRect();
            // Line boxes measure vertical fit; text ranges include font metrics outside the line height.
            for (const block of el.querySelectorAll('strong, p, .answer-status')) {
              const rect = block.getBoundingClientRect();
              if (rect.top < bounds.top || rect.bottom > bounds.bottom) {
                return { text: block.textContent, bounds: bounds.toJSON(), rect: rect.toJSON() };
              }
            }
            const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            for (let text = texts.nextNode(); text; text = texts.nextNode()) {
              const range = document.createRange();
              range.selectNodeContents(text);
              for (const rect of range.getClientRects()) {
                if (rect.left < bounds.left - 1 || rect.right > bounds.right + 1) {
                  return { text: text.textContent, bounds: bounds.toJSON(), rect: rect.toJSON() };
                }
              }
            }
            return null;
          });
          assert.equal(overflow, null, `prompt text must fit at ${width}px (${JSON.stringify(overflow)})`);
          await assertFits(page);
        };

        await prompt.getByText(lockInCopy, { exact: true }).waitFor();
        await checkLayout();
        await page.screenshot({ path: path.join(screenshots, `grid-controls-${arcade ? 'arcade' : 'solo'}-${width}.png`) });
        const values = (await tiles.allTextContents()).map(Number);
        assert.equal(values.length, 36);
        const selection = [];
        let picked = 0;
        for (const [index, value] of values.entries()) {
          if ((picked + value) % 10 === 0) continue;
          await activate(tiles.nth(index));
          selection.push(value);
          picked += value;
          if (selection.length === 6 || selection.length === 7) {
            await prompt.getByText(selection.length === 6 ? selection.join(' + ') : '7 tiles selected', { exact: true }).waitFor();
            await checkLayout();
          }
          if (selection.length === 7) break;
        }
        assert.equal(selection.length, 7, 'fixture must allow a long unfinished selection');
        const hint = page.getByRole('button', { name: 'Hint', exact: true });
        await total.selectOption('0');
        await assertTryAgain(prompt.getByRole('status'), total);
        await checkLayout();
        let longestHint = 0;
        while (await hint.isEnabled()) {
          await activate(hint);
          const outlined = board.locator('[data-hinted=true]');
          const count = await outlined.count();
          assert(count > 0);
          longestHint = Math.max(longestHint, count);
          await prompt.getByText(`Hint: ${(await outlined.allTextContents()).join(' + ')}`, { exact: true }).waitFor();
          await checkLayout();
          const unpicked = board.locator('[data-hinted=true]:not([aria-pressed=true])');
          while (await unpicked.count()) await activate(unpicked.first());
        }
        assert.equal(longestHint, 10, 'fixture must exercise a ten-tile hint');
        await prompt.getByText('Add up every tile.', { exact: true }).waitFor();
        await checkLayout();
        assert.equal(await total.evaluate((el) => getComputedStyle(el).backgroundColor), 'rgb(205, 255, 100)');
        await total.focus();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Shift+Tab');
        assert(await total.evaluate((el) => el.matches(':focus-visible')));
        await total.selectOption(String(values.reduce((sum, value) => sum + value, 0)));
        await prompt.getByText('You did it!', { exact: true }).waitFor();
        await checkLayout();
      } finally {
        await page.close();
      }
    }
  }
}

async function playArcade(page, touch, screenshots, width) {
  await page.goto(new URL('./', page.url()).href);
  await page.getByRole('heading', { name: 'Better, Faster, Smarter', exact: true }).waitFor();
  const game = (name) => page.getByRole('radio', { name, exact: true });
  const selectGame = (name) => (touch ? game(name).locator('..').tap() : game(name).press('Space'));
  const rounds = numberPicker(page, 'Rounds');
  const start = page.getByRole('button', { name: "Let's play" });
  const complete = page.getByRole('heading', { name: 'Arcade complete!' });
  const celebration = page.locator('svg.arcade-celebration');
  const tracker = page.locator('.arcade-progress');
  const progress = (count, goal) => tracker.getByRole('status').filter({ hasText: new RegExp(`^${count} of ${goal} rounds completed$`) });
  const compactCount = (count, goal) => tracker.getByText(`${count}/${goal}`, { exact: true });
  const playAgain = page.getByRole('button', { name: 'Play again' });
  const pickAnother = page.getByRole('button', { name: 'Pick another game' });
  const restart = () => (touch ? pickAnother.tap() : pickAnother.press('Enter'));
  const advance = async () => {
    await page.clock.runFor(950);
  };
  const activate = (button) => (touch ? button.tap() : button.press('Enter'));
  const average = (time) => page.getByText(`Average time per question: ${time}`, { exact: true }).waitFor();
  const statsLink = () => page.getByRole('link', { name: 'Stats', exact: true });
  const statsHeading = page.getByRole('heading', { name: 'Grown-up stats', exact: true });
  const timingStats = page.getByRole('region', { name: 'Same-settings timing' });
  const statsGame = page.getByRole('combobox', { name: 'Game', exact: true });
  const showTiming = async () => {
    await activate(page.getByRole('button', { name: 'Progress', exact: true }));
    await page.getByRole('button', { name: 'Timing', exact: true }).click();
  };
  const runCount = (region) => region.locator('.stats-times > div').filter({
    has: page.getByText('Runs', { exact: true }),
  }).locator('dd');
  const checkSavedStats = async (entryLink) => {
    await entryLink.click();
    await page.getByRole('button', { name: 'Parent', exact: true }).click();
    await statsHeading.waitFor();
    await page.reload();
    await statsGame.selectOption('quicksum');
    await showTiming();
    const chart = timingStats.getByRole('list', { name: 'Run times, oldest first' });
    const settings = page.getByRole('combobox', { name: 'Compare settings' });
    const matching = settings.getByRole('option', { name: /maximum 1\b/i });
    await settings.selectOption(await matching.getAttribute('value'));
    assert.equal(await runCount(timingStats).textContent(), '4');
    const rows = await chart.getByRole('listitem').allTextContents();
    assert.deepEqual(rows.map((time) => Number.parseFloat(time).toFixed(1)), ['0.2', '0.3', '1.0', '0.1']);
    await assertFits(page);
    await page.screenshot({ path: path.join(screenshots, `stats-with-runs-${width}.png`), fullPage: true });
    if (width === 390 || width === 1227) {
      const viewport = page.viewportSize();
      await page.setViewportSize({ ...viewport, width: width === 390 ? 320 : 1227 });
      await assertFits(page);
      await page.setViewportSize(viewport);
    }
  };
  const regularStorage = () => page.evaluate(() => JSON.stringify(
    Object.entries(localStorage).filter(([key]) =>
      key !== 'trainyobrain.arcade-stats.v1' && key !== 'trainyobrain.play-history.v1'
      && key !== 'trainyobrain.game-settings.v1'),
  ));
  const reducedMotion = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const activeAnimations = () => celebration.evaluate((svg) => svg.getAnimations({ subtree: true }).length);
  const assertRestingPose = async () => {
    assert(await celebration.evaluate((svg) =>
      svg.getAnimations({ subtree: true }).every((animation) => animation.playState === 'finished')));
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
      assert.equal(await activeAnimations(), 0);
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
  const replay = async (goal) => {
    for (const button of [playAgain, pickAnother]) {
      const box = await button.boundingBox();
      assert(box && box.width >= 44 && box.height >= 44, 'summary actions must be touch-sized');
    }
    await assertFits(page);
    if (touch) await playAgain.tap();
    else await playAgain.press('Enter');
    await progress(0, goal).waitFor();
    assert.equal(await page.locator('.training-home').count(), 0, 'replay must not show the lobby');
    assert(await page.locator('.play-area').evaluate((area) => area.contains(document.activeElement)),
      'replay focuses a game control');
  };

  await selectGame('Quicksum');
  await openCustomize(page);
  await page.getByRole('radio', { name: 'Arcade', exact: true }).locator('..').click();
  assert.equal(await pickerValue(page, 'Rounds'), 10);
  await assertFits(page);
  if (width === 390) {
    await assertPickerTargets(page, 'Rounds');
    await setPickerValue(page, 'Rounds', 99);
    await page.screenshot({ path: path.join(screenshots, 'number-picker-rounds-390.png'), fullPage: true });
    await setPickerValue(page, 'Rounds', 10);
  }
  await page.getByLabel('Numbers to add').selectOption('2');
  if (width === 390) {
    await setPickerValue(page, 'Maximum number', 100);
    await assertPickerTargets(page, 'Maximum number');
    assert.equal(await pickerValue(page, 'Maximum number'), 100);
    await page.screenshot({ path: path.join(screenshots, 'number-picker-maximum-390.png'), fullPage: true });
  }
  assert.equal(await numberPicker(page, 'Maximum number').locator('option[value="0"]').count(), 0);
  await setPickerValue(page, 'Maximum number', 1);
  assert.equal(await rounds.locator('option[value="0"]').count(), 0);
  await setPickerValue(page, 'Rounds', 10);
  await setPickerValue(page, 'Rounds', 99);
  assert.equal(await pickerValue(page, 'Rounds'), 99, 'Arcade Rounds permits its 99-round maximum');
  await setPickerValue(page, 'Rounds', 10);
  await closeCustomize(page);
  await page.screenshot({ path: path.join(screenshots, `arcade-setup-${width}.png`), fullPage: true });
  await page.clock.runFor(8000);
  await activate(start);
  const choices = page.getByRole('group', { name: 'Answer choices', exact: true });
  const correct = choices.getByRole('button', { name: '2', exact: true });
  const choicesTop = (await choices.boundingBox()).y;
  const checkTracker = async (count, goal, segmented) => {
    await progress(count, goal).waitFor();
    await compactCount(count, goal).waitFor();
    assert.equal(await tracker.getByRole('status').count(), 1);
    assert.equal(await tracker.locator('.arcade-segment').count(), segmented ? goal : 1);
    assert.equal(await tracker.locator('.arcade-segment[data-filled=true]').count(), segmented ? count : 0);
    assert(await tracker.locator('.arcade-finish').isVisible());
    const position = await tracker.locator('.arcade-track').evaluate((track, progress) => {
      const runner = track.querySelector('.arcade-runner');
      if (!(runner instanceof HTMLImageElement) || !runner.src.endsWith('/brand/trainyobrain-mark.svg')) {
        throw new Error('without a player the runner is the purple-headband mark');
      }
      const transition = parseFloat(getComputedStyle(runner).transitionDuration);
      for (const animation of track.getAnimations({ subtree: true })) animation.finish();
      const left = parseFloat(getComputedStyle(runner).left);
      return { distance: Math.abs(left - track.clientWidth * progress), transition };
    }, count / goal);
    assert(position.distance <= 1, 'mascot has moved to the track progress');
    assert.equal(position.transition > 0, !reducedMotion);
    await assertFits(page);
    const box = await choices.boundingBox();
    assert(box && box.y + box.height <= page.viewportSize().height, 'answer choices fit in the viewport');
  };
  for (let count = 1; count <= 10; count++) {
    await progress(count - 1, 10).waitFor();
    await choices.locator('button:enabled').first().waitFor();
    assert.equal(await page.locator('#quicksum-numbers').innerText(), '1 + 1');
    await page.clock.runFor(200);
    await activate(correct);
    await progress(count, 10).waitFor();
    assert.equal(await celebration.count(), 0, 'run celebration does not mount during play');
    if (count === 4 || count === 10) {
      await checkTracker(count, 10, true);
      assert.equal((await choices.boundingBox()).y, choicesTop, 'advancing the tracker does not shift answers');
    }
    if (count === 4) await page.screenshot({ path: path.join(screenshots, `arcade-progress-${width}.png`) });
    await advance();
    if (count < 10) assert.equal(await complete.count(), 0);
  }
  await average('0.2s');
  assert.equal(await page.getByText('New best average for these settings!').count(), 0);
  assert(await complete.evaluate((heading) => heading.matches(':focus')));
  await checkCelebration('lift');
  await replay(10);
  for (let count = 1; count <= 10; count++) {
    await choices.locator('button:enabled').first().waitFor();
    assert.equal(await page.locator('#quicksum-numbers').innerText(), '1 + 1');
    await page.clock.runFor(300);
    await activate(correct);
    await progress(count, 10).waitFor();
    if (count === 10) {
      await page.clock.runFor(850);
      assert.equal(await celebration.count(), 0, 'replayed runs wait for final answer feedback');
      await page.clock.runFor(100);
    } else {
      await advance();
    }
  }
  await average('0.3s');
  await restart();

  assert(await game('Quicksum').evaluate((picker) => picker.matches(':focus')));
  assert.equal(await celebration.count(), 0, 'leaving the result removes the artwork');
  await setLobbyRounds(page, 2);
  if (width === 390) {
    await activate(start);
    await progress(0, 2).waitFor();
    await activate(correct);
    await progress(1, 2).waitFor();
    await page.getByRole('button', { name: 'Quit', exact: true }).click();
    await page.getByRole('dialog', { name: 'Quit this game?' }).getByRole('button', { name: 'Quit game' }).click();
    await start.waitFor();
    await advance();
    assert.equal(await celebration.count(), 0, 'quitting a partial run never mounts the artwork');
    await selectGame('Quicksum');
    await openCustomize(page);
    await page.getByLabel('Numbers to add').selectOption('2');
    await setPickerValue(page, 'Maximum number', 1);
    await setPickerValue(page, 'Rounds', 2);
    await closeCustomize(page);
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
  await checkCelebration('smash');
  await celebration.evaluate((svg) =>
    Promise.all(svg.getAnimations({ subtree: true }).map((animation) => animation.finished)),
  );
  await assertRestingPose();
  await page.clock.runFor(5000);
  await average('1.0s');
  assert.equal(await choices.count(), 0);
  await assertFits(page);
  await page.screenshot({ path: path.join(screenshots, `arcade-summary-${width}.png`) });
  assert.equal(await complete.textContent(), 'Arcade complete!', 'a slower run is not a personal best');

  await restart();
  await setLobbyRounds(page, 1);
  await page.clock.runFor(6000);
  await activate(start);
  await choices.locator('button:enabled').first().waitFor();
  await page.clock.runFor(100);
  await activate(correct);
  await progress(1, 1).waitFor();
  assert.equal(await page.locator('.personal-best').count(), 0, 'a best is never celebrated mid-run');
  await advance();
  await average('0.1s');
  assert.equal(await complete.textContent(), 'Arcade complete! Personal best!');
  assert(await complete.evaluate((heading) => heading.matches(':focus')), 'screen readers hear the best once');
  assert.equal(await celebration.count(), 1, 'a best run shows one combined celebration');
  assert.equal(await celebration.locator('text').allTextContents().then((text) => text.join(' / ')), 'Personal best / 0.1s');
  await checkCelebration('best');
  await page.clock.runFor(5000);
  assert.equal(await celebration.getAttribute('data-variant'), 'best', 'the best is not followed by another celebration');
  await page.screenshot({ path: path.join(screenshots, `arcade-personal-best-${width}.png`) });

  if (width !== 1440) {
    await checkSavedStats(page.getByRole('link', { name: 'Show stats', exact: true }));
    return;
  }
  const saved = await regularStorage();
  await restart();
  await selectGame('Ten Frame');
  await openCustomize(page);
  await setPickerValue(page, 'Rounds', 1);
  await page.getByLabel('Frame size').selectOption('5');
  await page.getByLabel('Question').selectOption('missing');
  await closeCustomize(page);
  await activate(start);
  await page.getByRole('heading', { name: 'How many more make 5?' }).waitFor();
  const dots = await page.locator('.frame-dot:not(.missing)').count();
  await page.clock.runFor(500);
  await activate(
    page.getByRole('group', { name: 'Number choices' }).getByRole('button', { name: String(5 - dots), exact: true }),
  );
  await progress(1, 1).waitFor();
  await advance();
  await average('0.5s');
  assert.equal(await celebration.getAttribute('data-variant'), 'blast');
  const random = await page.evaluateHandle(() => Math.random);
  await page.evaluate(() => { Math.random = () => 0.8; });
  await replay(1);
  await page.evaluate((original) => { Math.random = original; }, random);
  await random.dispose();
  await page.getByRole('heading', { name: 'How many more make 5?' }).waitFor();
  await page.clock.runFor(400);
  await progress(0, 1).waitFor();
  assert.equal(await page.locator('#dot-frame .frame-dot:not(.missing)').count(), 4);
  assert.equal(await page.locator('#dot-frame .frame-dot.missing').count(), 1);
  await activate(page.getByRole('group', { name: 'Number choices' }).getByRole('button', { name: '1', exact: true }));
  await advance();
  await average('0.4s');

  await restart();
  await selectGame('Number Bonds');
  const bondDialog = await openCustomize(page);
  await setPickerValue(page, 'Rounds', 1);
  await page.getByLabel('Tiles to show').selectOption('5');
  await setBondMaximum(page, 3);
  await activate(bondDialog.getByRole('button', { name: 'Done' }));
  await page.getByRole('alert').filter({ hasText: 'maximum of at least 7' }).waitFor();
  await page.getByLabel('Tiles to show').selectOption('3');
  await page.getByLabel('Layout').selectOption('petals');
  await closeCustomize(page);
  await activate(start);
  const tiles = page.getByRole('group', { name: 'Number bond tiles' }).getByRole('button');
  assert(await page.locator('.bond-board.petal-board').isVisible(), 'Arcade uses the chosen layout');
  assert.deepEqual((await tiles.allTextContents()).map(Number).sort(), [1, 2, 3]);
  await page.clock.runFor(700);
  for (const tile of await tiles.all()) await activate(tile);
  await progress(1, 1).waitFor();
  await advance();
  await average('0.7s');
  assert.equal(await celebration.getAttribute('data-variant'), 'dance');
  await replay(1);
  assert(await page.locator('.bond-board.petal-board').isVisible());
  assert.deepEqual((await tiles.allTextContents()).map(Number).sort(), [1, 2, 3]);
  await page.clock.runFor(400);
  for (const tile of await tiles.all()) await activate(tile);
  await advance();
  await average('0.4s');

  await restart();
  await selectGame('GridSum');
  const gridSettings = await openCustomize(page);
  await setPickerValue(page, 'Rounds', 1);
  await gridSettings.getByLabel('Difficulty').selectOption('hard');
  await gridSettings.getByLabel('Play style').selectOption('timed');
  await closeCustomize(page);
  assert(await page.getByRole('switch', { name: 'Sound' }).isChecked());
  await page.evaluate(() => {
    const close = AudioContext.prototype.close;
    AudioContext.prototype.close = async function () {
      await close.call(this);
      document.documentElement.dataset.gridAudioClosed = this.state;
    };
  });
  await activate(start);
  const grid = await page.getByRole('group', { name: 'Number board' }).locator('[data-tile]').allTextContents();
  assert.equal(grid.length, 36);
  await page.clock.runFor(1200);
  const total = numberPicker(page, totalLabel);
  await total.focus();
  await total.selectOption(String(grid.map(Number).reduce((sum, tile) => sum + tile, 0)));
  await progress(1, 1).waitFor();
  await advance();
  await average('1.2s');
  assert.equal(await celebration.getAttribute('data-variant'), 'finish');
  await replay(1);
  const replayGrid = await page.getByRole('group', { name: 'Number board' }).locator('[data-tile]').allTextContents();
  assert.equal(replayGrid.length, 36);
  assert.notDeepEqual(replayGrid, grid, 'replay deals a fresh board');
  assert.equal(await pickerValue(page, totalLabel), null, 'a replay starts with a blank total');
  await page.clock.runFor(400);
  await total.focus();
  await total.selectOption(String(replayGrid.map(Number).reduce((sum, tile) => sum + tile, 0)));
  await advance();
  await average('0.4s');
  await activate(page.getByRole('button', { name: 'Pick another game' }));
  await page.locator('html[data-grid-audio-closed="closed"]').waitFor();
  assert.equal(await regularStorage(), saved);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await checkSavedStats(statsLink());
  for (const name of ['GridSum', 'Ten Frame', 'Number Bonds']) {
    await statsGame.selectOption({ label: name });
    assert.equal(await runCount(timingStats).textContent(), '2');
  }

  await page.goto(new URL('?game=arcade', page.url()).href);
  await selectGame('Ten Frame');
  await openCustomize(page);
  await setPickerValue(page, 'Rounds', 1);
  await page.getByLabel('Frame size').selectOption('5');
  await page.getByLabel('Question').selectOption('missing');
  await closeCustomize(page);
  await activate(start);
  await page.getByRole('heading', { name: 'How many more make 5?' }).waitFor();
  const lastAnswer = page.getByRole('group', { name: 'Number choices' })
    .getByRole('button', { name: String(5 - await page.locator('.frame-dot:not(.missing)').count()), exact: true });
  const homeUrl = new URL('./', page.url()).href;
  const navigated = page.waitForURL(homeUrl);
  await lastAnswer.evaluate(async (button) => {
    const home = [...document.querySelectorAll('a')].find((anchor) => anchor.textContent.trim() === 'Home');
    let release;
    let acquired;
    const held = new Promise((resolve) => { acquired = resolve; });
    const lock = navigator.locks.request('trainyobrain.arcade-stats.v1', () => new Promise((resolve) => {
      release = resolve;
      acquired();
    }));
    await held;
    try {
      button.click();
      if (home.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))) {
        throw new Error('Home navigation was not deferred while the final run was saving');
      }
    } finally {
      release();
      await lock;
    }
  });
  await navigated;
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await statsLink().click();
  await page.getByRole('button', { name: 'Parent', exact: true }).click();
  await statsGame.selectOption('ten-frame');
  await showTiming();
  await timingStats.getByText(/Five-frame.*Missing/i).waitFor();
  assert.equal(await runCount(timingStats).textContent(), '3');

  await page.goto(new URL('?game=arcade', page.url()).href);
  await selectGame('Quicksum');
  await openCustomize(page);
  await setPickerValue(page, 'Rounds', 99);
  await page.getByLabel('Numbers to add').selectOption('2');
  await setPickerValue(page, 'Maximum number', 1);
  await closeCustomize(page);
  await activate(start);
  await checkTracker(0, 99, false);
  await activate(choices.getByRole('button', { name: /^(?!2$)\d+$/ }).first());
  await compactCount(0, 99).waitFor();
  await activate(correct);
  await checkTracker(1, 99, false);
  const fill = await tracker.locator('.arcade-segment-continuous').evaluate((segment) =>
    new DOMMatrix(getComputedStyle(segment, '::before').transform).a,
  );
  assert(Math.abs(fill - 1 / 99) < 0.00001, 'one round fills one ninety-ninth of the continuous bar');
}

async function checkVictoryRotation(browser, base, screenshots) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, hasTouch: true });
  try {
    const page = await context.newPage();
    await trackSound(page);
    await page.goto(new URL('/trainyobrain/?game=arcade', base).href);
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 1000));
    const game = page.getByRole('radio', { name: 'Quicksum', exact: true });
    const summary = page.getByRole('heading', { name: /^Arcade complete!/ });
    const scene = page.locator('.arcade-celebration');
    const replay = page.getByRole('button', { name: 'Replay animation', exact: true });
    const playAgain = page.getByRole('button', { name: 'Play again' });
    const pickAnother = page.getByRole('button', { name: 'Pick another game' });
    const animationNames = () => scene.evaluate((svg) =>
      svg.getAnimations({ subtree: true }).map((animation) => animation.animationName).sort(),
    );
    const saved = () => page.evaluate(() => JSON.stringify([Object.entries(localStorage).sort(), Object.entries(sessionStorage).sort()]));
    const assertRestarted = async (variant, names) => {
      assert.equal(await scene.count(), 1);
      assert.equal(await scene.getAttribute('data-variant'), variant);
      assert.deepEqual(await animationNames(), names);
      assert(await scene.evaluate((svg) => svg.getAnimations({ subtree: true }).some((animation) =>
        animation.playState === 'running' && animation.currentTime < 700,
      )), `${variant} starts again from the beginning`);
    };
    const configure = async () => {
      await game.press('Space');
      await openCustomize(page);
      await page.getByLabel('Numbers to add').selectOption('2');
      await setPickerValue(page, 'Maximum number', 1);
      await setPickerValue(page, 'Rounds', 1);
      await closeCustomize(page);
    };
    const frame = (time) => scene.evaluate((svg, time) => {
      for (const animation of svg.getAnimations({ subtree: true })) {
        animation.pause();
        animation.currentTime = time;
      }
    }, time);
    const opacity = (selector) => scene.locator(selector).evaluate((element) => getComputedStyle(element).opacity);
    const finalPose = {
      smash: async () => {
        assert.equal(await opacity('.ten'), '0');
        assert.deepEqual(await scene.locator('.five text').allTextContents(), ['5', '5']);
        assert.deepEqual(await scene.locator('.five').evaluateAll((tiles) =>
          tiles.map((tile) => getComputedStyle(tile).opacity)), ['1', '1']);
      },
      blast: async () => {
        assert.equal(await opacity('.chute'), '1');
        assert.equal(await opacity('.flame'), '0');
      },
      dance: async () => {
        assert.equal(await opacity('.ball'), '1');
        assert.deepEqual(await scene.locator('.floor text').allTextContents(), ['1', '2', '3', '4', '5', '6']);
      },
      finish: async () => {
        assert.equal(await opacity('.tape'), '0');
        assert.equal(await opacity('.end-left'), '1');
        assert.equal(await opacity('.end-right'), '1');
      },
    };
    await configure();
    for (const [i, variant] of ['lift', 'flip', 'best', 'smash', 'blast', 'dance', 'finish', 'lift'].entries()) {
      if (i === 4) {
        await page.reload();
        await configure();
      }
      await page.getByRole('button', { name: "Let's play" }).press('Enter');
      const beforeAnswer = await notesPlayed(page);
      const correct = page.getByRole('group', { name: 'Answer choices' }).getByRole('button', { name: '2', exact: true });
      await page.clock.runFor(variant === 'best' ? 100 : 250 + i * 100);
      await correct.press('Enter');
      const afterAnswer = await expectNotes(page, beforeAnswer, [523, 659, 784]);
      await page.clock.runFor(950);
      await summary.waitFor();
      const victory = variant === 'best'
        ? [523, 659, 784, 1047, 1319, 523, 784, 1047, 1568]
        : [523, 659, 784, 1047, 523, 659, 784, 1047];
      let afterVictory = await expectNotes(page, afterAnswer, victory);
      const starts = await page.evaluate((offset) => window.audioStarts.slice(offset), afterAnswer);
      assert(starts.at(-5) < starts.at(-4), 'the finishing chord follows the rising fanfare');
      assert(starts.slice(-4).every((start) => start === starts.at(-1)), 'the finishing chord plays together');
      assert.equal(await scene.getAttribute('data-variant'), variant);
      assert.equal(await scene.getAttribute('aria-hidden'), 'true');
      assert(await summary.evaluate((element) => element.matches(':focus')));
      const headingText = await summary.textContent();
      assert.equal(headingText, variant === 'best' ? 'Arcade complete! Personal best!' : 'Arcade complete!');
      const savedResult = await saved();
      const names = await animationNames();
      assert(names.length > 0);
      await page.keyboard.press('Tab');
      assert(await replay.evaluate((element) =>
        element.matches(':focus-visible') && parseFloat(getComputedStyle(element).outlineWidth) >= 3,
      ), 'Replay animation is the first tab stop from the summary heading and shows a focus ring');
      await frame(700);
      await page.keyboard.press('Enter');
      await assertRestarted(variant, names);
      afterVictory = await expectNotes(page, afterVictory, victory);
      assert(await replay.evaluate((element) => element.matches(':focus')));
      await frame(5000);
      await page.keyboard.press('Space');
      await assertRestarted(variant, names);
      afterVictory = await expectNotes(page, afterVictory, victory);
      assert(await replay.evaluate((element) => element.matches(':focus')));
      await page.keyboard.press('Tab');
      assert(await playAgain.evaluate((element) => element.matches(':focus')));
      await page.keyboard.press('Tab');
      assert(await pickAnother.evaluate((element) => element.matches(':focus')));
      if (variant in finalPose || i === 0) {
        for (const [width, height] of [[1440, 900], [1227, 870], [390, 844], [320, 740]]) {
          await page.setViewportSize({ width, height });
          await assertFits(page);
          const [art, heading, nextRun] = await Promise.all([replay.boundingBox(), summary.boundingBox(), playAgain.boundingBox()]);
          assert(art.width >= 44 && art.height >= 44);
          assert(art.y + art.height <= heading.y && heading.y + heading.height <= nextRun.y);
        }
      }
      if (i === 0 || variant === 'best') {
        await page.setViewportSize({ width: 1440, height: 900 });
        await frame(700);
        await replay.click({ position: { x: 15, y: 15 } });
        await assertRestarted(variant, names);
        afterVictory = await expectNotes(page, afterVictory, victory);
        await page.setViewportSize({ width: 390, height: 844 });
        await frame(700);
        await replay.tap();
        await assertRestarted(variant, names);
        afterVictory = await expectNotes(page, afterVictory, victory);
      }
      if (variant in finalPose || i === 0 || variant === 'best') {
        await page.setViewportSize({ width: 390, height: 844 });
        await frame(5000);
        await finalPose[variant]?.();
        if (i === 0) {
          await summary.focus();
          await page.keyboard.press('Tab');
        }
        await page.screenshot({ path: path.join(screenshots, `victory-${variant}.png`), fullPage: true });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await replay.waitFor({ state: 'detached' });
        assert.deepEqual(await animationNames(), []);
        const art = await scene.boundingBox();
        await page.touchscreen.tap(art.x + art.width / 2, art.y + art.height / 2);
        assert.deepEqual(await animationNames(), []);
        assert.equal(await opacity('.eyes-happy'), '1');
        await finalPose[variant]?.();
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.setViewportSize({ width: 1440, height: 900 });
      }
      assert.equal(await notesPlayed(page), afterVictory, 'layout and motion changes do not replay sound');
      assert.equal(await saved(), savedResult);
      assert.equal(await summary.textContent(), headingText);
      if (i === 0) {
        const sound = page.getByRole('switch', { name: 'Sound' });
        await sound.tap();
        await replay.tap();
        assert.equal(await notesPlayed(page), afterVictory, 'a muted replay changes only the animation');
        await sound.tap();
        assert.equal(await notesPlayed(page), afterVictory, 'unmuting does not replay a celebration');
        await replay.tap();
        await expectNotes(page, afterVictory, victory);
      }
      if (i === 7) {
        await page.evaluate(async () => {
          const context = window.lastSoundContext;
          await context.suspend();
          const resume = context.resume.bind(context);
          context.resume = () => {
            context.resume = resume;
            return new Promise((resolve) => {
              window.finishCueResume = async () => resolve(await resume());
            });
          };
        });
        const beforeReplay = await notesPlayed(page);
        await replay.press('Enter');
        await page.waitForFunction(() => typeof window.finishCueResume === 'function');
        await playAgain.press('Enter');
        await page.evaluate(() => window.finishCueResume());
        assert.equal(await scene.count(), 0);
        assert.equal(await notesPlayed(page), beforeReplay, 'a replay waiting for audio unlock is canceled when a new run starts');
        break;
      }
      await pickAnother.press('Enter');
      assert(await game.evaluate((element) => element.matches(':focus')));
      assert.equal(await scene.count(), 0);
    }
  } finally {
    await context.close();
  }
}

async function checkCorrectCelebration(browser, base, screenshots) {
  const games = [
    ['frame', 'Ten Frame'],
    ['quicksum', 'Quicksum'],
    ['grid', 'GridSum'],
    // Petals runs before Rows: it checks the fresh default, and choosing Rows is saved.
    ['petals', 'Number Bonds'],
    ['rows', 'Number Bonds'],
  ];
  for (const [width, height, scale] of [[390, 844, 1], [320, 740, 1], [1227, 870, 1.5], [1440, 900, 1]]) {
    for (const mode of ['Practice', 'Arcade']) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: width < 500 });
      try {
        await trackSound(page);
        await page.addInitScript(() => {
          let seed = 15;
          Math.random = () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 2 ** 32;
          };
        });
        await page.clock.install();
        await page.clock.pauseAt(new Date(Date.now() + 1000));
        for (const [board, name] of games) {
          await page.goto(new URL('/trainyobrain/', base).href);
          await page.getByRole('radio', { name, exact: true }).check({ force: true });
          await setLobbyMode(page, mode);
          if (board === 'quicksum' || board === 'rows') {
            await openCustomize(page);
            if (board === 'quicksum') {
              await page.getByLabel('Numbers to add').selectOption('8');
              await setPickerValue(page, 'Maximum number', 100);
              await page.evaluate(() => { Math.random = () => 0.99999; });
            } else {
              await page.getByLabel('Layout').selectOption('rows');
              if (width === 320) await page.getByLabel('Tiles to show').selectOption('3');
            }
            await closeCustomize(page);
          }
          await page.getByRole('button', { name: "Let's play" }).click();
          const play = page.locator('.play-area');
          await play.waitFor();
          const label = `${mode} ${board} at ${width}px`;
          await assertFits(page, `${label} before answering`);
          assert.equal(await notesPlayed(page), 0, 'starting play is quiet');
          let beforeAnswer = 0;
          const activate = (button) => width < 500 ? button.tap() : button.press('Enter');
          if (board === 'frame') {
            const dots = await play.locator('.frame-dot:not(.missing)').count();
            const missing = (await play.locator('h2').textContent()).includes('more');
            const size = await play.locator('.frame-cell').count();
            await activate(play.getByRole('button', { name: String(missing ? size - dots : dots), exact: true }));
          } else if (board === 'quicksum') {
            assert.equal(await play.locator('.quicksum-problem strong').textContent(), Array(8).fill('100').join(' + '));
            await activate(play.getByRole('button', { name: '800', exact: true }));
          } else if (board === 'grid') {
            const tiles = play.locator('[data-tile]');
            const values = (await tiles.allTextContents()).map(Number);
            const remaining = [...values];
            for (let group; (group = findGroup(remaining, 10));) {
              for (const index of group) {
                await activate(play.locator(`[data-tile="${index}"]`));
                remaining[index] = null;
              }
            }
            beforeAnswer = await notesPlayed(page);
            await numberPicker(page, totalLabel).selectOption(String(values.reduce((a, b) => a + b, 0)));
          } else {
            const tiles = play.locator('[data-tile]');
            const values = (await tiles.allTextContents()).map(Number);
            const [first, second, last] = findBonds(values)[0];
            await activate(tiles.nth(first));
            await activate(tiles.nth(second));
            beforeAnswer = await expectNotes(page, 0, [523, 659]);
            await activate(tiles.nth(last));
          }
          const fx = play.locator(`.correct-celebration[data-board=${board}]`);
          await fx.locator('.correct-badge').waitFor();
          await expectNotes(page, beforeAnswer, board === 'petals' || board === 'rows'
            ? [784, 523, 659, 784]
            : [523, 659, 784]);
          assert.equal(await fx.getAttribute('aria-hidden'), 'true');
          const evidence = await fx.evaluate((element) => {
            const animations = element.getAnimations({ subtree: true });
            const at = (time) => animations.forEach((animation) => {
              animation.pause();
              animation.currentTime = time;
            });
            const box = (el) => el.getBoundingClientRect();
            const host = element.parentElement;
            const lap = element.querySelector('.correct-lap');
            const badge = element.querySelector('.correct-badge');
            const brain = element.querySelector('.correct-brain');
            const opacity = (el) => Number(getComputedStyle(el).opacity);
            const overlaps = (a, b) => a.right > b.left && b.right > a.left && a.top < b.bottom && b.top < a.bottom;
            at(300);
            const onBeat = parseFloat(getComputedStyle(lap.querySelector('path')).strokeDashoffset) === 0 && opacity(badge) > .99;
            at(890);
            const cleared = [lap, badge, brain, ...element.querySelectorAll('.correct-star')].every((el) => opacity(el) === 0);
            at(475);
            const b = box(brain);
            const brainVisible = opacity(brain) === 1 && b.bottom > 0 && Math.max(0, b.top) + 35 < Math.min(innerHeight, box(host).top);
            const check = box(badge);
            let fits;
            if (element.dataset.board === 'quicksum') {
              const text = document.createRange();
              text.selectNodeContents(host.querySelector('strong'));
              fits = [...text.getClientRects()].every((rect) => rect.right <= check.left);
            } else if (element.dataset.board === 'rows') {
              const tiles = [...host.querySelectorAll('[aria-pressed=false]')];
              fits = tiles.length
                ? tiles.some((tile) => overlaps(check, box(tile)))
                : Math.abs((check.top + check.bottom) / 2 - box(host).bottom) < 1;
            } else if (element.dataset.board === 'grid') {
              const controls = host.querySelector('.grid-sum-controls');
              fits = !overlaps(check, box(controls)) && box(lap).top <= box(controls).top &&
                box(lap).bottom >= box(host.querySelector('.grid-sum-board')).bottom;
            } else {
              const center = box(host.querySelector('.flower-center') ?? host);
              fits = Math.abs(check.left + check.right - center.left - center.right) < 1 &&
                Math.abs(check.top + check.bottom - center.top - center.bottom) < 1;
            }
            return { onBeat, cleared, brainVisible, fits, interactive: getComputedStyle(element).pointerEvents };
          });
          assert.deepEqual(evidence, { onBeat: true, cleared: true, brainVisible: true, fits: true, interactive: 'none' },
            label);
          await assertFits(page, label);
          if (width === 390 || width === 1440) {
            await page.screenshot({ path: path.join(screenshots, `correct-${mode.toLowerCase()}-${board}-${width}.png`) });
          }
          if (width === 320 && mode === 'Practice') {
            const feedback = board === 'grid' ? play.locator('.grid-sum-prompt strong') : play.locator('.frame-feedback strong');
            await page.emulateMedia({ reducedMotion: 'reduce' });
            assert(await feedback.isVisible());
            assert(!(await fx.isVisible()));
            assert.equal(await play.evaluate((element) => element.getAnimations({ subtree: true }).length), 0);
            await page.emulateMedia({ reducedMotion: 'no-preference' });
          }
          await page.clock.runFor(899);
          assert.equal(await fx.count(), 1);
          await page.clock.runFor(1);
          await fx.waitFor({ state: 'detached' });
        }
      } finally {
        await page.close();
      }
    }
  }
}

async function checkQuit(browser, base, screenshots) {
  const home = new URL('/trainyobrain/', base).href;
  for (const [width, height, touch] of [[1440, 900, false], [390, 844, true], [320, 740, true]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch });
    try {
      await page.clock.install({ time: new Date('2026-12-22T12:00:00Z') });
      await page.clock.pauseAt(new Date('2026-12-22T12:00:01Z'));
      const press = (control) => (touch ? control.tap() : control.click());
      const quit = page.getByRole('button', { name: 'Quit', exact: true });
      const dialog = page.getByRole('dialog', { name: 'Quit this game?' });
      const keep = dialog.getByRole('button', { name: 'Keep playing', exact: true });
      const leave = dialog.getByRole('button', { name: 'Quit game', exact: true });
      const numbers = page.locator('#quicksum-numbers');
      const lobby = page.getByRole('heading', { name: 'Better, Faster, Smarter', exact: true });
      const focused = (control) => control.evaluate((element) => element === document.activeElement);
      const saved = () => page.evaluate(() => JSON.stringify([Object.entries(localStorage).sort(), Object.entries(sessionStorage).sort()]));
      const runs = () => page.evaluate(() => JSON.parse(localStorage.getItem('trainyobrain.arcade-stats.v1') ?? '{"recent":[]}').recent.length);

      // Direct entry: cancelling keeps the exact problem and focus; confirming returns to the lobby.
      await page.goto(`${home}?game=quicksum`);
      await numbers.waitFor();
      const problem = await numbers.innerText();
      const box = await quit.boundingBox();
      assert(box.width >= 44 && box.height >= 44 && box.y >= 0 && box.y + box.height <= height, 'Quit is touch-sized and on screen');
      await assertFits(page, 'direct play with Quit');
      assert.equal(await page.locator('.play-tools .quit-game').count(), 1, 'Quit sits in the shared play tools');
      assert(await page.locator('.play-player').count() <= 1, 'play never shows a second player tag');
      await page.screenshot({ path: path.join(screenshots, `quit-${width}.png`) });
      await press(quit);
      await dialog.waitFor();
      assert(await focused(keep), 'the confirmation opens on Keep playing');
      await assertFits(page, 'quit confirmation');
      await page.screenshot({ path: path.join(screenshots, `quit-dialog-${width}.png`) });
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      assert(await focused(quit), 'Escape returns focus to Quit');
      assert.equal(await numbers.innerText(), problem, 'Escape keeps the problem');
      await press(quit);
      await press(keep);
      await dialog.waitFor({ state: 'hidden' });
      assert(await focused(quit), 'Keep playing returns focus to Quit');
      assert.equal(await numbers.innerText(), problem, 'Keep playing keeps the problem');
      const before = await saved();
      await press(quit);
      await press(leave);
      await lobby.waitFor();
      assert.equal(page.url(), home, 'Quit returns to the lobby on the same host');
      assert.equal(await saved(), before, 'quitting keeps the player and saved preferences');
      if (width !== 1440) continue;

      // Arcade: time spent deciding is not counted, and a quit run is never recorded.
      await openCustomize(page);
      await page.getByLabel('Numbers to add').selectOption('2');
      await setPickerValue(page, 'Maximum number', 1);
      await setPickerValue(page, 'Rounds', 2);
      await closeCustomize(page);
      const play = page.getByRole('button', { name: "Let's play" });
      const correct = page.getByRole('group', { name: 'Answer choices', exact: true }).getByRole('button', { name: '2', exact: true });
      const progress = (count) => page.locator('.arcade-progress').getByRole('status').filter({ hasText: `${count} of 2 rounds completed` });
      await play.click();
      await progress(0).waitFor();
      await page.clock.runFor(200);
      await correct.click();
      await progress(1).waitFor();
      await page.clock.runFor(950);
      await correct.and(page.locator(':enabled')).waitFor();
      await page.clock.runFor(100);
      await quit.click();
      await page.clock.runFor(5000);
      await keep.click();
      await page.clock.runFor(50);
      // How to play shares the same paused clock, so both dialogs are excluded.
      await page.getByRole('button', { name: 'How to play', exact: true }).click();
      await page.clock.runFor(3000);
      await page.keyboard.press('Escape');
      await page.getByRole('dialog', { name: 'How to play Quicksum' }).waitFor({ state: 'hidden' });
      await page.clock.runFor(50);
      await correct.click();
      await page.clock.runFor(950);
      await page.getByText('Average time per question: 0.2s', { exact: true }).waitFor();
      assert.equal(await runs(), 1);
      await page.getByRole('button', { name: 'Pick another game' }).click();
      await play.click();
      await progress(0).waitFor();
      await page.clock.runFor(200);
      await correct.click();
      await progress(1).waitFor();
      const midRun = await saved();
      await quit.click();
      assert.match(await dialog.innerText(), /This arcade run won’t be saved/);
      await leave.click();
      await lobby.waitFor();
      assert(await focused(page.getByRole('radio', { name: 'Quicksum', exact: true })), 'focus returns to the chosen game');
      assert.equal(await runs(), 1, 'a quit arcade run is not recorded');
      assert.equal(await saved(), midRun, 'quitting keeps stats, the player and saved preferences');

      await page.evaluate(() => { document.documentElement.dataset.replayCheck = 'same-document'; });
      const choose = (name) => page.getByRole('radio', { name, exact: true }).locator('..').click();
      await choose('Ten Frame');
      await setLobbyMode(page, 'Practice');
      await play.click();
      const dots = page.locator('#dot-frame .frame-dot:not(.missing)');
      await dots.first().waitFor();
      await page.clock.runFor(500);
      await page.getByRole('group', { name: 'Number choices' })
        .getByRole('button', { name: String(await dots.count()), exact: true }).click();
      const frameBest = page.getByRole('region', { name: 'My best times' }).locator('dl > div')
        .filter({ hasText: /^10-frame.*Count dots/s }).locator('dd');
      await frameBest.filter({ hasText: /^\d/ }).waitFor();
      const recordedBest = await frameBest.textContent();
      assert.match(recordedBest, /^\d/);

      for (const mode of ['Practice', 'Arcade']) {
        await quit.click();
        await leave.click();
        await lobby.waitFor();
        await setLobbyMode(page, mode);
        await play.click();
        assert.equal(await frameBest.textContent(), recordedBest, `${mode} immediately shows the saved Ten Frame best`);
        assert.equal(await page.locator('html').getAttribute('data-replay-check'), 'same-document', 'replaying does not reload the lobby');
      }
    } finally {
      await page.close();
    }
  }
}

async function checkHosting(browser, home, expectWelcome = false) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('requestfailed', (request) => errors.push(`${request.failure().errorText} ${request.url()}`));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  try {
    assert.equal((await page.goto(new URL('?game=quicksum', home).href)).status(), 200);
    await page.locator('.quicksum-problem strong').waitFor();
    await page.getByRole('button', { name: 'How to play', exact: true }).click();
    const rules = page.getByRole('dialog', { name: 'How to play Quicksum' });
    await rules.getByText(/add all the numbers/i).waitFor();
    await rules.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Quit', exact: true }).click();
    await page.getByRole('dialog', { name: 'Quit this game?' }).getByRole('button', { name: 'Quit game' }).click();
    const firstVisit = page.locator('.first-visit');
    if (expectWelcome) await firstVisit.waitFor();
    else await page.locator('.first-visit, .training-home').waitFor();
    if (await firstVisit.isVisible()) {
      await firstVisit.locator('.training-brand-wordmark').evaluate((image) => image.decode());
      await firstVisit.getByRole('button', { name: 'Skip for now' }).click();
    }
    await page.locator('.training-home').waitFor();
    assert.equal(page.url(), home, 'Quit returns to the lobby on the same host');
    await page.locator('.training-brand-mark, .training-brand-wordmark').evaluateAll(
      (images) => Promise.all(images.map((image) => image.decode())),
    );
    assert.equal((await page.goto(new URL('?game=wordmix', home).href)).status(), 200);
    await page.getByRole('heading', { name: 'Make the word', exact: true }).waitFor();
    assert.equal((await page.goto(new URL('?game=missing-number', home).href)).status(), 200);
    await page.getByRole('heading', { name: 'What number is missing?', exact: true }).waitFor();
    assert.equal((await page.goto(new URL('?game=first-letter', home).href)).status(), 200);
    await page.locator('.first-letter-picture img').evaluate((image) => image.decode());
    assert.equal((await page.goto(new URL('?game=array-multiply', home).href)).status(), 200);
    await page.getByRole('heading', { name: 'What multiplication matches?', exact: true }).waitFor();
    assert.equal((await page.goto(new URL('?view=stats', home).href)).status(), 200);
    await page.getByRole('heading', { name: 'My progress', exact: true }).waitFor();
    await page.getByRole('link', { name: 'Back to lobby', exact: true }).click();
    await page.locator('.training-home').waitFor();
    assert.equal(page.url(), home);
    const wordmark = page.locator('.training-brand-wordmark');
    await wordmark.evaluate((image) => image.decode());
    assert.deepEqual(errors, [], `startup and navigation errors at ${home}`);
  } finally {
    await page.close();
  }
}

async function checkGameGuides(browser, home) {
  const canonical = 'https://trainyobrain.com/';
  const games = [
    ['First Letter', 'first-letter', 'firstletter', /S for sun, Tr for trumpet, Sh for ship, or Th for thumb/],
    ['Ten Frame', 'ten-frame', 'frame', /six spaces have dots/],
    ['Array Multiply', 'array-multiply', 'multiply', /three rows with four dots/],
  ];
  const staticPage = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 320, height: 740 } });
  const playPage = await browser.newPage();
  try {
    const canonicalLink = (page) => page.locator('link[rel="canonical"]').getAttribute('href');
    const description = (page) => page.locator('meta[name="description"]').getAttribute('content');
    assert.equal((await staticPage.goto(home)).status(), 200);
    assert.match(await staticPage.title(), /Free Math & Word Games for Kids/);
    assert.equal(await canonicalLink(staticPage), canonical);
    const titles = new Set([await staticPage.title()]);
    const homeDescription = await description(staticPage);
    assert.match(homeDescription, /home or school/);
    const descriptions = new Set([homeDescription]);
    const urls = [canonical];
    for (const [name, slug, id, example] of games) {
      const path = `games/${slug}/`;
      const url = new URL(path, home).href;
      urls.push(new URL(path, canonical).href);
      assert.equal((await staticPage.goto(url)).status(), 200);
      assert.equal(await canonicalLink(staticPage), urls.at(-1));
      assert.match(await staticPage.title(), new RegExp(name));
      assert((await description(staticPage))?.trim());
      titles.add(await staticPage.title());
      descriptions.add(await description(staticPage));
      assert.match(await staticPage.getByRole('heading', { level: 1 }).innerText(), new RegExp(name));
      assert.match(await staticPage.locator('main').innerText(), example);
      const play = staticPage.getByRole('link', { name: `Play ${name}`, exact: true });
      assert((await play.boundingBox()).height >= 44);
      assert.equal(await play.evaluate((link) => link.href), new URL(`?game=${slug}`, home).href);
      await assertFits(staticPage, name);

      await playPage.goto(url);
      await playPage.getByRole('link', { name: `Play ${name}`, exact: true }).click();
      await playPage.locator(`#play [data-game="${id}"]`).first().waitFor();
      assert.equal(playPage.url(), new URL(`?game=${slug}`, home).href);
      assert.equal(await playPage.title(), `${name} · TrainYoBrain`);
      assert.equal(await canonicalLink(playPage), canonical);
      await staticPage.getByRole('link', { name: 'TrainYoBrain home' }).click();
    }
    assert.equal(titles.size, 4);
    assert.equal(descriptions.size, 4);
    await playPage.goto(new URL('?view=stats', home).href);
    await playPage.getByRole('heading', { name: 'My progress', exact: true }).waitFor();
    assert.equal(await playPage.title(), 'My progress · TrainYoBrain');
    const sitemap = await staticPage.request.get(new URL('sitemap.xml', home).href);
    assert.equal(sitemap.status(), 200);
    assert.deepEqual(Array.from((await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g), ([, url]) => url), urls);
    const robots = await staticPage.request.get(new URL('robots.txt', home).href);
    assert.equal(robots.status(), 200);
    assert.match(await robots.text(), /^Sitemap: https:\/\/trainyobrain\.com\/sitemap\.xml$/m);
  } finally {
    await staticPage.close();
    await playPage.close();
  }
}

async function checkLocalHosting(browser, dist, base) {
  const rootSite = createServer(dist, '/');
  await new Promise((resolve) => rootSite.listen(0, '127.0.0.1', resolve));
  try {
    for (const home of [`http://127.0.0.1:${rootSite.address().port}/`, new URL('/trainyobrain/', base).href]) {
      await checkHosting(browser, home, true);
      await checkGameGuides(browser, home);
    }
  } finally {
    rootSite.close();
  }
}

async function checkLocalStats(browser, dist, base, screenshots) {
  const rootSite = createServer(dist, '/');
  await new Promise((resolve) => rootSite.listen(0, '127.0.0.1', resolve));
  try {
    await require('./stats-progress.cjs')(browser, base, screenshots);
    await require('./stats-reset.cjs')(browser, base, screenshots, `http://127.0.0.1:${rootSite.address().port}/`);
  } finally {
    rootSite.close();
  }
}

async function checkGuestHandoff(browser, home, screenshots) {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  try {
    const guest = await context.newPage();
    await guest.goto(home);
    await openCustomize(guest);
    await guest.getByRole('radio', { name: 'Arcade', exact: true }).locator('..').click();
    await setPickerValue(guest, 'Rounds', 1);
    await guest.getByLabel('Numbers to add').selectOption('2');
    await setPickerValue(guest, 'Maximum number', 1);
    await closeCustomize(guest);
    await guest.getByRole('button', { name: "Let's play", exact: true }).click();
    const answer = guest.getByRole('group', { name: 'Answer choices' }).getByRole('button', { name: '2', exact: true });
    await answer.click();
    const recap = guest.locator('#arcade-summary');
    await recap.waitFor();
    const showStats = guest.getByRole('link', { name: 'Show stats', exact: true });
    const firstRunId = new URL(await showStats.getAttribute('href'), guest.url()).searchParams.get('run');

    const guestLobby = await context.newPage();
    await guestLobby.goto(home);
    const lobbyToggle = guestLobby.locator('#player-toggle');
    await lobbyToggle.getByText('Add player').waitFor({ state: 'attached' });

    const otherTab = await context.newPage();
    await otherTab.goto(home);
    await otherTab.locator('#player-toggle').click();
    const otherPicker = otherTab.getByRole('dialog', { name: 'Players', exact: true });
    await otherPicker.getByLabel('Player name').fill('New player');
    await otherPicker.getByRole('button', { name: 'Add player', exact: true }).click();
    await otherPicker.getByRole('button', { name: 'New player starts fresh', exact: true }).click();
    await otherPicker.waitFor({ state: 'hidden' });
    await otherTab.close();

    const switchPlayer = guest.getByRole('button', { name: 'Switch player', exact: true });
    await switchPlayer.press('Enter');
    const picker = guest.getByRole('dialog', { name: 'Players', exact: true });
    assert.equal(await picker.getByRole('button', { name: 'New player', exact: true }).getAttribute('aria-pressed'), 'false');
    await guest.keyboard.press('Escape');
    await picker.waitFor({ state: 'hidden' });
    await recap.waitFor();
    await guest.getByRole('button', { name: 'Play again', exact: true }).click();
    await answer.click();
    await recap.waitFor();
    assert.equal(await guest.locator('.summary-player').count(), 0, 'a guest replay must not adopt the other tab player');
    const records = (page) => page.evaluate(() => {
      const { current } = JSON.parse(localStorage.getItem('trainyobrain.players.v1'));
      const prefix = `trainyobrain.player.${current}.`;
      return {
        guestRuns: JSON.parse(localStorage.getItem('trainyobrain.arcade-stats.v1')).recent.length,
        guestPlays: JSON.parse(localStorage.getItem('trainyobrain.play-history.v1')).length,
        other: Object.keys(localStorage).filter((key) => key.startsWith(prefix)),
      };
    });
    assert.deepEqual(await records(guest), { guestRuns: 2, guestPlays: 2, other: [] }, 'both runs belong only to the guest');

    const statsUrl = new URL(await showStats.getAttribute('href'), guest.url());
    assert.equal(statsUrl.searchParams.get('player'), 'guest');
    const stats = await context.newPage();
    await stats.goto(statsUrl.href);
    assert.equal(await stats.locator('#stats-player-name').textContent(), 'Guest');
    await stats.getByRole('heading', { name: 'Your latest game', exact: true }).waitFor();
    statsUrl.searchParams.set('run', firstRunId);
    await stats.goto(statsUrl.href);
    await stats.getByRole('heading', { name: 'A past game', exact: true }).waitFor();
    assert.equal(await stats.getByRole('button', { name: 'See all 1 answer, Quicksum run #1', exact: true }).innerText(),
      'See all 1 answer');

    await lobbyToggle.press('Enter');
    const lobbyPicker = guestLobby.getByRole('dialog', { name: 'Players', exact: true });
    const newPlayer = lobbyPicker.getByRole('button', { name: 'New player', exact: true });
    await newPlayer.waitFor();
    await guestLobby.screenshot({ path: path.join(screenshots, 'guest-tab-picker.png') });
    assert.equal(await newPlayer.getAttribute('aria-pressed'), 'false', 'opening the lobby picker does not switch Guest');
    await guestLobby.keyboard.press('Escape');
    await lobbyPicker.waitFor({ state: 'hidden' });
    assert.equal(await lobbyToggle.evaluate((element) => element === document.activeElement), true);
    assert.equal(await lobbyToggle.textContent(), 'Players', 'closing the picker leaves Guest active');

    await guestLobby.reload();
    await lobbyToggle.getByText('Players', { exact: true }).waitFor({ state: 'attached' });
    await guestLobby.getByRole('button', { name: "Let's play", exact: true }).click();
    await guestLobby.getByRole('group', { name: 'Answer choices' }).getByRole('button', { name: '2', exact: true }).click();
    await guestLobby.locator('#arcade-summary').waitFor();
    assert.equal(await guestLobby.locator('.summary-player').count(), 0, 'the reloaded tab plays as Guest');
    assert.deepEqual(await records(guestLobby), { guestRuns: 3, guestPlays: 3, other: [] }, 'the reloaded tab saves only to Guest storage');

    await guest.getByRole('button', { name: 'Play again', exact: true }).click();
    await guest.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'trainyobrain.arcade-stats.v1') throw new DOMException('Storage full', 'QuotaExceededError');
        return setItem.call(this, key, value);
      };
    });
    await answer.click();
    await recap.waitFor();
    await guest.getByText('This browser could not save your arcade run.', { exact: true }).waitFor();
    const failedUrl = new URL(await showStats.getAttribute('href'), guest.url());
    assert.equal(failedUrl.searchParams.get('player'), 'guest');
    await stats.goto(failedUrl.href);
    await stats.reload();
    const unavailable = stats.getByRole('heading', { name: 'This run is unavailable', exact: true });
    await unavailable.waitFor();
    assert.equal(await stats.locator('#stats-player-name').textContent(), 'Guest');
    assert.equal(await stats.getByRole('heading', { name: 'Your latest game', exact: true }).count(), 0);
    await stats.getByRole('button', { name: 'Parent', exact: true }).click();
    await unavailable.waitFor();
    const noRunUrl = new URL(failedUrl);
    noRunUrl.searchParams.delete('run');
    noRunUrl.searchParams.set('tab', 'Progress');
    await stats.goto(noRunUrl.href);
    await stats.getByRole('heading', { name: 'Your latest game', exact: true }).waitFor();
    failedUrl.searchParams.set('player', 'missing-player');
    await stats.goto(failedUrl.href);
    await stats.getByText('This player is no longer available.', { exact: true }).waitFor();
    await stats.close();

    await switchPlayer.press('Enter');
    await picker.getByRole('button', { name: 'New player', exact: true }).click();
    await guest.getByRole('button', { name: 'Same game', exact: true }).waitFor();
    await guest.getByRole('button', { name: 'Choose a game', exact: true }).waitFor();
  } finally {
    await context.close();
  }
}

async function playPlayers(page, touch, screenshots, width) {
  const press = (control) => (touch ? control.tap() : control.click());
  const nameOf = async (tag) => (await tag.textContent()).replace(/^Player: /, '');
  const home = () => page.goto(new URL('./', page.url()).href);
  const lobby = page.getByRole('heading', { name: 'Better, Faster, Smarter', exact: true });
  const toggle = page.locator('#player-toggle');
  const headbandFill = (badge) => badge.locator('svg.player-badge > path').nth(1).getAttribute('fill');
  const bar = page.locator('.training-intro');
  const status = page.locator('.player-status');
  const modeSummary = page.locator('.lobby-setup-summary');
  const pick = (name) => page.getByRole('radio', { name, exact: true });
  const selectGame = (name) => press(pick(name).locator('..'));
  const start = page.getByRole('button', { name: "Let's play" });
  const frameSize = async () => {
    await selectGame('Ten Frame');
    await openCustomize(page);
    const size = await page.getByLabel('Frame size').inputValue();
    await closeCustomize(page, 'Cancel');
    return size;
  };
  await lobby.waitFor();
  assert.equal(await toggle.textContent(), 'Add player');
  await assertFits(page);
  if (touch) {
    const play = await start.boundingBox();
    assert(play && play.y + play.height <= page.viewportSize().height, 'the player bar keeps Play in the first screen');
  }

  // Arcade settings saved before players existed, without ever starting a game.
  await selectGame('Ten Frame');
  await openCustomize(page);
  await page.getByLabel('Frame size').selectOption('5');
  await setPickerValue(page, 'Rounds', 7);
  await closeCustomize(page);
  await page.reload();
  assert.equal(await frameSize(), '5', 'Arcade edits survive a reload without playing');
  assert.equal(await lobbyRounds(page), 7);
  await home();
  await lobby.waitFor();

  const lobbyTop = () => page.locator('.lobby-form').evaluate((form) => form.getBoundingClientRect().top + scrollY);
  const steadyTop = await lobbyTop();
  await press(toggle);
  const panel = page.getByRole('dialog', { name: 'Players', exact: true });
  const closePanel = panel.getByRole('button', { name: 'Close', exact: true });
  const notice = panel.locator('.player-notice');
  await bar.getByText('Players and their times stay on this device.', { exact: true }).waitFor();
  assert.equal(await lobbyTop(), steadyTop, 'opening the players dialog does not move the lobby');
  assert(await closePanel.evaluate((button) => button === document.activeElement), 'Close receives initial focus');
  const card = await panel.boundingBox();
  const viewport = page.viewportSize();
  assert(card && card.x >= 0 && card.y >= 0 && card.x + card.width <= viewport.width
    && card.y + card.height <= viewport.height, 'the players dialog fits the viewport');
  if (!touch) {
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert(await toggle.evaluate((button) => button.matches(':focus')), 'Escape returns to the Players button');
    await press(toggle);
    await page.keyboard.press('Shift+Tab');
    assert(await page.evaluate(() => !document.querySelector('.lobby-form').contains(document.activeElement)
      && document.activeElement?.id !== 'player-toggle'), 'focus stays out of the lobby while the dialog is open');
    await closePanel.focus();
  } else {
    await press(closePanel);
    await panel.waitFor({ state: 'hidden' });
    assert(await toggle.evaluate((button) => button === document.activeElement), 'Close returns to the Players button');
    await press(toggle);
  }
  assert.equal(await lobbyTop(), steadyTop, 'opening and closing the players dialog leaves the lobby in place');
  await assertFits(page);
  await page.screenshot({ path: path.join(screenshots, `players-add-${width}.png`), fullPage: true });
  const addForm = panel.getByRole('form', { name: 'Add a player' });
  const nameInput = addForm.getByLabel('Player name');
  const addPlayer = addForm.getByRole('button', { name: 'Add player', exact: true });
  assert.deepEqual(
    await panel.getByRole('button').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label') ?? button.textContent.trim())),
    ['Close', 'Add player'],
    'only Close and the add action are available before the first player',
  );
  assert(await addPlayer.isDisabled(), 'adding requires a typed name');
  if (!touch) {
    await page.keyboard.press('Tab');
    assert(await nameInput.evaluate((input) => input.matches(':focus-visible')));
  } else {
    await press(nameInput);
  }
  await nameInput.fill('   ');
  assert(await addPlayer.isDisabled(), 'spaces alone cannot be added');
  assert.equal(await nameInput.getAttribute('aria-invalid'), 'true');
  await addForm.getByRole('alert').getByText('Enter at least one non-space character.').waitFor();
  await nameInput.fill('Rocket');
  assert.equal(await nameInput.getAttribute('aria-invalid'), null);
  await press(addForm.locator('summary'));
  const newLooks = addForm.getByRole('group', { name: 'New player headband color' });
  const green = newLooks.getByRole('radio', { name: 'green flower' });
  assert(await newLooks.getByRole('radio', { name: 'Auto' }).isChecked());
  assert.equal(await headbandFill(newLooks), '#ff7a6b', 'the automatic preview shows the first unused look');
  await press(green.locator('..'));
  assert(await green.isChecked());
  assert.equal(await headbandFill(newLooks), '#7cf2b0', 'selecting a swatch updates the preview before saving');
  await assertFits(page);
  assert(await newLooks.evaluate((group) => [...group.querySelectorAll('label')].every((label) => {
    const { width, height } = label.getBoundingClientRect();
    return width >= 44 && height >= 44;
  })), 'swatches keep 44px touch targets');
  await page.screenshot({ path: path.join(screenshots, `headband-create-${width}.png`) });
  if (touch) await press(addPlayer);
  else await nameInput.press('Enter');
  await press(bar.getByRole('button', { name: 'Cancel', exact: true }));
  assert(await nameInput.evaluate((input) => input.matches(':focus')));
  assert.equal(await nameInput.inputValue(), 'Rocket');
  await press(addPlayer);
  await bar.getByText('This browser has saved settings or times. Should Rocket keep them, or start fresh?').waitFor();
  assert(await bar.locator('#player-earlier').evaluate((text) => text.matches(':focus')));
  await assertFits(page);
  await press(bar.getByRole('button', { name: 'Rocket keeps saved data', exact: true }));
  await status.getByText('Rocket added. Playing as Rocket.').waitFor();
  assert.equal(await headbandFill(toggle), '#7cf2b0', 'the choice survives the earlier-data confirmation');
  assert.equal(await frameSize(), '5', 'the first player kept the earlier settings');
  assert.equal(await lobbyRounds(page), 7, 'the first player kept the earlier round count');
  assert(await page.evaluate(() => localStorage.getItem('trainyobrain.game-settings.v1') !== null), 'earlier data is not moved');

  await press(toggle);
  const addTrigger = panel.getByRole('button', { name: 'Add a player', exact: true });
  assert.equal(await addTrigger.getAttribute('aria-expanded'), 'false');
  assert.equal(await nameInput.isVisible(), false, 'the name field is hidden when a player exists');
  assert.equal(await addPlayer.isVisible(), false, 'the submit button is hidden before opening the form');
  if (touch) await press(addTrigger);
  else await addTrigger.press('Enter');
  assert.equal(await addTrigger.getAttribute('aria-expanded'), 'true');
  assert(await nameInput.evaluate((input) => input.matches(':focus')), 'opening the form focuses the name field');
  await nameInput.fill('Tiger');
  await press(addPlayer);
  await status.getByText('Tiger added. Playing as Tiger.').waitFor();
  assert.equal(await frameSize(), '10', 'a new player starts fresh');
  await setLobbyMode(page, 'Practice');
  await page.goto(new URL('./?game=arcade', page.url()).href);
  await lobby.waitFor();
  assert.match(await modeSummary.innerText(), /Arcade/, 'the Play Arcade link overrides Practice for this visit');
  await press(start);
  await press(page.getByRole('button', { name: 'Quit', exact: true }));
  await press(page.getByRole('dialog', { name: 'Quit this game?' }).getByRole('button', { name: 'Quit game' }));
  await lobby.waitFor();
  assert.match(await modeSummary.innerText(), /Arcade/, 'returning from a game retains the Arcade visit override');
  await page.goto(new URL('./?game=ten-frame', page.url()).href);
  await press(page.getByText('Game settings', { exact: true }));
  assert.equal(await page.getByLabel('Frame size').inputValue(), '10');
  await page.getByLabel('Question').selectOption('missing');
  await home();
  assert.match(await modeSummary.innerText(), /Practice/, 'lobby mode persists through direct navigation');
  await frameSize();
  await openCustomize(page);
  assert.equal(await page.getByLabel('Question').inputValue(), 'missing', 'direct edits are restored in the lobby');
  await closeCustomize(page, 'Cancel');
  await page.reload();
  await lobby.waitFor();
  assert.equal(await nameOf(toggle), 'Tiger', 'the chosen player is remembered');
  assert.equal(await headbandFill(toggle), '#ff7a6b', 'no selection still assigns the first unused look');

  await press(toggle);
  assert.equal(await addTrigger.getAttribute('aria-expanded'), 'false', 'reopening the dialog collapses the form again');
  const choice = (name) => bar.getByRole('list', { name: 'Players' }).getByRole('button', { name, exact: true });
  assert.equal(await choice('Tiger').getAttribute('aria-pressed'), 'true');
  for (const button of await bar.locator('button:visible').all()) {
    const box = await button.boundingBox();
    assert(box && box.height >= 44 && box.width >= 44, 'player buttons keep 44px touch targets');
  }
  if (width === 390 || width === 1280) {
    await page.screenshot({ path: path.join(screenshots, `players-list-${width}.png`), fullPage: true });
  }
  const changeHeadband = (name) => panel.getByRole('button', { name: `Change headband color for ${name}` });
  const saveHeadband = panel.getByRole('button', { name: 'Save headband' });
  await press(changeHeadband('Rocket'));
  const editLooks = panel.getByRole('group', { name: 'Headband color for Rocket' });
  const greenEdit = editLooks.getByRole('radio', { name: 'green flower' });
  const purple = editLooks.getByRole('radio', { name: 'purple diamond' });
  assert(await greenEdit.evaluate((input) => input === document.activeElement), 'editing focuses the saved color');
  if (touch) await press(purple.locator('..'));
  else {
    await page.keyboard.press('ArrowRight');
    assert(await purple.locator('..').locator('.headband-swatch').evaluate((swatch) =>
      getComputedStyle(swatch).outlineStyle === 'solid'), 'keyboard focus is visible on the swatch');
  }
  assert(await purple.isChecked());
  assert.equal(await headbandFill(editLooks), '#c7a4ff');
  assert.equal(await headbandFill(toggle), '#ff7a6b', 'preview does not change the active badge');
  await assertFits(page);
  await page.screenshot({ path: path.join(screenshots, `headband-edit-${width}.png`) });
  await press(panel.getByRole('button', { name: 'Cancel headband change' }));
  assert.equal(await headbandFill(choice('Rocket')), '#7cf2b0', 'cancel leaves the saved look intact');
  await press(changeHeadband('Rocket'));
  await press(purple.locator('..'));
  await press(saveHeadband);
  await notice.getByText('Headband saved for Rocket.').waitFor();
  assert.equal(await nameOf(toggle), 'Tiger', 'editing another player does not switch turns');
  assert.equal(await headbandFill(choice('Rocket')), '#c7a4ff');
  await press(changeHeadband('Tiger'));
  await press(panel.getByRole('radio', { name: 'blue moon' }).locator('..'));
  await press(saveHeadband);
  await notice.getByText('Headband saved for Tiger.').waitFor();
  assert.equal(await headbandFill(toggle), '#59d8ff', 'saving the active player refreshes the lobby badge');
  await page.reload();
  await lobby.waitFor();
  assert.equal(await headbandFill(toggle), '#59d8ff', 'the edited headband survives a reload');
  await page.goto(new URL('./?game=arcade', page.url()).href);
  await lobby.waitFor();
  await press(toggle);
  assert.equal(await headbandFill(choice('Rocket')), '#c7a4ff', 'the other saved headband survives a reload');
  const rename = async (from, to) => {
    await press(bar.getByRole('button', { name: `Edit ${from}`, exact: true }));
    const field = bar.getByLabel(`New name for ${from}`);
    assert(await field.evaluate((input) => input.matches(':focus')), 'Rename moves focus to the name field');
    await field.fill(to);
    await press(bar.getByRole('button', { name: 'Save', exact: true }));
    await notice.getByText(`Renamed to ${to}.`).waitFor();
  };
  await rename('Tiger', 'Tigger');
  assert.equal(await nameOf(toggle), 'Tigger', 'renaming keeps the current player');
  assert.match(await modeSummary.textContent(), /Arcade/, 'renaming the current player preserves the Arcade visit override');
  await assertFits(page);
  await rename('Tigger', 'Tiger');
  await press(choice('Rocket'));
  await status.getByText('Playing as Rocket.').waitFor();
  assert.equal(await frameSize(), '5');

  // Turns on one device: each player chases their own best.
  await setLobbyMode(page, 'Arcade');
  await selectGame('Quicksum');
  const customizeDialog = await openCustomize(page);
  if (!touch) {
    const key = 'trainyobrain.game-settings.v1';
    await page.evaluate((key) => {
      const saved = JSON.parse(localStorage.getItem(key));
      saved.games.quicksum = { addends: 3, maximum: 8 };
      localStorage.setItem(key, JSON.stringify(saved));
    }, key);
    await page.getByLabel('Numbers to add').selectOption('2');
    await closeCustomize(page);
    const quicksum = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).games.quicksum, key);
    assert.deepEqual(await quicksum(), { addends: 2, maximum: 8 }, "an edit preserves another tab's maximum");
    await page.evaluate((key) => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key) {
          Storage.prototype.setItem = setItem;
          throw new DOMException('Storage full', 'QuotaExceededError');
        }
        return setItem.call(this, name, value);
      };
    }, key);
    await openCustomize(page);
    await page.getByLabel('Numbers to add').selectOption('4');
    await customizeDialog.getByRole('button', { name: 'Done' }).click();
    await customizeDialog.getByRole('alert').filter({ hasText: 'The changes were not applied.' }).waitFor();
    assert.deepEqual(await quicksum(), { addends: 2, maximum: 8 }, 'a rejected edit never reaches storage');
    await closeCustomize(page, 'Cancel');
    await openCustomize(page);
    assert.equal(await page.getByLabel('Numbers to add').inputValue(), '2', 'Cancel discards the rejected draft');
  }
  await page.getByLabel('Numbers to add').selectOption('2');
  await setPickerValue(page, 'Maximum number', 1);
  await setPickerValue(page, 'Rounds', 1);
  await closeCustomize(page);
  const complete = page.locator('#arcade-summary');
  const summaryPlayer = page.locator('.summary-player');
  const headbands = { Rocket: '#c7a4ff', Tiger: '#59d8ff' };
  const turn = async (name, milliseconds) => {
    assert.equal(await nameOf(toggle), name);
    await page.clock.runFor(6000);
    await press(start);
    assert.equal(await nameOf(page.locator('.play-player')), name);
    assert.equal(
      await page.locator('.arcade-progress svg.arcade-runner > path').nth(1).getAttribute('fill'),
      headbands[name],
      'the progress runner wears the player\'s headband color',
    );
    const choices = page.getByRole('group', { name: 'Answer choices', exact: true });
    await choices.locator('button:enabled').first().waitFor();
    await page.clock.runFor(milliseconds);
    await press(choices.getByRole('button', { name: '2', exact: true }));
    await page.clock.runFor(950);
    await page.getByText(`Average time per question: ${(milliseconds / 1000).toFixed(1)}s`, { exact: true }).waitFor();
    assert.equal(await nameOf(summaryPlayer), name);
    assert.equal(
      await summaryPlayer.locator('.visually-hidden').evaluate((label) => getComputedStyle(label).clipPath),
      'inset(50%)',
      'the "Player:" label is for screen readers only',
    );
    return complete.textContent();
  };
  const switchPlayer = page.getByRole('button', { name: 'Switch player', exact: true });
  const switchPicker = page.getByRole('dialog', { name: 'Players', exact: true });
  const closePicker = switchPicker.getByRole('button', { name: 'Close', exact: true });
  const switchChoice = (name) => switchPicker.getByRole('list', { name: 'Players' }).getByRole('button', { name, exact: true });
  const isFocused = (locator) => locator.evaluate((element) => element === document.activeElement);
  const nextPlayer = async (name, action = 'Same game') => {
    if (touch) await switchPlayer.tap();
    else await switchPlayer.press('Enter');
    if (touch) await switchChoice(name).tap();
    else await switchChoice(name).press('Enter');
    const heading = page.getByRole('heading', { name: `${name}'s turn`, exact: true });
    await heading.waitFor();
    assert(await isFocused(heading), 'focus moves to the incoming player heading');
    assert.equal(await complete.count(), 0, 'the previous recap is gone after switching');
    const same = page.getByRole('button', { name: 'Same game', exact: true });
    const choose = page.getByRole('button', { name: 'Choose a game', exact: true });
    for (const button of [same, choose]) assert((await button.boundingBox()).height >= 44);
    await assertFits(page, 'Arcade handoff');
    if (action === 'Choose a game') await page.screenshot({ path: path.join(screenshots, `players-handoff-${width}.png`) });
    if (touch) await (action === 'Same game' ? same : choose).tap();
    else {
      await page.keyboard.press('Tab');
      assert(await isFocused(same), 'Same game comes first in the handoff tab order');
      if (action === 'Choose a game') {
        await page.keyboard.press('Tab');
        assert(await isFocused(choose), 'Choose a game comes next in the handoff tab order');
      }
      await page.keyboard.press('Enter');
    }
    await lobby.waitFor();
    await status.getByText(`Playing as ${name}.`).waitFor();
    assert(await start.isVisible(), 'handoff does not start the next run');
    if (action === 'Same game') {
      assert(await pick('Quicksum').isChecked());
      assert(await isFocused(page.getByRole('heading', { name: 'Quicksum', exact: true })));
    } else {
      assert(await isFocused(pick('Quicksum')), 'Choose a game lands on the regular lobby picker');
      assert.equal(await page.getByRole('group', { name: 'Choose a game' }).getByRole('radio').count(), 10);
      assert(await page.getByRole('heading', { name: 'Most played', exact: true }).isVisible());
      assert.equal(await page.locator('.game-shelf-tiles label').first().getAttribute('data-game'), 'frame',
        'the regular picker uses the incoming player history');
    }
  };
  assert.equal(await turn('Rocket', 500), 'Arcade complete!');
  assert((await switchPlayer.boundingBox()).height >= 44);
  if (touch) await switchPlayer.tap();
  else await switchPlayer.press('Enter');
  await switchPicker.waitFor();
  assert.equal(await switchChoice('Rocket').getAttribute('aria-pressed'), 'true');
  assert(await isFocused(closePicker), 'the shared picker focuses Close on entry');
  const pickerBox = await switchPicker.boundingBox();
  const { width: viewportWidth, height: viewportHeight } = page.viewportSize();
  assert(pickerBox && pickerBox.x >= 0 && pickerBox.y >= 0
    && pickerBox.x + pickerBox.width <= viewportWidth && pickerBox.y + pickerBox.height <= viewportHeight);
  await assertFits(page, 'summary player picker');
  await page.screenshot({ path: path.join(screenshots, `players-picker-${width}.png`) });
  if (touch) await closePicker.tap();
  else await page.keyboard.press('Escape');
  await switchPicker.waitFor({ state: 'hidden' });
  assert(await isFocused(switchPlayer), 'cancelling restores focus to Switch player');
  assert.equal(await nameOf(summaryPlayer), 'Rocket', 'cancelling keeps the original recap');
  assert(await page.getByRole('button', { name: 'Play again', exact: true }).isVisible());
  assert(await page.getByRole('button', { name: 'Pick another game', exact: true }).isVisible());
  await nextPlayer('Tiger');
  assert.match(await modeSummary.innerText(), /Practice/, "switching from an Arcade summary restores the next player's mode");
  assert.deepEqual(await page.evaluate(() => {
    const { players } = JSON.parse(localStorage.getItem('trainyobrain.players.v1'));
    const tiger = players.find(({ name }) => name === 'Tiger');
    return [
      JSON.parse(localStorage.getItem('trainyobrain.arcade-stats.v1')).recent.length,
      localStorage.getItem(`trainyobrain.player.${tiger.id}.arcade-stats.v1`),
    ];
  }), [1, null], 'the finished run belongs only to Rocket');
  await setLobbyMode(page, 'Arcade');
  assert.equal(await lobbyRounds(page), 10, 'the next player does not inherit Arcade rounds');
  await openCustomize(page);
  assert.equal(await page.getByLabel('Numbers to add').inputValue(), '3', 'the next player does not inherit Quicksum settings');
  await page.getByLabel('Numbers to add').selectOption('2');
  await setPickerValue(page, 'Maximum number', 1);
  await setPickerValue(page, 'Rounds', 1);
  await closeCustomize(page);
  assert.equal(await turn('Tiger', 1000), 'Arcade complete!');
  await assertFits(page);
  await page.screenshot({ path: path.join(screenshots, `players-switch-${width}.png`) });
  await page.evaluate(() => {
    const { players } = JSON.parse(localStorage.getItem('trainyobrain.players.v1'));
    const rocket = players.find(({ name }) => name === 'Rocket');
    const prefix = `trainyobrain.player.${rocket.id}.`;
    const historyKey = `${prefix}play-history.v1`;
    const history = JSON.parse(localStorage.getItem(historyKey));
    localStorage.setItem(historyKey, JSON.stringify([...history,
      ...[3, 2, 1].map((age) => ({ game: 'frame', date: Date.now() - age })),
    ]));
    localStorage.setItem(`${prefix}most-played-flight.v1`, 'on');
  });
  await nextPlayer('Rocket', 'Choose a game');
  assert.equal(await turn('Rocket', 800), 'Arcade complete!', 'Rocket did not beat Rocket\'s own best');
  await nextPlayer('Tiger');
  assert.equal(await turn('Tiger', 900), 'Arcade complete! Personal best!', 'Tiger beat Tiger\'s own best');
  await assertFits(page);
  if (width === 390 || width === 1280) {
    await page.screenshot({ path: path.join(screenshots, `players-best-${width}.png`) });
  }

  // Another tab switching players must not move this tab, even across in-app page loads.
  const otherTab = await page.context().newPage();
  await otherTab.goto(new URL('./', page.url()).href);
  await otherTab.locator('#player-toggle').click();
  await otherTab.locator('.training-intro').getByRole('list', { name: 'Players' }).getByRole('button', { name: 'Rocket', exact: true }).click();
  await otherTab.locator('.player-status').getByText('Playing as Rocket.').waitFor();
  await otherTab.close();

  await press(page.getByRole('link', { name: 'Show stats', exact: true }));
  await page.getByRole('button', { name: 'Parent', exact: true }).click();
  await page.getByRole('heading', { name: 'Grown-up stats', exact: true }).waitFor();
  assert.equal(await page.locator('#stats-player-name').textContent(),
    'Tiger', 'this tab keeps Tiger after another tab chose Rocket');
  await page.getByRole('button', { name: 'Timing', exact: true }).click();
  assert.equal(await page.getByRole('region', { name: 'Same-settings timing' }).locator('.stats-times > div')
    .filter({ has: page.getByText('Runs', { exact: true }) }).locator('dd').textContent(), '2');
  await assertFits(page);
  const rocketRuns = () => page.evaluate(() => JSON.parse(localStorage.getItem('trainyobrain.arcade-stats.v1')).recent.length);
  const rocketBefore = await rocketRuns();
  assert(rocketBefore > 0, 'Rocket has runs before Tiger resets');
  page.once('dialog', async (dialog) => {
    assert.match(dialog.message(), /^Reset Tiger's arcade stats\? .*Practice records, settings and other players' stats stay/);
    await dialog.accept();
  });
  await press(page.getByRole('button', { name: 'Reset stats', exact: true }));
  await page.getByRole('status').filter({ hasText: 'Arcade stats reset.' }).waitFor();
  await press(page.getByRole('button', { name: 'History', exact: true }));
  assert.equal(await page.getByRole('list', { name: 'Recent runs' }).count(), 0, 'Tiger starts over');
  assert.equal(await rocketRuns(), rocketBefore, 'resetting Tiger keeps Rocket\'s runs');

  await home();
  await lobby.waitFor();
  const tiger = await page.evaluate(
    () => JSON.parse(localStorage.getItem('trainyobrain.players.v1')).players.find(({ name }) => name === 'Tiger').id,
  );
  await press(toggle);
  await press(bar.getByRole('button', { name: 'Remove Tiger', exact: true }));
  await bar.getByText("Remove Tiger? Tiger's times and stats on this device will be erased.").waitFor();
  await assertFits(page);
  await press(bar.getByRole('button', { name: 'Remove Tiger', exact: true }));
  await notice.getByText('Tiger removed.').waitFor();
  assert(await closePanel.evaluate((button) => button === document.activeElement), 'removing keeps focus in the dialog');
  assert.equal(await nameOf(toggle), 'Rocket');
  assert.equal(await page.evaluate((id) => Object.keys(localStorage).filter((key) => key.includes(id)).length, tiger), 0);
  assert(await page.evaluate(() => localStorage.getItem('trainyobrain.arcade-stats.v1') !== null), 'Rocket keeps the times');
}

async function trackSound(page, delay = 0) {
  await page.addInitScript((delay) => {
    window.audioNotes = [];
    window.audioStarts = [];
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      window.audioNotes.push([this.frequency.value, this.context.state]);
      window.audioStarts.push(args[0]);
      window.lastSoundContext = this.context;
      if (delay) args[0] += delay;
      return start.apply(this, args);
    };
    if (delay) {
      window.audioOutputs = [];
      const stop = OscillatorNode.prototype.stop;
      OscillatorNode.prototype.stop = function (when) { return stop.call(this, when + delay); };
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (...args) {
        if (args[0] === this.context.destination) window.audioOutputs.push({ node: this, disconnected: false });
        return connect.apply(this, args);
      };
      const disconnect = AudioNode.prototype.disconnect;
      AudioNode.prototype.disconnect = function (...args) {
        const output = window.audioOutputs.find(({ node }) => node === this);
        if (output) output.disconnected = true;
        return disconnect.apply(this, args);
      };
    }
  }, delay);
}

const notesPlayed = (page) => page.evaluate(() => window.audioNotes.length);

async function expectNotes(page, offset, notes) {
  await page.waitForFunction((count) => window.audioNotes.length >= count, offset + notes.length);
  const actual = await page.evaluate((offset) => window.audioNotes.slice(offset), offset);
  assert.deepEqual(actual, notes.map((note) => [note, 'running']));
  return offset + notes.length;
}

async function checkGridSound(browser, base, screenshots) {
  const home = new URL('/trainyobrain/', base).href;
  for (const [width, height, scale] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 740, 1]]) {
    const touch = width < 500;
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch });
    // Keep scheduled notes alive so an early disconnect cannot be mistaken for natural cleanup.
    await trackSound(page, width === 1440 ? 30 : 0);
    if (width === 320) {
      await page.addInitScript(() => {
        const key = 'trainyobrain.make-10.v1';
        if (localStorage.getItem(key) === null) {
          localStorage.setItem(key, JSON.stringify({
            preferences: { level: 'easy', mode: 'leftovers', timed: false, sound: false },
            records: { boards: 7, groups: 9, best: {} },
          }));
        }
      });
    }
    await page.goto(home);
    await page.addStyleTag({ content: 'html::-webkit-scrollbar { width: 17px; } body { min-height: calc(100vh + 1px); }' });
    assert.equal(await page.evaluate(() => innerWidth - document.documentElement.clientWidth), 17);
    const chooseGrid = () => page.getByRole('radio', { name: 'GridSum', exact: true }).check({ force: true });
    const sound = page.getByRole('switch', { name: 'Sound', exact: true });
    const assertSound = async (enabled) => {
      await sound.waitFor();
      assert.equal(await sound.isChecked(), enabled);
      assert.equal((await sound.innerText()).trim(), '', 'the sound control has no visible label');
      assert(await sound.locator('svg').isVisible(), 'the sound icon is visible');
      const box = await sound.boundingBox();
      assert(box.width >= 44 && box.height >= 44, 'sound control meets the touch target');
      await assertFits(page);
    };
    await assertSound(true);
    await chooseGrid();
    await assertSound(true);
    if (!touch) {
      await page.getByRole('button', { name: 'Menu', exact: true }).focus();
      await page.keyboard.press('Shift+Tab');
      assert(await sound.evaluate((el) => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle === 'solid'));
    }
    assert.equal(await notesPlayed(page), 0, 'the lobby does not play sound');
    if (width === 390) await page.screenshot({ path: path.join(screenshots, 'sound-after-lobby-390.png'), fullPage: true });
    await setLobbyRounds(page, 1);
    await page.getByRole('button', { name: "Let's play" }).click();
    await assertSound(true);
    assert.equal(await notesPlayed(page), 0, 'starting play does not play sound');
    const tiles = page.locator('[data-tile]');
    const values = (await tiles.allTextContents()).map(Number);
    const group = findCombination(values, 10);
    assert(group);
    const activate = (tile) => touch ? tile.tap() : tile.click();
    const first = tiles.nth(group[0]);
    await activate(first);
    await expectNotes(page, 0, [523]);
    await activate(first);
    const offset = await expectNotes(page, 1, [392]);
    for (const [position, index] of group.entries()) {
      const tile = tiles.nth(index);
      await activate(tile);
      await page.waitForFunction((count) => window.audioNotes.length >= count, offset + position + 1);
    }
    const pitches = await page.evaluate(([offset, count]) =>
      window.audioNotes.slice(offset, offset + count).map(([pitch]) => pitch), [offset, group.length],
    );
    assert.equal(pitches[0], 523, 'a fresh GridSum selection starts at the first pitch');
    assert(pitches.every((pitch, i) => i === 0 || pitch > pitches[i - 1]), 'GridSum picks climb through the banking click');
    let noteCount = await expectNotes(page, offset + group.length, [523, 659]);
    const total = page.getByRole('combobox', { name: 'Total', exact: true });
    if (width === 1440) {
      const groupOutput = await page.evaluate(() => window.audioOutputs.length - 1);
      await activate(page.locator('[data-tile]:not([disabled])').first());
      noteCount = await expectNotes(page, noteCount, [523]);
      assert.equal(await page.evaluate((index) => window.audioOutputs[index].disconnected, groupOutput), false,
        'starting the next group does not cut off the previous confirmation');
      await total.focus();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      noteCount = await expectNotes(page, noteCount, [392, 330]);
      const firstCue = await page.locator('.answer-status .retry-icon').elementHandle();
      await page.keyboard.press('Space');
      await page.keyboard.press('Escape');
      assert(await firstCue.evaluate((icon) => icon.isConnected), 'cancelling keeps the previous retry cue');
      assert.equal(await notesPlayed(page), noteCount, 'opening and cancelling do not play a cue');
      await page.keyboard.press('Space');
      await page.keyboard.press('Enter');
      noteCount = await expectNotes(page, noteCount, [392, 330]);
      assert.equal(await firstCue.evaluate((icon) => icon.isConnected), false, 'same total confirmation restarts the cue');
    }
    const boardTop = () => page.locator('.board').evaluate((el) => el.getBoundingClientRect().top + scrollY);
    const beforeMute = await boardTop();
    if (touch) await sound.tap();
    else {
      await page.keyboard.press('Tab');
      await sound.focus();
      assert(await sound.evaluate((el) => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle === 'solid'));
      await page.keyboard.press('Space');
    }
    await assertSound(false);
    if (width === 1440) {
      assert(await page.evaluate(() => window.audioOutputs.every((output) => output.disconnected)),
        'mute disconnects both tile and feedback audio');
    }
    assert.equal(await boardTop(), beforeMute, 'muting does not move the board');
    if (width === 1440 || width === 390) {
      await page.screenshot({ path: path.join(screenshots, `sound-after-arcade-${width}.png`), fullPage: true });
    }
    await total.selectOption(String(values.reduce((sum, tile) => sum + tile, 0)));
    await page.getByRole('button', { name: 'Replay animation' }).click();
    await assertSound(false);
    assert.equal(await notesPlayed(page), noteCount, 'mute suppresses answer, victory and replay');
    await page.getByRole('button', { name: 'Pick another game' }).click();
    await assertSound(false);
    await page.getByRole('radio', { name: 'Quicksum', exact: true }).check({ force: true });
    await assertSound(false);
    await chooseGrid();
    await setLobbyMode(page, 'Practice');
    await page.getByRole('button', { name: "Let's play" }).click();
    await assertSound(false);
    await waitForGridSoundSave(page, false);
    await page.goto(`${home}?game=grid-sum`);
    await assertSound(false);
    await page.reload();
    await assertSound(false);
    assert.equal(await notesPlayed(page), 0, 'reloading does not play sound');
    await page.goto(home);
    await chooseGrid();
    await assertSound(false);
    await sound.click();
    await assertSound(true);
    await waitForGridSoundSave(page, true);
    await page.goto(`${home}?game=quicksum`);
    await assertSound(true);
    assert.equal(await notesPlayed(page), 0, 'direct links are quiet with sound on');
    const addends = (await page.locator('.quicksum-problem strong').textContent()).split(' + ').map(Number);
    const correct = page.getByRole('button', { name: String(addends.reduce((sum, n) => sum + n, 0)), exact: true });
    await (touch ? correct.tap() : correct.press('Enter'));
    await expectNotes(page, 0, [523, 659, 784]);
    await page.goto(home);
    await chooseGrid();
    await sound.click();
    await waitForGridSoundSave(page, false);
    await page.reload();
    await chooseGrid();
    await assertSound(false);
    await page.close();
  }
  await checkUnreadableGridSoundProfile(browser, base);
  await checkUnreadableFrameAndBondProfiles(browser, base);
  await checkTwoTabGridMute(browser, base);
}

// Practice launches, solved rounds and settings changes must not replace an unreadable save
// (for example one written by a newer build) with fallback records.
async function checkUnreadableFrameAndBondProfiles(browser, base) {
  const saves = [
    ['Ten Frame', 'trainyobrain.ten-frame.v1', '{"mode":"subitize","size":10,"best":{"10:count":1500}}'],
    ['Number Bonds', 'trainyobrain.number-bonds.v1', '{"settings":{"tiles":5,"maximum":10},"best":{"5:10":1800,"10:200":2500}}'],
  ];
  for (const [name, key, unreadable] of saves) {
    const page = await browser.newPage();
    try {
      await page.addInitScript(({ key, unreadable }) => localStorage.setItem(key, unreadable), { key, unreadable });
      await page.goto(new URL('/trainyobrain/', base).href);
      const stored = () => page.evaluate((key) => localStorage.getItem(key), key);
      const warning = page.getByText('Saved progress could not be loaded.', { exact: true });
      await page.getByRole('radio', { name, exact: true }).check({ force: true });
      await setLobbyMode(page, 'Practice');
      await page.getByRole('button', { name: "Let's play" }).click();
      await warning.waitFor();
      assert.equal(await stored(), unreadable, `${name} Practice launch skips the write`);

      if (name === 'Ten Frame') {
        const count = await page.locator('.dot-frame .frame-dot:not(.missing)').count();
        await page.getByRole('group', { name: 'Number choices' }).getByRole('button', { name: String(count), exact: true }).click();
        await page.locator('.frame-feedback', { hasText: 'Nice!' }).waitFor();
      } else {
        const board = page.getByRole('group', { name: 'Number bond tiles' });
        const values = (await board.getByRole('button').allTextContents()).map(Number);
        for (const index of findBonds(values)[0]) await board.locator(`[data-tile="${index}"]`).click();
        await page.locator('.frame-feedback', { hasText: 'You found it!' }).waitFor();
      }
      await warning.waitFor();
      assert.equal(await stored(), unreadable, `${name} correct answer skips the write`);

      await page.getByText('Game settings', { exact: true }).click();
      if (name === 'Ten Frame') await page.getByLabel('Frame size').selectOption('5');
      else {
        await page.getByLabel('Layout').selectOption('rows');
        await page.getByRole('button', { name: 'Apply settings', exact: true }).click();
      }
      await warning.waitFor();
      assert.equal(await stored(), unreadable, `${name} settings change skips the write`);
    } finally {
      await page.close();
    }
  }
}

async function checkUnreadableGridSoundProfile(browser, base) {
  const page = await browser.newPage();
  try {
    const key = 'trainyobrain.make-10.v1';
    const unreadable = '{"preferences":null,"records":{"boards":7}}';
    await page.addInitScript(({ key, unreadable }) => localStorage.setItem(key, unreadable), { key, unreadable });
    await page.goto(new URL('/trainyobrain/', base).href);
    await page.getByRole('radio', { name: 'GridSum', exact: true }).check({ force: true });
    const sound = page.getByRole('switch', { name: 'Sound', exact: true });
    await sound.click();
    assert.equal(await sound.isChecked(), false, 'the sound setting still applies in memory');
    await page.getByText('Saved progress could not be loaded. The sound setting was not saved.', { exact: true }).waitFor();
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), unreadable);
    await page.reload();
    await page.getByRole('radio', { name: 'GridSum', exact: true }).check({ force: true });
    await setLobbyMode(page, 'Arcade');
    await page.getByRole('button', { name: "Let's play" }).click();
    await page.locator('.board').waitFor();
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), unreadable);
    await sound.click();
    assert.equal(await sound.isChecked(), false, 'the Arcade sound setting still applies in memory');
    await page.getByText('Saved progress could not be loaded. The sound setting was not saved.', { exact: true }).waitFor();
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), unreadable);

    // Regular launches and in-play board changes must not replace the unreadable save with fallback records.
    await page.reload();
    await page.getByRole('radio', { name: 'GridSum', exact: true }).check({ force: true });
    await setLobbyMode(page, 'Practice');
    await page.getByRole('button', { name: "Let's play" }).click();
    await page.locator('.board').waitFor();
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), unreadable, 'Regular launch skips the write');
    await page.locator('details').filter({ has: page.locator('summary', { hasText: 'Game settings' }) }).locator('summary').click();
    await page.getByRole('combobox', { name: 'Difficulty', exact: true }).selectOption('hard');
    await page.locator('.board [data-tile]').nth(35).waitFor();
    await page.getByText('Saved progress could not be loaded.', { exact: true }).waitFor();
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), unreadable, 'in-play board save skips the write');
  } finally {
    await page.close();
  }
}

const lobbyViewports = [
  [1440, 900, 1, false],
  [1227, 870, 1.5, false],
  [390, 844, 1, true],
  [320, 740, 1, true],
];

async function checkLobbyFeedback(browser, base, screenshots) {
  const destination = 'https://github.com/caltseng/trainyobrain/issues/new';
  const nickname = 'W'.repeat(20);
  for (const [width, height, deviceScaleFactor, hasTouch] of lobbyViewports) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor, hasTouch });
    try {
      await page.addInitScript((name) => {
        const id = 'a'.repeat(32);
        localStorage.setItem('trainyobrain.players.v1', JSON.stringify({
          current: id, players: [{ id, name, look: 0, existing: false }],
        }));
      }, nickname);
      await page.goto(new URL('/trainyobrain/', base).href);
      await page.addStyleTag({ content: 'html::-webkit-scrollbar { width: 17px; } body { min-height: calc(100vh + 1px); }' });
      const player = page.getByRole('button', { name: `Player: ${nickname}`, exact: true });
      const filter = page.getByRole('button', { name: 'Filter games', exact: true });
      const sound = page.getByRole('switch', { name: 'Sound', exact: true });
      const menu = page.getByRole('button', { name: 'Menu', exact: true });
      await player.waitFor();
      const boxes = await Promise.all([player, filter, sound, menu].map((control) => control.boundingBox()));
      const viewportWidth = await page.evaluate(() => document.documentElement.clientWidth);
      const centerY = ({ y, height }) => y + height / 2;
      assert(boxes.every((box) => box && box.width >= 44 && box.height >= 44 && box.x >= 0
        && box.x + box.width <= viewportWidth && Math.abs(centerY(box) - centerY(boxes[0])) <= 1),
      `lobby controls fit on one row with 44px targets at ${width}px`);
      assert(boxes.every((box, index) => index === 0 || boxes[index - 1].x + boxes[index - 1].width <= box.x),
        'the player picker, filter, sound and menu appear in order without overlap');
      if (width === 320) {
        assert(await player.locator('.player-toggle-name').evaluate((name) =>
          name.scrollWidth > name.clientWidth && getComputedStyle(name).textOverflow === 'ellipsis'),
        'the narrow picker truncates the nickname without shortening its accessible name');
      }
      await assertFits(page);
      await page.locator('.training-intro').screenshot({ path: path.join(screenshots, `lobby-header-${width}.png`) });
      await player.focus();
      for (const control of [filter, sound, menu]) {
        await page.keyboard.press('Tab');
        assert(await control.evaluate((button) => button.matches(':focus-visible')), 'Tab visibly focuses the next header control');
      }
      const feedback = page.getByRole('link', { name: 'Feedback and requests', exact: true });
      assert.equal(await feedback.count(), 0, 'feedback waits in the closed menu');
      if (hasTouch) await menu.tap();
      else await menu.press('Enter');
      const topLevel = page.locator('#lobby-menu-list > li > :is(a, button)');
      assert.deepEqual(await topLevel.allTextContents(), ['Stats', 'Feedback and requests', 'Parent settings']);
      assert.equal(await topLevel.last().getAttribute('aria-haspopup'), 'dialog');
      assert.equal(await feedback.getAttribute('href'), destination);
      const box = await feedback.boundingBox();
      assert(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= width
        && box.y >= 0 && box.y + box.height <= height, 'feedback fits as a full-height touch target');
      await assertFits(page);
      await menu.focus();
      await page.keyboard.press('Tab');
      assert(await topLevel.first().evaluate((link) => link === document.activeElement), 'Tab reaches Stats');
      await page.keyboard.press('Tab');
      assert(await page.locator('.lobby-about summary').evaluate((summary) => summary === document.activeElement), 'Tab reaches About & contact');
      await page.keyboard.press('Tab');
      assert(await feedback.evaluate((link) => link === document.activeElement && link.matches(':focus-visible')), 'Tab visibly focuses feedback');
      await page.screenshot({ path: path.join(screenshots, `lobby-feedback-${width}.png`) });

      await feedback.evaluate((link) => link.addEventListener('click', (event) => {
        link.dataset.activatedHref = link.href;
        event.preventDefault();
      }, { once: true }));
      await page.keyboard.press('Enter');
      assert.equal(await feedback.getAttribute('data-activated-href'), destination, 'Enter activates the issue link');

      const panel = page.locator('#lobby-menu-list');
      const about = page.locator('.lobby-about summary');
      const email = page.locator('.lobby-about').getByRole('link', { name: 'calebt.dev@gmail.com', exact: true });
      assert.equal(await email.count(), 0, 'contact email waits in the collapsed About section');
      const closedBox = await panel.boundingBox();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Enter');
      const expandedBox = await panel.boundingBox();
      assert.equal(expandedBox.width, closedBox.width, 'expanding About does not resize the panel horizontally');
      assert.equal(expandedBox.x, closedBox.x, 'expanding About does not move the panel horizontally');
      await page.keyboard.press('Tab');
      assert.equal(await email.getAttribute('href'), 'mailto:calebt.dev@gmail.com');
      assert(await email.evaluate((link) => link === document.activeElement && link.matches(':focus-visible')),
        'Tab visibly focuses the contact email first');
      const emailBox = await email.boundingBox();
      assert(emailBox && emailBox.height >= 44 && emailBox.x >= 0 && emailBox.x + emailBox.width <= width
        && emailBox.y >= 0 && emailBox.y + emailBox.height <= height, 'the contact email fits as a full-height touch target');
      await assertFits(page, 'expanded About & contact');
      await page.keyboard.press('Tab');
      assert(await page.getByRole('link', { name: "Creator's GitHub profile" })
        .evaluate((link) => link === document.activeElement), 'Tab continues to the creator profile');
      await page.screenshot({ path: path.join(screenshots, `lobby-about-${width}.png`) });

      if (width === 1440) {
        await panel.locator('p').first().click();
        assert.equal(await menu.getAttribute('aria-expanded'), 'true', 'clicking About text keeps the menu open');
        await page.keyboard.press('Escape');
        assert.equal(await menu.getAttribute('aria-expanded'), 'false', 'Escape also closes after clicking About text');
        assert(await menu.evaluate((button) => button === document.activeElement), 'Escape restores focus after clicking About text');
        await menu.press('Enter');
      }

      if (width === 320) {
        await page.setViewportSize({ width, height: 360 });
        await page.waitForFunction(() => document.querySelector('#lobby-menu-list').getBoundingClientRect().bottom
          <= document.querySelector('.lobby-play-actions').getBoundingClientRect().top);
        const shortBox = await panel.boundingBox();
        assert(shortBox.x >= 0 && shortBox.x + shortBox.width <= width
          && shortBox.y >= 0 && shortBox.y + shortBox.height <= 360, 'expanded panel stays in the short phone viewport');
        assert(await panel.evaluate((list) => list.scrollHeight > list.clientHeight), 'long content scrolls inside the panel');
        await page.screenshot({ path: path.join(screenshots, 'lobby-about-short-phone.png') });
      } else {
        await about.press('Enter');
      }
      await page.mouse.click(1, 100);
      assert.equal(await menu.getAttribute('aria-expanded'), 'false', 'outside pointer dismissal closes the panel');
    } finally {
      await page.close();
    }
  }
}

// An explicit mute from another open tab survives this tab's Regular launch and in-play board save.
async function checkTwoTabGridMute(browser, base) {
  const context = await browser.newContext();
  try {
    const key = 'trainyobrain.make-10.v1';
    const home = new URL('/trainyobrain/', base).href;
    const records = { boards: 7, groups: 9, best: {} };
    const stale = await context.newPage();
    await stale.goto(home);
    await stale.evaluate(({ key, records }) => localStorage.setItem(key, JSON.stringify({
      preferences: { level: 'easy', mode: 'leftovers', timed: false, sound: true, soundChosen: true },
      records,
    })), { key, records });
    await stale.reload();
    await stale.getByRole('radio', { name: 'GridSum', exact: true }).check({ force: true });

    const muting = await context.newPage();
    await muting.goto(home);
    await muting.getByRole('radio', { name: 'GridSum', exact: true }).check({ force: true });
    const sound = muting.getByRole('switch', { name: 'Sound', exact: true });
    await sound.click();
    assert.equal(await sound.isChecked(), false);
    await muting.waitForFunction((key) => JSON.parse(localStorage.getItem(key)).preferences.sound === false, key);
    await muting.close();

    const saved = () => stale.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
    const muted = { sound: false, soundChosen: true };
    await setLobbyMode(stale, 'Practice');
    await stale.getByRole('button', { name: "Let's play" }).click();
    await stale.locator('.board').waitFor();
    assert.deepEqual(await saved(), {
      preferences: { level: 'easy', mode: 'leftovers', timed: false, ...muted },
      records,
    }, 'Regular launch keeps the other tab\'s mute');
    await stale.locator('details').filter({ has: stale.locator('summary', { hasText: 'Game settings' }) }).locator('summary').click();
    await stale.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'trainyobrain.game-settings.v1') {
          Storage.prototype.setItem = setItem;
          throw new DOMException('Storage full', 'QuotaExceededError');
        }
        return setItem.call(this, key, value);
      };
    });
    await stale.getByRole('combobox', { name: 'Difficulty', exact: true }).selectOption('medium');
    await stale.locator('.board [data-tile]').nth(24).waitFor();
    await stale.getByText('This browser cannot save your progress.', { exact: true }).waitFor();
    await stale.getByLabel('Board mode').selectOption('perfect');
    const grid = await stale.evaluate(() => JSON.parse(localStorage.getItem('trainyobrain.game-settings.v1')).games.grid);
    assert.deepEqual(grid, { level: 'medium', mode: 'perfect', timed: false }, 'the next edit also retries the failed in-game edit');
    assert.deepEqual(await saved(), {
      preferences: { level: 'easy', mode: 'leftovers', timed: false, ...muted },
      records,
    }, 'in-play settings leave the record and sound key untouched');
    await stale.goto(`${home}?game=grid-sum`);
    await stale.locator('.board [data-tile]').nth(24).waitFor();
    assert.equal(await stale.getByRole('switch', { name: 'Sound', exact: true }).isChecked(), false);
  } finally {
    await context.close();
  }
}

async function checkOverlappingGridSaves(browser, home) {
  const player = { id: 'c'.repeat(32), name: 'Concurrent Tester', look: 0, existing: false };
  const key = `trainyobrain.player.${player.id}.make-10.v1`;
  const lock = 'trainyobrain.arcade-stats.v1';
  const category = 'easy:leftovers:board';
  const unrelated = { 'medium:leftovers:board': 2300, 'hard:perfect:total': 1200 };
  const initial = {
    preferences: { level: 'easy', mode: 'leftovers', timed: false, sound: true, soundChosen: true },
    records: { boards: 7, groups: 9, best: unrelated },
  };
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  try {
    const holder = await context.newPage();
    await holder.goto(home);
    await holder.evaluate(({ player, key, initial }) => {
      localStorage.setItem('trainyobrain.players.v1', JSON.stringify({ current: player.id, players: [player] }));
      localStorage.setItem(key, JSON.stringify(initial));
    }, { player, key, initial });

    async function openGrid() {
      const page = await context.newPage();
      await page.goto(`${home}?game=grid-sum`);
      await page.clock.install({ time: new Date('2026-12-22T12:00:00Z') });
      await page.clock.pauseAt(new Date('2026-12-22T12:00:01Z'));
      await page.evaluate((key) => {
        const setItem = Storage.prototype.setItem;
        window.gridWrites = [];
        Storage.prototype.setItem = function (name, value) {
          setItem.call(this, name, value);
          if (name === key) window.gridWrites.push(JSON.parse(value));
        };
      }, key);
      return page;
    }
    const slow = await openGrid();
    const fast = await openGrid();
    const settings = await openGrid();
    const holdWrites = () => holder.evaluate((lock) => new Promise((acquired) => {
      void navigator.locks.request(lock, () => new Promise((release) => {
        window.releaseGridWrites = release;
        acquired();
      }));
    }), lock);
    await holdWrites();

    async function solve(page, duration) {
      await page.bringToFront();
      const board = page.getByRole('group', { name: 'Number board' });
      await board.locator('[data-tile]').first().waitFor();
      const values = (await board.locator('[data-tile]').allTextContents()).map(Number);
      const remaining = [...values];
      let groups = 0;
      for (let group; (group = findGroup(remaining, 10)); groups++) {
        for (const index of group) {
          await board.locator(`[data-tile="${index}"]`).click();
          remaining[index] = null;
        }
      }
      assert.ok(groups > 0);
      await page.clock.runFor(duration);
      await numberPicker(page, totalLabel).selectOption(String(values.reduce((a, b) => a + b, 0)));
      await page.getByText(/Final answer:/).waitFor();
      return groups;
    }
    const waitForWriters = (count) => holder.waitForFunction(async ({ lock, count }) => (
      (await navigator.locks.query()).pending.filter(({ name }) => name === lock).length === count
    ), { lock, count }, { polling: 50, timeout: 5000 });
    const slowGroups = await solve(slow, 1000);
    await waitForWriters(1);
    await settings.bringToFront();
    await settings.getByRole('switch', { name: 'Sound', exact: true }).click();
    await waitForWriters(2);
    const fastGroups = await solve(fast, 700);
    await waitForWriters(3);
    assert.deepEqual(await holder.evaluate((key) => JSON.parse(localStorage.getItem(key)), key), initial);

    await fast.clock.runFor(900);
    await holder.evaluate(() => window.releaseGridWrites());
    await holder.evaluate((lock) => navigator.locks.request(lock, () => {}), lock);
    await fast.getByRole('status').filter({ hasText: `Personal best for ${player.name}!` }).waitFor();
    const observer = await context.newPage();
    await observer.goto(home);
    const read = () => observer.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
    const saved = await read();
    const [slowWrites, soundWrites, fastWrites] = await Promise.all(
      [slow, settings, fast].map((page) => page.evaluate(() => window.gridWrites)),
    );
    assert.deepEqual([slowWrites, soundWrites, fastWrites].map((writes) => writes.map((save) => save.records.boards)),
      [[8], [8], [9]], JSON.stringify([slowWrites, soundWrites, fastWrites]));
    assert.deepEqual(saved.preferences, { ...initial.preferences, sound: false });
    assert.equal(saved.records.boards, 9, JSON.stringify(saved));
    assert.equal(saved.records.groups, 9 + slowGroups + fastGroups);
    const best = { ...unrelated, [category]: 700, 'easy:leftovers:total': 1 };
    assert.deepEqual(saved.records.best, best);

    await holdWrites();
    await slow.bringToFront();
    await slow.clock.runFor(900);
    const timedOutGroups = await solve(slow, 600);
    await waitForWriters(1);
    await slow.clock.runFor(2000);
    const warning = slow.getByText('This browser cannot save your progress.', { exact: true });
    await warning.waitFor();
    assert.deepEqual(await read(), saved, 'timing out must not write without the lock');

    await holder.evaluate(() => window.releaseGridWrites());
    const recoveredGroups = await solve(slow, 1100);
    await warning.waitFor({ state: 'hidden' });
    assert.deepEqual(await read(), {
      preferences: saved.preferences,
      records: {
        boards: 11,
        groups: saved.records.groups + timedOutGroups + recoveredGroups,
        best: { ...best, [category]: 600 },
      },
    });

    const leaving = await openGrid();
    await holdWrites();
    await leaving.getByRole('switch', { name: 'Sound', exact: true }).click();
    await waitForWriters(1);
    const barrier = await context.newPage();
    await barrier.goto(home);
    await barrier.evaluate((lock) => {
      void navigator.locks.request(lock, () => new Promise((release) => {
        window.releaseQuitBarrier = release;
      }));
    }, lock);
    await waitForWriters(2);
    const quit = leaving.getByRole('button', { name: 'Quit', exact: true });
    await quit.click();
    await leaving.getByRole('button', { name: 'Quit game', exact: true }).click();
    const quitting = leaving.getByRole('button', { name: 'Quit', exact: true, disabled: true });
    await quitting.waitFor();
    const leavingGroups = await solve(leaving, 800);
    await waitForWriters(3);
    await holder.evaluate(() => window.releaseGridWrites());
    await barrier.waitForFunction(() => typeof window.releaseQuitBarrier === 'function');
    await leaving.waitForFunction(() => window.gridWrites.length === 1, null, { polling: 50 });
    await leaving.clock.runFor(2000);
    await leaving.getByText('This browser cannot save your progress.', { exact: true }).waitFor();
    await quitting.waitFor({ state: 'hidden' });
    assert.equal(leaving.url(), `${home}?game=grid-sum`, 'a late failed save must keep Practice open');
    await barrier.evaluate(() => window.releaseQuitBarrier());
    const retriedGroups = await solve(leaving, 1100);
    await leaving.getByText('This browser cannot save your progress.', { exact: true }).waitFor({ state: 'hidden' });
    await quit.click();
    await leaving.getByRole('button', { name: 'Quit game', exact: true }).click();
    await leaving.waitForURL(home);
    assert.deepEqual(await leaving.evaluate((key) => JSON.parse(localStorage.getItem(key)), key), {
      preferences: { ...saved.preferences, sound: true },
      records: {
        boards: 13,
        groups: saved.records.groups + timedOutGroups + recoveredGroups + leavingGroups + retriedGroups,
        best: { ...best, [category]: 600 },
      },
    });
  } finally {
    await context.close();
  }
}

async function solveBestTimeRound(page, frame, tick) {
  if (frame) {
    const count = await page.locator('.dot-frame .frame-dot:not(.missing)').count();
    await tick();
    await page.getByRole('group', { name: 'Number choices' }).getByRole('button', { name: String(count), exact: true }).click();
  } else {
    const board = page.getByRole('group', { name: 'Number bond tiles' });
    const values = (await board.getByRole('button').allTextContents()).map(Number);
    await tick();
    for (const index of findBonds(values)[0]) await board.locator(`[data-tile="${index}"]`).click();
  }
}

async function checkOverlappingBestTimeSaves(browser, home) {
  const player = { id: 'd'.repeat(32), name: 'Concurrent Tester', look: 0, existing: false };
  const rosterKey = 'trainyobrain.players.v1';
  const lock = 'trainyobrain.arcade-stats.v1';
  for (const [name, suffix, category, different, unrelated, legacy] of [
    ['Ten Frame', 'ten-frame', '10:count', '5:count', '5:missing', { mode: 'count', size: 10 }],
    ['Number Bonds', 'number-bonds', '5:10', '5:20', '4:5', { settings: { tiles: 5, maximum: 10, layout: 'rows' } }],
  ]) {
    const frame = name === 'Ten Frame';
    const key = `trainyobrain.player.${player.id}.${suffix}.v1`;
    const initial = { ...legacy, best: { [unrelated]: 2300 } };
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    try {
      const holder = await context.newPage();
      await holder.goto(home);
      await holder.evaluate(({ rosterKey, player, key, initial }) => {
        localStorage.setItem(rosterKey, JSON.stringify({ current: player.id, players: [player] }));
        localStorage.setItem(key, JSON.stringify(initial));
      }, { rosterKey, player, key, initial });
      await holder.clock.install({ time: new Date('2026-12-22T12:00:00Z') });
      async function openGame() {
        const page = await context.newPage();
        await page.goto(home);
        // Playwright's timer clock is context-wide; keep each tab's elapsed game time independent.
        await page.evaluate(() => {
          window.bestTimeNow = 0;
          Object.defineProperty(performance, 'now', { value: () => window.bestTimeNow });
        });
        await page.getByRole('radio', { name, exact: true }).check({ force: true });
        await setLobbyMode(page, 'Practice');
        await page.getByRole('button', { name: "Let's play" }).click();
        await page.locator(frame ? '.dot-frame' : '.bond-board').waitFor();
        return page;
      }
      const fast = await openGame();
      const slow = await openGame();
      const hold = () => holder.evaluate((lock) => new Promise((acquired) => {
        void navigator.locks.request(lock, () => new Promise((release) => {
          window.releaseBestTimeWrites = release;
          acquired();
        }));
      }), lock);
      const release = () => holder.evaluate(() => window.releaseBestTimeWrites());
      const drain = () => holder.evaluate((lock) => navigator.locks.request(lock, () => {}), lock);
      const waitForWriters = (count) => holder.waitForFunction(async ({ lock, count }) => (
        (await navigator.locks.query()).pending.filter(({ name }) => name === lock).length === count
      ), { lock, count }, { polling: 50, timeout: 5000 });
      const read = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
      async function queue(page, duration, count) {
        await page.bringToFront();
        await solveBestTimeRound(page, frame, () => page.evaluate((ms) => { window.bestTimeNow += ms; }, duration));
        await waitForWriters(count);
      }

      await hold();
      await queue(fast, 700, 1);
      await queue(slow, 1000, 2);
      assert.deepEqual(await read(holder), initial, `${name}: neither tab writes while the lock is held`);
      await release();
      await drain();
      assert.deepEqual(await read(holder), { ...legacy, best: { [unrelated]: 2300, [category]: 700 } });

      await fast.waitForFunction(() => !document.querySelector('.correct-celebration'));
      await slow.getByText('Game settings', { exact: true }).click();
      if (frame) {
        await slow.getByLabel('Frame size').selectOption('5');
        await slow.getByRole('button', { name: 'Start', exact: true }).click();
      } else {
        await setBondMaximum(slow, 20);
        await slow.getByRole('button', { name: 'Apply settings', exact: true }).click();
      }
      await hold();
      await queue(fast, 650, 1);
      await queue(slow, 800, 2);
      await release();
      await drain();
      const observer = await context.newPage();
      await observer.goto(home);
      assert.deepEqual(await read(observer), { ...legacy, best: { [unrelated]: 2300, [category]: 650, [different]: 800 } });

      await fast.waitForFunction(() => !document.querySelector('.correct-celebration, .personal-best'));
      await hold();
      await queue(fast, 500, 1);
      await holder.evaluate(({ rosterKey, key }) => {
        localStorage.setItem(rosterKey, JSON.stringify({ current: null, players: [] }));
        localStorage.removeItem(key);
      }, { rosterKey, key });
      // App removals publish a storage revision under the lock; this direct removal waits for delivery instead.
      await fast.waitForFunction((key) => localStorage.getItem(key) === null, key);
      await release();
      await fast.getByText('This browser cannot save your progress.', { exact: true }).waitFor();
      await observer.reload();
      assert.equal(await read(observer), null, `${name}: queued save cannot resurrect a removed player's record`);
      assert.equal(await observer.evaluate((suffix) => localStorage.getItem(`trainyobrain.${suffix}.v1`), suffix), null);
    } finally {
      await context.close();
    }
  }
}

async function checkPracticeSaveRetries(browser, home, screenshots) {
  const id = 'a'.repeat(32);
  const otherId = 'b'.repeat(32);
  const rosterKey = 'trainyobrain.players.v1';
  const player = { id, name: 'Practice Tester', look: 0, existing: false };
  const other = { id: otherId, name: 'Other Tester', look: 1, existing: false };
  for (const [name, suffix, category, unrelated, newer] of [
    ['Ten Frame', 'ten-frame', '10:count', '5:missing', { mode: 'missing', size: 5 }],
    ['Number Bonds', 'number-bonds', '5:10', '4:5', { settings: { tiles: 5, maximum: 10, layout: 'rows' } }],
    ['GridSum', 'make-10', 'easy:leftovers:board', 'medium:leftovers:board', {
      preferences: { level: 'medium', mode: 'leftovers', timed: true, sound: false, soundChosen: true },
    }],
  ]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    try {
      const key = `trainyobrain.player.${id}.${suffix}.v1`;
      const grid = name === 'GridSum';
      const disk = (best, boards = 0, groups = 0) => grid
        ? { ...newer, records: { boards, groups, best } }
        : { ...newer, best };
      const fresh = await context.newPage();
      await fresh.goto(home);
      await fresh.evaluate(([rosterKey, player, other]) => {
        localStorage.setItem(rosterKey, JSON.stringify({ current: player.id, players: [player, other] }));
      }, [rosterKey, player, other]);
      // These writes bypass the app's storage fence, so wait until the playing tab can see them.
      const visible = (storageKey, raw) => stale.waitForFunction(
        ([storageKey, raw]) => localStorage.getItem(storageKey) === raw, [storageKey, raw]);
      const write = async (raw) => {
        await fresh.evaluate(([key, raw]) => localStorage.setItem(key, raw), [key, raw]);
        await visible(key, raw);
      };
      const read = () => fresh.evaluate((key) => localStorage.getItem(key), key);
      const stale = await context.newPage();
      await stale.goto(home);
      await stale.clock.install({ time: new Date('2026-12-22T12:00:00Z') });
      await stale.clock.pauseAt(new Date('2026-12-22T12:00:01Z'));
      await stale.getByRole('radio', { name, exact: true }).check({ force: true });
      await setLobbyMode(stale, 'Practice');
      await stale.getByRole('button', { name: "Let's play" }).click();
      const original = await read();
      await stale.evaluate((key) => {
        window.failPracticeSaves = true;
        window.failedPracticeSaves = 0;
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (name, value) {
          if (name === key && window.failPracticeSaves) {
            window.failedPracticeSaves++;
            throw new DOMException('Storage full', 'QuotaExceededError');
          }
          return setItem.call(this, name, value);
        };
      }, key);
      const fail = (on) => stale.evaluate((on) => { window.failPracticeSaves = on; }, on);
      const warning = stale.getByText('This browser cannot save your progress.', { exact: true });
      let localGroups = 0;
      async function solve(duration) {
        if (grid) {
          const board = stale.getByRole('group', { name: 'Number board' });
          const values = (await board.locator('[data-tile]').allTextContents()).map(Number);
          const remaining = [...values];
          for (let group; (group = findGroup(remaining, 10)); localGroups++) {
            for (const index of group) {
              await board.locator(`[data-tile="${index}"]`).click();
              remaining[index] = null;
            }
          }
          await stale.clock.runFor(duration);
          await numberPicker(stale, totalLabel).selectOption(String(values.reduce((a, b) => a + b, 0)));
        } else {
          await solveBestTimeRound(stale, name === 'Ten Frame', () => stale.clock.runFor(duration));
        }
      }
      const advance = () => stale.clock.runFor(900);
      const best = (saved) => grid ? saved.records.best : saved.best;

      await solve(1000);
      await warning.waitFor();
      assert.equal(await read(), original);
      const newerBest = { [category]: 700, [unrelated]: 2300 };
      const concurrent = JSON.stringify(disk(newerBest, 7, 9));
      await write(concurrent);
      await advance();
      await solve(1200);
      // The first failure's warning is still showing, so wait for this save itself to fail.
      await stale.waitForFunction(() => window.failedPracticeSaves === 2);
      await warning.waitFor();
      assert.equal(await read(), concurrent);
      await advance();
      await fail(false);
      const originalRoster = await fresh.evaluate((key) => localStorage.getItem(key), rosterKey);
      const setRoster = async (raw) => {
        await fresh.evaluate(([key, value]) => localStorage.setItem(key, value), [rosterKey, raw]);
        await visible(rosterKey, raw);
      };
      await setRoster('{');
      await solve(675);
      // Each solve queues one save; taking its lock afterward waits for that save to finish.
      await stale.evaluate(() => navigator.locks.request('trainyobrain.arcade-stats.v1', () => {}));
      assert.equal(await read(), concurrent, `${name}: do not write Practice records with unreadable ownership`);
      await warning.waitFor();
      await setRoster(originalRoster);
      await advance();
      await solve(1100);
      await warning.waitFor({ state: 'hidden' });
      if (name === 'Ten Frame') await stale.screenshot({ path: path.join(screenshots, 'practice-retry.png') });
      const recovered = JSON.parse(await read());
      assert.equal(best(recovered)[category], 675, `${name}: save the faster time retained while ownership was unreadable`);
      assert.equal(best(recovered)[unrelated], 2300, `${name}: keep the unrelated category`);
      for (const field of Object.keys(newer)) assert.deepEqual(recovered[field], newer[field], `${name}: keep ${field}`);
      if (grid) {
        assert.equal(recovered.records.boards, 11);
        assert.equal(recovered.records.groups, 9 + localGroups);
      }

      const unreadable = grid ? '' : '{';
      await write(unreadable);
      await advance();
      await solve(650);
      await stale.getByText('Saved progress could not be loaded.', { exact: true }).waitFor();
      assert.equal(await read(), unreadable, `${name}: do not overwrite unreadable saves`);
      await write(JSON.stringify(recovered));
      await advance();
      await solve(1300);
      await stale.getByText('Saved progress could not be loaded.', { exact: true }).waitFor({ state: 'hidden' });
      const afterRepair = JSON.parse(await read());
      assert.equal(best(afterRepair)[category], 650, `${name}: save in-memory progress once the profile is readable`);
      assert.equal(best(afterRepair)[unrelated], 2300);
      if (grid) {
        assert.equal(afterRepair.records.boards, 13, 'prior pending boards are not replayed again');
        assert.equal(afterRepair.records.groups, 9 + localGroups, 'prior pending groups are not replayed again');
      }

      await advance();
      await fail(true);
      await solve(600);
      await warning.waitFor();
      await fresh.evaluate(([rosterKey, key, other]) => {
        localStorage.setItem(rosterKey, JSON.stringify({ current: other.id, players: [other] }));
        localStorage.removeItem(key);
      }, [rosterKey, key, other]);
      await advance();
      await fail(false);
      await solve(500);
      if (grid) {
        await stale.getByText(/Final answer:/).waitFor();
        await stale.evaluate(() => navigator.locks.request('trainyobrain.arcade-stats.v1', () => {}));
      }
      assert.equal(await read(), null, `${name}: retry does not resurrect the removed player`);
      const otherKey = key.replace(id, otherId);
      assert.equal(await fresh.evaluate((key) => localStorage.getItem(key), otherKey), null);
    } finally {
      await context.close();
    }
  }
}

async function run() {
  const headerOnly = process.argv.includes('--header-only');
  const hostingOnly = process.argv.includes('--hosting-only');
  const playersOnly = process.argv.includes('--players-only');
  const siteUrl = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
  const dist = path.resolve(__dirname, '../dist');
  const site = siteUrl ? null : createServer(dist);
  let browser;
  try {
    if (site) await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
    const base = siteUrl || `http://127.0.0.1:${site.address().port}`;
    const channel = process.env.PLAYWRIGHT_CHANNEL || 'msedge';
    browser = await chromium.launch({
      ...(channel === 'chromium' ? {} : { channel }),
      ignoreDefaultArgs: ['--hide-scrollbars'],
      args: ['--disable-features=OverlayScrollbar,FluentOverlayScrollbar'],
    });
    if (hostingOnly) {
      if (site) await checkLocalHosting(browser, dist, base);
      else await checkHosting(browser, new URL(siteUrl.endsWith('/') ? siteUrl : `${siteUrl}/`).href);
      console.log('TrainYoBrain hosting checks passed.');
      return;
    }
    const screenshots = path.resolve(__dirname, '../.tmp/browser-check');
    fs.mkdirSync(screenshots, { recursive: true });
    const home = siteUrl || new URL('/trainyobrain/', base).href;
    if (process.argv.includes('--first-visit-only')) {
      await checkFirstVisit(browser, home, screenshots);
      console.log('First-visit checks passed.');
      return;
    }
    if (!siteUrl && process.argv.length === 2) await checkFirstVisit(browser, home, screenshots);
    // The rest of the suite exercises returning lobby visits rather than the welcome screen.
    const storageState = {
      cookies: [],
      origins: [{ origin: new URL(home).origin, localStorage: [{ name: checkFirstVisit.dismissalKey, value: 'done' }] }],
    };
    const actualBrowser = browser;
    browser = {
      close: () => actualBrowser.close(),
      newPage: (options) => actualBrowser.newPage({ storageState, ...options }),
      newContext: (options) => actualBrowser.newContext({ storageState, ...options }),
    };
    if (process.argv.includes('--practice-retry-only')) {
      await checkOverlappingBestTimeSaves(browser, home);
      await checkOverlappingGridSaves(browser, home);
      await checkPracticeSaveRetries(browser, home, screenshots);
      console.log('Practice save retry checks passed.');
      return;
    }
    if (process.argv.includes('--advance-focus-only')) {
      await require('./advance-focus.cjs')(browser, home, screenshots, process.argv.includes('--baseline'));
      console.log('Automatic advance focus checks passed.');
      return;
    }
    if (process.argv.includes('--gameplay-layout-only')) {
      await checkGameplayLayout(browser, home, process.env.TYB_GAMEPLAY_SCREENSHOTS);
      console.log('Gameplay layout checks passed.');
      return;
    }
    if (process.argv.includes('--settings-only')) {
      await require('./settings.cjs')(browser, home, screenshots);
      console.log('Settings checks passed.');
      return;
    }
    if (process.argv.includes('--lobby-filter-only')) {
      await checkLobbyFilter(browser, home);
      console.log('Lobby filter checks passed.');
      return;
    }
    if (process.argv.includes('--lobby-play-bar-only')) {
      await checkLobbyPlayBar(browser, home);
      console.log('Lobby Play bar checks passed.');
      return;
    }
    if (process.argv.includes('--retry-only')) {
      await checkRetryCue(browser, home);
      console.log('Wrong-answer cue checks passed.');
      return;
    }
    if (process.argv.includes('--guest-handoff-only')) {
      await checkGuestHandoff(browser, home, screenshots);
      console.log('Guest handoff checks passed.');
      return;
    }
    if (process.argv.includes('--array-multiply-only')) {
      await require('./array-multiply.cjs')(browser, base, screenshots);
      console.log('Array Multiply checks passed.');
      return;
    }
    if (process.argv.includes('--fraction-sprint-only')) {
      await require('./fraction-sprint.cjs')(browser, home, screenshots);
      console.log('Fraction Sprint checks passed.');
      return;
    }
    const flightHome = home;
    if (process.argv.includes('--most-played-only')) {
      await require('./most-played.cjs')(browser, flightHome, screenshots);
      console.log('Most played flight checks passed.');
      return;
    }
    if (process.argv.includes('--missing-number-only')) {
      await require('./missing-number.cjs')(browser, base, screenshots);
      console.log('Missing Number checks passed.');
      return;
    }
    if (process.argv.includes('--wordmix-only')) {
      await require('./wordmix.cjs')(browser, base, screenshots, trackSound, notesPlayed, expectNotes);
      console.log('WordMix checks passed.');
      return;
    }
    if (process.argv.includes('--first-letter-only')) {
      await require('./first-letter.cjs')(browser, base, screenshots);
      console.log('First Letter checks passed.');
      return;
    }
    if (process.argv.includes('--picture-pick-only')) {
      await require('./picture-pick.cjs')(browser, home, screenshots);
      console.log('Picture Pick checks passed.');
      return;
    }
    if (process.argv.includes('--lobby-feedback-only')) {
      await checkLobbyFeedback(browser, base, screenshots);
      console.log('Lobby feedback checks passed.');
      return;
    }
    if (process.argv.includes('--game-rules-only')) {
      await checkGameRules(browser, base, screenshots);
      console.log('Game rules checks passed.');
      return;
    }
    if (process.argv.includes('--grid-sound-only')) {
      await checkGridSound(browser, base, screenshots);
      console.log('GridSum sound checks passed.');
      return;
    }
    if (process.argv.includes('--stats-reset-only')) {
      await checkLocalStats(browser, dist, base, screenshots);
      console.log('Stats reset checks passed.');
      return;
    }
    if (process.argv.includes('--arcade-rounds-only')) {
      await checkArcadeRounds(browser, base, screenshots);
      console.log('Arcade round choices passed.');
      return;
    }
    if (process.argv.includes('--arcade-victory-only')) {
      await checkVictoryRotation(browser, base, screenshots);
      console.log('Arcade victory rotation passed.');
      return;
    }
    if (process.argv.includes('--grid-colors-only')) {
      await checkGridColors(browser, base, screenshots);
      console.log('GridSum group colors passed.');
      return;
    }
    if (process.argv.includes('--correct-celebration-only')) {
      await checkCorrectCelebration(browser, base, screenshots);
      console.log('Correct-answer celebrations passed.');
      return;
    }
    if (process.argv.includes('--quit-only')) {
      await checkQuit(browser, base, screenshots);
      console.log('Quit confirmation passed.');
      return;
    }
    if (process.argv.includes('--grid-controls-only')) {
      await checkGridControls(browser, base, screenshots);
      await checkGridSound(browser, base, screenshots);
      console.log('GridSum compact controls passed.');
      return;
    }
    if (!playersOnly) {
      await checkHeaderAndQuicksum(browser, base);
      if (headerOnly) return;
      await require('./advance-focus.cjs')(browser, home);
      await checkLobbyFilter(browser, home);
      await checkLobbyPlayBar(browser, home);
      await checkGameplayLayout(browser, home);
      await checkRetryCue(browser, home);
      await checkLobbyFeedback(browser, base, screenshots);
      await checkGameRules(browser, base, screenshots);
      await require('./settings.cjs')(browser, home, screenshots);
      await require('./most-played.cjs')(browser, flightHome, screenshots);
      await require('./wordmix.cjs')(browser, base, screenshots, trackSound, notesPlayed, expectNotes);
      await require('./first-letter.cjs')(browser, base, screenshots);
      await require('./picture-pick.cjs')(browser, home, screenshots);
      await checkLocalStats(browser, dist, base, screenshots);
      await require('./missing-number.cjs')(browser, base, screenshots);
      await require('./array-multiply.cjs')(browser, base, screenshots);
      await require('./fraction-sprint.cjs')(browser, home, screenshots);
      await checkCorrectCelebration(browser, base, screenshots);
      await checkArcadeRounds(browser, base, screenshots);
      await checkVictoryRotation(browser, base, screenshots);
      await checkGridColors(browser, base, screenshots);
      await checkGridControls(browser, base, screenshots);
      await checkGridSound(browser, base, screenshots);
      await checkOverlappingBestTimeSaves(browser, home);
      await checkOverlappingGridSaves(browser, home);
      await checkPracticeSaveRetries(browser, home, screenshots);
      await checkQuit(browser, base, screenshots);
    }

    await checkGuestHandoff(browser, home, screenshots);
    for (const [width, height, scale, touch] of lobbyViewports) {
      const options = {
        viewport: { width, height },
        deviceScaleFactor: scale,
        hasTouch: touch,
        reducedMotion: touch ? 'reduce' : 'no-preference',
      };
      const context = await browser.newContext({ ...options, isMobile: playersOnly && touch });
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
      if (playersOnly) {
        const page = await openHome(context);
        await pauseClock(page);
        await playPlayers(page, touch, screenshots, width);
        assert.deepEqual(errors, []);
        await context.close();
        continue;
      }
      const lobbyContext = await browser.newContext({ ...options, isMobile: touch });
      const lobbyPage = await openHome(lobbyContext);
      await playLobby(lobbyPage, touch, screenshots, width);
      const statsPage = await context.newPage();
      await statsPage.goto(`${base}/trainyobrain/`);
      const menu = statsPage.getByRole('button', { name: 'Menu', exact: true });
      const menuStats = statsPage.getByRole('link', { name: 'Stats', exact: true });
      const intro = await statsPage.locator('.training-intro').boundingBox();
      assert.equal(await menuStats.count(), 0, 'Stats waits in the closed menu');
      await menu.focus();
      await statsPage.keyboard.press('Enter');
      assert.equal(await menu.getAttribute('aria-expanded'), 'true');
      await statsPage.keyboard.press('Escape');
      assert.equal(await menu.getAttribute('aria-expanded'), 'false', 'Escape closes the menu');
      assert(await menu.evaluate((button) => button === document.activeElement), 'Escape returns focus to the menu button');
      await statsPage.keyboard.press('Enter');
      await statsPage.keyboard.press('Tab');
      assert(await menuStats.evaluate((link) => link === document.activeElement), 'Tab moves into the open menu');
      assert.deepEqual(await statsPage.locator('.training-intro').boundingBox(), intro, 'the open menu does not shift the lobby');
      await assertFits(statsPage);
      await statsPage.screenshot({ path: path.join(screenshots, `lobby-menu-${width}.png`) });
      const about = statsPage.locator('.lobby-about');
      await statsPage.keyboard.press('Tab');
      assert(await about.locator('summary').evaluate((summary) => summary === document.activeElement), 'Tab reaches About & contact');
      await statsPage.keyboard.press('Enter');
      assert.equal(await about.evaluate((details) => details.open), true, 'Enter expands About & contact');
      assert.equal(await menu.getAttribute('aria-expanded'), 'true', 'expanding About keeps the menu open');
      assert.equal(await statsPage.getByRole('link', { name: "Creator's GitHub profile" }).getAttribute('href'), 'https://github.com/caltseng');
      assert.equal(await statsPage.getByRole('link', { name: 'TrainYoBrain source on GitHub' }).getAttribute('href'), 'https://github.com/caltseng/trainyobrain');
      const aboutBox = await statsPage.locator('.lobby-menu-list').boundingBox();
      assert(aboutBox.x >= 0 && aboutBox.x + aboutBox.width <= width, 'About & contact stays inside the viewport');
      assert.deepEqual(await statsPage.locator('.training-intro').boundingBox(), intro, 'About & contact does not shift the lobby');
      await assertFits(statsPage);
      await statsPage.screenshot({ path: path.join(screenshots, `lobby-about-${width}.png`) });
      await statsPage.mouse.click(1, intro.y + intro.height + 200);
      assert.equal(await menu.getAttribute('aria-expanded'), 'false', 'clicking elsewhere closes the menu');
      await menu.click();
      await menuStats.click();
      await statsPage.getByRole('heading', { name: 'My progress', exact: true }).waitFor();
      await statsPage.getByRole('link', { name: 'Play Arcade', exact: true }).waitFor();
      await assertFits(statsPage);
      await statsPage.screenshot({ path: path.join(screenshots, `stats-empty-${width}.png`), fullPage: true });
      await statsPage.getByRole('link', { name: 'Back to lobby', exact: true }).click();
      await statsPage.getByRole('heading', { name: 'Better, Faster, Smarter', exact: true }).waitFor();
      await statsPage.close();
      if (touch) {
        if (width === 390) await lobbyPage.emulateMedia({ reducedMotion: 'no-preference' });
        await pauseClock(lobbyPage);
        await playArcade(lobbyPage, true, screenshots, width);
      }
      await lobbyContext.close();
      if (width !== 1440) {
        const playersContext = await browser.newContext({ ...options, isMobile: touch });
        const playersPage = await openHome(playersContext);
        await pauseClock(playersPage);
        await playPlayers(playersPage, touch, screenshots, width);
        await playersContext.close();
      }
      const page = await openHome(context);
      await pauseClock(page);
      await page.goto(new URL('?game=grid-sum', page.url()).href);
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
      await assertBoardFill(numberBoard, 4);
      const total = numberPicker(page, totalLabel);
      const totalPanel = page.getByRole('group', { name: 'Board total', exact: true });
      const totalStatus = page.locator('.grid-sum-prompt').getByRole('status');
      const normalTotalBackground = await total.evaluate((select) => getComputedStyle(select).backgroundColor);
      assert.equal(normalTotalBackground, 'rgb(205, 255, 100)', 'the answer picker starts lime');
      const normalTotalStyle = await total.evaluate((select) => [getComputedStyle(select).backgroundColor, getComputedStyle(select).boxShadow]);
      assert(await total.isVisible());
      assert.equal(await pickerValue(page, totalLabel), null, 'a new board starts blank');
      assert.equal(await page.getByRole('button', { name: 'Check', exact: true }).count(), 0);
      assert.equal(await total.locator('option[value="144"]').count(), 1, 'Easy includes its level-wide upper bound');
      assert.equal(await total.locator('option[value="145"]').count(), 0);
      assert.equal(await page.locator('[role=spinbutton], input[type=number], .sum-note-popover').count(), 0);
      const promptBox = await page.locator('.grid-sum-prompt').boundingBox();
      const totalBox = await totalPanel.boundingBox();
      const numberBoardBox = await numberBoard.boundingBox();
      assert(totalBox.y + totalBox.height <= numberBoardBox.y, 'the total panel belongs above the board');
      if (width > 360) {
        assert.equal(totalBox.y, promptBox.y, 'the total and grouping prompt align at the top');
        assert(totalBox.x >= promptBox.x + promptBox.width, 'the total sits beside the prompt');
      }
      await page.locator('.grid-sum-prompt').getByText('Add up every tile.', { exact: true }).waitFor();
      assert.equal(await total.evaluate((select) => select.selectedOptions[0].textContent), 'Pick the answer');
      assert((await totalPanel.locator('label').boundingBox()).width <= 1,
        'the picker has no separate answer heading');
      assert.equal(await page.locator('.play-area').getByText(/With leftovers|Exact groups/).count(), 0,
        'gameplay omits the difficulty and leftovers line');
      await assertFits(page);
      await page.screenshot({ path: path.join(screenshots, `grid-sum-${width}.png`) });
      if (width === 390)
        await page.screenshot({ path: path.join(screenshots, 'number-picker-total-390.png'), fullPage: true });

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
      await page.getByText('Made 20!', { exact: true }).waitFor();
      assert.equal(await page.locator('.tile.used:disabled').count(), 3);
      await assertFits(page);
      await page.screenshot({ path: path.join(screenshots, `grid-sum-multiple-${width}.png`), fullPage: true });
      await page.reload();
      await page.getByText(lockInCopy, { exact: true }).waitFor();
      await page.evaluate(() => window.scrollTo(0, 0));

      if (width === 1440) {
        await total.focus();
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        assert.equal(await pickerValue(page, totalLabel), 1);
        assert.equal(await totalStatus.textContent(), '', 'closed-menu arrows must not check');
        await page.keyboard.press('Enter');
        assert.equal((await totalStatus.textContent()).trim(), 'Try again!');
        assert(await total.evaluate((select) => select === document.activeElement), 'wrong answer keeps focus');
        await page.keyboard.press('2');
        assert.equal(await pickerValue(page, totalLabel), 2);
        assert.equal(await totalStatus.textContent(), '', 'closed-menu typing must not check');
        await page.keyboard.press('Tab');
        assert.equal((await totalStatus.textContent()).trim(), 'Try again!');
        await total.selectOption('');
        assert.equal(await totalStatus.textContent(), '', 'the empty option must not check');
        await total.focus();
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Space');
        await page.keyboard.press('Escape');
        assert.equal(await totalStatus.textContent(), '', 'cancelling the open menu must not check');
        await page.keyboard.press('Space');
        await page.keyboard.press('Enter');
        assert.equal((await totalStatus.textContent()).trim(), 'Try again!', 'confirming the same pending number in the menu checks it');
        await total.selectOption('');
      }

      if (width === 1440) {
        await play(page, screenshots);
      } else {
        const originalTotal = (await page.locator('[data-tile]').allTextContents()).reduce(
          (total, text) => total + Number(text),
          0,
        );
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
          if (width === 390) {
            const afterGroup = await page.locator('[data-tile]').evaluateAll(
              (tiles, selected) => tiles.map((tile) => selected.includes(tile.dataset.tile) ? null : Number(tile.textContent)),
              indexes,
            );
            if (!findGroup(afterGroup, 10)) {
              await page.screenshot({ path: path.join(screenshots, 'grid-total-before-390.png') });
            }
          }
          for (const index of indexes) {
            const tile = page.locator(`[data-tile="${index}"]`);
            if (touch) await tile.tap();
            else await tile.click();
          }
        }
        assertSteadyGridPosition(await playPosition(page, '.actions'), actions, 'finishing the groups moved the actions');
        assert(
          await page.evaluate(() => !document.activeElement.matches('input[type=text], input[type=number]')),
          'finishing the groups must not focus a typed number entry',
        );
        assert.equal(await pickerValue(page, totalLabel), null, 'grouping must not pick a total');
        await numberPicker(page, totalLabel).waitFor();
        assert.deepEqual(
          await total.evaluate((select) => [getComputedStyle(select).backgroundColor, getComputedStyle(select).boxShadow]),
          normalTotalStyle,
          'the answer picker keeps the same raised lime look after the last group',
        );
        if (width === 390) {
          const bounds = await total.boundingBox();
          assert(bounds.y >= 0 && bounds.y + bounds.height <= height, 'the ready picker is in the phone viewport');
          await page.screenshot({ path: path.join(screenshots, 'grid-total-after-390.png') });
        }
        await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
        await assertFits(page);
        await page.screenshot({ path: path.join(screenshots, `after-total-${width}.png`), fullPage: true });
        const remaining = page.locator('[data-tile]').first();
        const groupCount = await page.locator('.completed-group').count();
        if (touch) await remaining.tap();
        else await remaining.click();
        assert.equal(await remaining.getAttribute('aria-pressed'), 'true');
        assert.equal(await page.locator('.grid-sum-prompt strong').textContent(), await remaining.textContent());
        assert.equal(await page.locator('.completed-group').count(), groupCount);
        await page.getByRole('button', { name: 'Clear', exact: true }).click();
        assert.equal(await remaining.getAttribute('aria-pressed'), 'false');
        assert(
          await page.evaluate(() => !document.activeElement.matches('input[type=text], input[type=number]')),
          'clearing a selection must not focus a typed number entry',
        );
        const board = await playPosition(page, '.board');
        const beforeCheck = await playPosition(page, '.actions');
        await total.focus();
        await total.selectOption(String(originalTotal));
        await page.getByText('You did it!', { exact: true }).waitFor();
        assert.equal(await total.evaluate((select) => getComputedStyle(select).backgroundColor), normalTotalBackground);
        assertSteadyGridPosition(await playPosition(page, '.actions'), beforeCheck, 'checking the total moved the actions');
        await page.clock.runFor(900);
        await page.getByText(lockInCopy, { exact: true }).waitFor();
        assertSteadyGridPosition(await playPosition(page, '.board'), board, 'next GridSum board moved the play area');
        assert.equal(await page.getByRole('timer').textContent(), '0:00');
      }
      if (width === 390) {
        await assertPickerTargets(page, totalLabel);
        const original = (await page.locator('[data-tile]').allTextContents()).map(Number);
        const answer = original.reduce((sum, tile) => sum + tile, 0);
        await total.focus();
        await page.clock.runFor(1500);
        assert.equal(await page.getByRole('timer').textContent(), '0:01', 'first picker use starts the board clock');
        const beforeIncorrect = await playPosition(page, '.actions');
        await total.selectOption(String(answer + 1));
        await page.getByText('Try again!', { exact: true }).waitFor();
        assert.equal(await pickerValue(page, totalLabel), answer + 1, 'wrong total remains selected');
        assert.deepEqual(await playPosition(page, '.actions'), beforeIncorrect, 'incorrect answer moved the actions');
        await total.selectOption(String(answer));
        await page.getByText('You did it!', { exact: true }).waitFor();
        await page.getByText(/Board: 0:01 · Final answer: 1\.5s/).waitFor();
        assert(await total.isDisabled());
        await page.clock.runFor(900);
        await page.getByText(lockInCopy, { exact: true }).waitFor();
        assert.equal(await pickerValue(page, totalLabel), null);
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
        await assertBoardFill(page.getByRole('group', { name: 'Number board' }), 6);
        assert.equal(await total.locator('option[value="324"]').count(), 1, 'hard menu covers the level-wide bound');
        assert.equal(await total.locator('option[value="325"]').count(), 0);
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
          await page.locator('.grid-sum-prompt strong').textContent(),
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
          const answerViewportHeight = 180;
          await page.setViewportSize({ width, height: answerViewportHeight });
          await total.evaluate((select) => {
            select.scrollIntoView({ block: 'end' });
            // Leave one pixel for fractional layout coordinates rounded by scrolling.
            window.scrollBy(0, 1);
          });
          const picker = await total.boundingBox();
          assert(picker.y >= 0 && picker.y + picker.height <= answerViewportHeight, 'the answer picker is visible');
          assert((await tiles.first().boundingBox()).y >= answerViewportHeight, 'the board begins below the visible answer');
          const answerPosition = await playPosition(page, '.answer');
          await total.focus();
          await total.selectOption(String(sum - 1));
          await page.keyboard.press('ArrowDown');
          assert.equal(await total.inputValue(), String(sum));
          assert.equal(await page.getByText('You did it!', { exact: true }).count(), 0);
          await page.keyboard.press('Tab');
          await page.getByText('You did it!', { exact: true }).waitFor();
          assert(await totalPanel.evaluate((panel) => panel === document.activeElement), 'blur solve retains focus in the play area');
          assert.deepEqual(await playPosition(page, '.answer'), answerPosition, 'correct answer scrolled');
          await page.clock.runFor(900);
          await page.getByText(lockInCopy, { exact: true }).waitFor();
          assert.deepEqual(await playPosition(page, '.answer'), answerPosition, 'automatic advance scrolled');
          await page.keyboard.press('Tab');
          assert(
            await total.evaluate((select) => select.matches(':focus')),
            'Tab returns to the visible answer picker',
          );
          const scrollbarStyle = await page.addStyleTag({
            content: 'html::-webkit-scrollbar { width: 17px; } body { min-height: calc(100vh + 1px); }',
          });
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
          await scrollbarStyle.evaluate((style) => style.remove());
          await page.setViewportSize(viewport);
          await page.getByLabel('Difficulty').selectOption('advanced');
          await page.getByText('Lock in 20s to help.', { exact: true }).waitFor();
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
