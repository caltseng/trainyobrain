const assert = require('node:assert/strict');
const path = require('node:path');

const statsKey = 'trainyobrain.arcade-stats.v1';
const category = 'quicksum:2:9';
const scores = [8, 8, 8, 9, 9, 9, 1];
const recent = scores.map((score, index) => ({
  id: String(index + 1).padStart(32, '0'),
  date: Date.UTC(2026, 11, 6 + index * 3),
  category,
  times: Array(10).fill(2000 + index * 100),
  firstTries: Array.from({ length: 10 }, (_, question) => question < score),
  answers: Array.from({ length: 10 }, (_, question) => [
    { prompt: `${question} + 1`, submitted: String(question < score ? question + 1 : question + 2), correct: String(question + 1) },
  ]),
})).reverse();
const sampleHistory = {
  categories: { [category]: { count: 7, bestAverage: 2000, fastestQuestion: 2000, recentAverages: recent.map((run) => run.times[0]) } },
  recent,
};

async function checkStatsProgress(browser, base, screenshots) {
  for (const [width, height, scale] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 740, 1]]) {
    const context = await browser.newContext({
      viewport: { width, height }, deviceScaleFactor: scale, hasTouch: width < 500,
      isMobile: width < 500, reducedMotion: 'reduce', locale: 'en-US', timezoneId: 'America/Los_Angeles',
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const home = `${base}/trainyobrain/`;
      await page.goto(`${home}?view=stats`);
      await page.evaluate(({ statsKey, sampleHistory }) => localStorage.setItem(statsKey, JSON.stringify(sampleHistory)),
        { statsKey, sampleHistory });
      await page.reload();
      await page.getByRole('heading', { name: 'My progress', exact: true }).waitFor();
      assert.equal(await page.title(), 'My progress · TrainYoBrain');
      const audience = (name) => page.getByRole('group', { name: 'Stats audience' }).getByRole('button', { name, exact: true });
      const tab = (name) => page.getByRole('navigation', { name: 'Stats sections' }).getByRole('button', { name, exact: true });
      const game = page.getByRole('combobox', { name: 'Game', exact: true });
      const clearGame = page.getByRole('button', { name: 'Clear game filter' });
      const assertGame = async (slug) => {
        assert.equal(await game.inputValue(), slug);
        assert.equal(new URL(page.url()).searchParams.get('game'), slug);
      };
      const pie = page.getByRole('group', { name: 'Game mix pie' });
      const legend = page.getByRole('list', { name: 'Game counts and percentages' });
      const before = await page.evaluate(() => JSON.stringify(localStorage));
      assert.equal(await audience('Kid').getAttribute('aria-pressed'), 'true');
      assert.equal(await game.inputValue(), 'all');
      assert.deepEqual(await game.getByRole('option').allTextContents(), [
        'All games', 'GridSum', 'Ten Frame', 'Number Bonds', 'Quicksum', 'WordMix',
        'Missing Number', 'First Letter', 'Array Multiply', 'Fraction Sprint', 'Picture Pick',
      ]);
      const gameBox = await game.boundingBox();
      assert(gameBox && gameBox.width >= 44 && gameBox.height >= 44, 'Game has a 44px touch target');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= visualViewport.width), 'Overview fits the viewport');
      assert.match(await legend.innerText(), /Quicksum: 7 runs \(100%\)/);
      await page.screenshot({ path: path.join(screenshots, `stats-kids-${width}.png`), fullPage: true });
      if (width < 500) await game.tap();
      else {
        await page.getByRole('button', { name: 'Games by day', exact: true }).focus();
        await page.keyboard.press('Tab');
        assert(await game.evaluate((el) => el === document.activeElement && el.matches(':focus-visible') &&
          getComputedStyle(el).outlineStyle === 'solid'), 'Game follows Games by day with visible keyboard focus');
        await page.keyboard.press('ArrowDown');
        await assertGame('grid-sum');
        await clearGame.click();
      }
      const slice = pie.getByRole('button', { name: 'Quicksum: 7 runs (100%)' });
      if (width < 500) await slice.tap();
      else {
        await slice.hover();
        assert.match(await page.locator('.stats-pie-label').innerText(), /Quicksum/);
        await slice.focus();
        await page.keyboard.press('Space');
        assert(await slice.evaluate((el) => el.matches(':focus-visible') && getComputedStyle(el).strokeWidth === '5px'));
      }
      await assertGame('quicksum');
      await clearGame.click();
      await assertGame('all');
      await audience('Parent').click();
      assert.equal(await page.locator('.stats-overview-grid details[open]').count(), 0);
      await page.screenshot({ path: path.join(screenshots, `stats-grownups-${width}.png`), fullPage: true });
      await page.locator('summary').getByText('Game mix', { exact: true }).click();
      assert.match(await legend.innerText(), /Quicksum: 7 runs \(100%\)/);
      await game.selectOption('quicksum');
      await tab('History').click();
      await assertGame('quicksum');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= visualViewport.width), 'Filtered History fits the viewport');
      await audience('Kid').click();
      await assertGame('quicksum');
      await tab('Progress').click();
      await assertGame('quicksum');
      await page.reload();
      await assertGame('quicksum');
      await page.goBack();
      await page.getByRole('heading', { name: 'Grown-up stats', exact: true }).waitFor();
      await assertGame('quicksum');
      assert.equal(await tab('History').getAttribute('aria-current'), 'page');
      await page.goForward();
      await page.getByRole('heading', { name: 'My progress', exact: true }).waitFor();
      await assertGame('quicksum');
      assert.equal(await tab('Progress').getAttribute('aria-current'), 'page');
      await clearGame.press('Enter');
      await assertGame('all');
      assert(await game.evaluate((el) => el === document.activeElement), 'clearing with the keyboard restores focus to Game');
      const metrics = page.getByRole('region', { name: 'Saved progress' });
      assert.deepEqual((await metrics.locator('dt + dd').allTextContents()).slice(0, 3), ['70', '74.3%', '1 of 10']);
      await page.getByText('Only one player available. Add a player from the lobby.').waitFor();
      const score = page.locator('.progress-score');
      assert.equal(await score.innerText(), '1 / 10');
      assert.equal(await page.locator('.progress-dots [data-correct=true]').count(), 1);
      assert.equal(await page.getByRole('button', { name: 'Reset stats', exact: true }).count(), 0);
      const chart = page.getByRole('list', { name: 'First-try scores, oldest first' });
      assert.deepEqual(await chart.locator('strong').allTextContents(), scores.map((n) => `${n}/10`));
      const heights = await chart.locator('.progress-chart-track > span').evaluateAll((bars) => bars.map((bar) => bar.getBoundingClientRect().height));
      assert(heights[0] > heights[6] * 7.5 && heights[3] > heights[0], 'bar height represents accuracy, not response time');
      const first = chart.locator('.progress-select').first();
      if (width < 500) await first.tap();
      else {
        await first.focus();
        await page.keyboard.press('Space');
        assert(await first.evaluate((el) => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'));
      }
      assert.equal(await score.innerText(), '8 / 10');
      assert.equal(await first.getAttribute('aria-pressed'), 'true');
      await audience('Parent').click();
      assert.equal(await chart.locator('.progress-select').first().getAttribute('aria-pressed'), 'true');
      await audience('Kid').click();
      await chart.locator('.progress-select').last().click();
      const reviewCard = page.getByRole('region', { name: "Let's look at this game", exact: true });
      assert.equal(await reviewCard.getByRole('button', { name: 'See all 10 answers, Quicksum run #7', exact: true }).innerText(),
        'See all 10 answers');
      const opener = page.getByRole('button', { name: 'Look at your answers', exact: true });
      await opener.click();
      await page.getByRole('heading', { name: 'Your answers', exact: true }).waitFor();
      const modal = page.getByRole('dialog', { name: 'Your answers' });
      assert.equal(await modal.count(), 1);
      assert(await page.locator('#stats-run-heading').evaluate((el) => el === document.activeElement));
      await page.keyboard.press('Shift+Tab');
      assert(await modal.evaluate((el) => el.contains(document.activeElement)));
      assert.equal(await page.locator('.stats-run-summary').getByText('Avg. time per question', { exact: true }).count(), 0);
      await page.locator('.stats-round-times summary').nth(1).click();
      assert.deepEqual(await page.locator('.stats-answer:visible dd').allTextContents(), ['1 + 1', '3', '2']);
      await page.keyboard.press('Escape');
      await opener.waitFor();
      await page.waitForFunction(() => document.activeElement?.textContent === 'Look at your answers');
      assert.equal(await score.innerText(), '1 / 10');
      const practice = page.getByRole('link', { name: "Let's practice", exact: true });
      assert.equal(new URL(await practice.getAttribute('href'), page.url()).searchParams.get('practice'), recent[0].id);
      const controls = page.locator('.stats-kids button, .stats-kids select, .stats-kids a');
      for (const control of await controls.all()) {
        const box = await control.boundingBox();
        assert(box && box.width >= 44 && box.height >= 44, 'kid controls have 44px touch targets');
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'kid page has no horizontal page scroll');
      await audience('Parent').click();
      await page.getByRole('heading', { name: 'Grown-up stats', exact: true }).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('audience'), 'grownups');
      assert.equal(await page.getByRole('button', { name: 'Reset stats', exact: true }).count(), 1);
      await page.getByText(/Earlier first-try accuracy at these settings/).waitFor();
      assert.deepEqual(await chart.locator('strong').allTextContents(), scores.map((n) => `${n}/10`));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'grown-up page has no horizontal page scroll');
      await audience('Kid').click();
      await page.getByRole('heading', { name: 'My progress', exact: true }).waitFor();
      assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), before, 'browsing both pages never rewrites saved stats');

      for (const closeReview of [() => page.keyboard.press('Escape'), () => page.goBack()]) {
        await page.goto(`${home}?view=stats&run=${recent[0].id}&player=guest&game=all`);
        assert.equal(await score.innerText(), '1 / 10');
        await first.click();
        assert.equal(await score.innerText(), '8 / 10');
        await opener.click();
        await modal.waitFor();
        await closeReview();
        await modal.waitFor({ state: 'detached' });
        const origin = new URL(page.url()).searchParams;
        assert.equal(origin.get('run'), recent.at(-1).id);
        assert.equal(origin.get('player'), 'guest');
        await assertGame('all');
        assert.equal(await first.getAttribute('aria-pressed'), 'true');
        assert.equal(await score.innerText(), '8 / 10');
        const suggestion = new URL(await practice.getAttribute('href'), page.url()).searchParams;
        assert.equal(suggestion.get('practice'), recent.at(-1).id);
        assert.equal(suggestion.get('player'), 'guest');
      }

      await page.evaluate(({ statsKey, category }) => {
        const run = (id, date, gameCategory, times, firstTries) => ({
          id: id.repeat(32), date, category: gameCategory, times, ...(firstTries ? { firstTries } : {}),
        });
        const runs = [
          run('a', Date.UTC(2026, 11, 25, 7, 30), category, [1000, 3000], [true, false]),
          run('b', Date.UTC(2026, 11, 25, 6), category, [5000, 7000]),
          run('c', Date.UTC(2026, 11, 25, 2), 'frame:5:count', [4000], [true]),
          run('d', Date.UTC(2026, 11, 25, 8), 'frame:5:count', [9000], [false]),
          run('e', Date.UTC(2026, 11, 24, 7, 59), category, [2000], [true]),
        ].sort((a, b) => b.date - a.date);
        const categories = {};
        for (const { category, times } of runs) {
          const average = times.reduce((a, b) => a + b, 0) / times.length;
          const stats = categories[category] ?? { count: 0, bestAverage: average, fastestQuestion: Math.min(...times), recentAverages: [] };
          stats.count++;
          stats.bestAverage = Math.min(stats.bestAverage, average);
          stats.fastestQuestion = Math.min(stats.fastestQuestion, ...times);
          stats.recentAverages.push(average);
          categories[category] = stats;
        }
        localStorage.setItem(statsKey, JSON.stringify({ categories, recent: runs }));
        localStorage.setItem('trainyobrain.picture-pick-arcade.v1', JSON.stringify({
          categories: { picturepick: { count: 1, bestAverage: 2000, fastestQuestion: 2000, recentAverages: [2000] } },
          recent: [run('f', Date.UTC(2026, 11, 25, 4), 'picturepick', [2000], [true])],
        }));
      }, { statsKey, category });
      const linkedDay = page.getByRole('region', { name: 'Games on December 24, 2026', exact: true });
      const linkedTotals = async () => (await linkedDay.locator(':scope > .stats-times dd').allTextContents()).slice(0, 3);
      const runLink = `${home}?view=stats&run=${'a'.repeat(32)}&player=guest&audience=grownups`;
      await page.goto(runLink);
      assert.equal(await game.inputValue(), 'quicksum');
      const openLatestDay = page.getByRole('button', { name: 'Games by day', exact: true });
      const dayButtonBox = await openLatestDay.boundingBox();
      assert(dayButtonBox && dayButtonBox.width >= 44 && dayButtonBox.height >= 44);
      if (width < 500) await openLatestDay.tap();
      else await openLatestDay.press('Enter');
      await linkedDay.waitFor();
      await page.waitForFunction(() => document.activeElement?.id === 'stats-day-heading');
      assert.deepEqual(await linkedTotals(), ['2', '4', '1/2']);
      await page.reload();
      await linkedDay.waitFor();
      if (width === 1440) await page.screenshot({ path: path.join(screenshots, 'stats-linked-day-1440.png') });
      const assertLinkedDay = async () => {
        await linkedDay.waitFor();
        await assertGame('quicksum');
        const params = new URL(page.url()).searchParams;
        assert.equal(params.get('player'), 'guest');
        assert.equal(params.get('audience'), 'grownups');
        assert.equal(await audience('Parent').getAttribute('aria-pressed'), 'true');
        assert.deepEqual(await linkedTotals(), ['2', '4', '1/2']);
        assert.equal(await linkedDay.getByRole('region').count(), 1);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'filtered day fits the viewport');
      };
      await assertLinkedDay();
      await page.goBack();
      await tab('Progress').waitFor();
      assert.equal(page.url(), runLink);
      assert.equal(await game.inputValue(), 'quicksum');
      await page.goForward();
      await assertLinkedDay();
      await page.goto(`${home}?view=stats&day=2026-12-24`);
      await linkedDay.waitFor();
      assert.equal(await game.inputValue(), 'all');
      assert.deepEqual(await linkedTotals(), ['4', '6', '3/4']);

      await page.goto(`${home}?view=stats&run=${'a'.repeat(32)}`);
      assert.equal(await game.inputValue(), 'quicksum');
      await audience('Parent').click();
      await assertGame('quicksum');
      await clearGame.press('Enter');
      await assertGame('all');
      const settings = page.getByRole('combobox', { name: 'Compare settings', exact: true });
      assert.equal(await settings.inputValue(), 'frame:5:count');
      await page.goBack();
      await page.getByRole('heading', { name: 'My progress', exact: true }).waitFor();
      assert.equal(await game.inputValue(), 'quicksum', 'Back restores the game inferred from the linked run');
      assert.equal(new URL(page.url()).searchParams.has('game'), false);
      assert.equal(await tab('Progress').getAttribute('aria-current'), 'page');
      await page.goForward();
      await page.getByRole('heading', { name: 'Grown-up stats', exact: true }).waitFor();
      await assertGame('all');
      assert.equal(new URL(page.url()).searchParams.has('run'), false);
      assert.equal(await settings.inputValue(), 'frame:5:count', 'Forward selects the latest run after Clear removes the linked run');
      await page.goto(`${home}?view=stats&game=all&run=${'a'.repeat(32)}`);
      assert.equal(await reviewCard.getByRole('button', { name: 'See this game, Quicksum run #3', exact: true }).innerText(),
        'See this game');
      const dailyBefore = await page.evaluate(() => JSON.stringify(localStorage));
      const day = page.getByRole('region', { name: 'Games on December 24, 2026', exact: true });
      const date = page.locator('.progress-caption .stats-date');
      if (width < 500) await date.tap();
      else {
        await date.focus();
        await page.keyboard.press('Enter');
      }
      await day.waitFor();
      await page.waitForFunction(() => document.activeElement?.id === 'stats-day-heading');
      assert.deepEqual(await day.locator(':scope > .stats-times dd').allTextContents(), ['4', '6', '3/4'],
        'daily totals span games and settings, exclude adjacent local days, and keep missing first-try records unknown');
      assert.equal(await day.getByRole('region').count(), 3);
      assert.deepEqual(await day.getByRole('region', { name: 'Quicksum on December 24, 2026', exact: true })
        .locator('.stats-times dd').allTextContents(), ['2', '4', '1/2']);
      await day.getByText('First-try scores were saved for 4 of 6 questions.', { exact: true }).waitFor();
      await day.getByRole('region', { name: 'Picture Pick on December 24, 2026', exact: true }).waitFor();
      await game.selectOption('quicksum');
      assert.equal(await day.getByRole('region').count(), 1, 'day respects the game filter');
      await game.selectOption('all');
      assert.equal(await day.getByText('Time per question', { exact: true }).count(), 0, 'kid day view has no speed metrics');
      if (width === 1440) await page.evaluate(() => {
        const url = new URL(location.href);
        url.searchParams.delete('game');
        history.replaceState(history.state, '', url);
      });
      const review = day.getByRole('button', { name: 'See answers, Ten Frame game #1', exact: true });
      assert.equal(await review.innerText(), 'See answers');
      await review.click();
      await page.getByRole('heading', { name: 'Your answers', exact: true }).waitFor();
      if (width === 1440) {
        assert.equal(new URL(page.url()).searchParams.get('game'), 'all');
        const shared = await context.newPage();
        try {
          await shared.goto(page.url());
          await shared.getByRole('dialog').getByRole('button', { name: 'Back to Stats', exact: true }).click();
          const sharedDay = shared.getByRole('region', { name: 'Games on December 24, 2026', exact: true });
          assert.equal(await sharedDay.getByRole('region').count(), 3, 'closing a shared run link preserves the all-games day');
        } finally {
          await shared.close();
        }
      }
      await page.getByRole('button', { name: 'Back to Stats', exact: true }).click();
      await day.waitFor();
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'See answers, Ten Frame game #1');
      if (width === 1440) await page.evaluate(() => {
        const url = new URL(location.href);
        url.searchParams.set('game', 'all');
        history.replaceState(history.state, '', url);
      });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'kid day fits the viewport');
      await page.screenshot({ path: path.join(screenshots, `stats-day-kids-${width}.png`), fullPage: true });
      await day.getByRole('button', { name: 'Close day', exact: true }).click();
      await page.waitForFunction(() => document.activeElement?.id === 'stats-heading');
      assert.equal(new URL(page.url()).searchParams.get('day'), null, 'closing the day removes it from the URL');
      await page.getByRole('button', { name: 'Games played on December 24, 2026', exact: true }).first().click();
      await day.waitFor();
      assert.equal(new URL(page.url()).searchParams.get('day'), '2026-12-24', 'each day has its own link');
      const later = page.getByRole('region', { name: 'Games on December 25, 2026', exact: true });
      await day.getByRole('navigation', { name: 'Days with games' })
        .getByRole('button', { name: 'Later day with games: December 25, 2026', exact: true }).click();
      await later.waitFor();
      await page.waitForFunction(() => document.activeElement?.id === 'stats-day-heading');
      assert.deepEqual(await later.locator(':scope > .stats-times dd').allTextContents(), ['1', '1', '0/1'],
        'a local midnight run starts the next day');
      await page.reload();
      await later.waitFor();
      assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams), {
        view: 'stats', game: 'all', tab: 'Progress', day: '2026-12-25', player: 'guest',
      });
      await page.goBack();
      await day.waitFor();
      await page.goForward();
      await later.waitFor();
      const picker = later.getByLabel('Pick a date');
      await picker.focus();
      await page.keyboard.press('ArrowDown');
      assert.equal(new URL(page.url()).searchParams.get('day'), '2026-12-25', 'editing the date does not navigate yet');
      assert.equal(await picker.evaluate((el) => el === document.activeElement), true, 'editing the date keeps focus');
      await picker.press('Enter');
      await page.waitForFunction(() => new URLSearchParams(location.search).get('day') !== '2026-12-25');
      await page.goBack();
      await later.waitFor();
      await later.getByLabel('Pick a date').fill('2026-12-20');
      await later.getByRole('button', { name: 'Show day', exact: true }).click();
      const empty = page.getByRole('region', { name: 'Games on December 20, 2026', exact: true });
      await empty.getByText('No saved games for Guest on December 20, 2026.', { exact: true }).waitFor();
      assert.equal(await empty.locator('.stats-times').count(), 0, 'an empty day shows no invented totals');
      assert.equal(await empty.getByRole('button', { name: 'No earlier day with games', exact: true }).isDisabled(), true);
      const earliest = page.getByRole('region', { name: 'Games on December 23, 2026', exact: true });
      await empty.getByRole('button', { name: 'Later day with games: December 23, 2026', exact: true }).click();
      await earliest.waitFor();
      assert.deepEqual(await earliest.locator(':scope > .stats-times dd').allTextContents(), ['1', '1', '1/1']);
      await page.goBack();
      await empty.waitFor();
      await empty.getByRole('button', { name: 'Close day', exact: true }).click();
      await page.getByRole('button', { name: 'Games by day', exact: true }).click();
      await later.waitFor();
      assert.equal(await later.getByRole('button', { name: 'No later day with games', exact: true }).isDisabled(), true,
        'Games by day opens the latest recorded day');
      await later.getByRole('button', { name: 'Close day', exact: true }).click();
      await page.getByRole('button', { name: 'Games by day', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Games played on December 24, 2026', exact: true }).first().click();
      await day.waitFor();
      await day.getByRole('button', { name: 'Close day', exact: true }).click();
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Games played on December 24, 2026');
      await audience('Parent').click();
      if (width < 500) {
        const { scroll, viewport } = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth, viewport: visualViewport.width,
        }));
        assert(scroll <= viewport, `Parent Progress spans ${scroll}px in a ${viewport}px visual viewport`);
        await tab('History').tap();
      } else await tab('History').click();
      await page.getByRole('button', { name: /Games played on December 24, 2026/ }).first().click();
      await day.waitFor();
      assert.deepEqual(await day.locator(':scope > .stats-times dd').allTextContents(),
        ['4', '6', '3/4', '0 min 22 sec', '3.7 s', '75%']);
      for (const control of await day.locator('button').all()) {
        const box = await control.boundingBox();
        assert(box && box.width >= 44 && box.height >= 44, 'daily controls have 44px touch targets');
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'grown-up day fits the viewport');
      await page.screenshot({ path: path.join(screenshots, `stats-day-grownups-${width}.png`), fullPage: true });
      const parentReview = day.getByRole('button', { name: 'More Stats, Ten Frame game #1', exact: true });
      assert.equal(await parentReview.innerText(), 'More Stats');
      await parentReview.click();
      await page.getByRole('heading', { name: 'More Stats: Run #1', exact: true }).waitFor();
      await page.locator('.stats-run-summary').getByText('Avg. time per question', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Back to Stats', exact: true }).click();
      await day.getByRole('button', { name: 'Close day', exact: true }).click();
      assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), dailyBefore, 'date drill-down is read-only');

      await page.evaluate(({ statsKey, category }) => {
        const history = JSON.parse(localStorage.getItem(statsKey));
        history.categories[category].count++;
        history.categories[category].recentAverages.unshift(2000);
        localStorage.setItem(statsKey, JSON.stringify(history));
        localStorage.setItem('trainyobrain.arcade-archive.v1', JSON.stringify({ runs: [
          { id: '9'.repeat(32), date: Date.UTC(2026, 11, 10, 20), category, times: [1500, 2500], firstTries: [true, true] },
        ] }));
      }, { statsKey, category });
      await page.goto(`${home}?view=stats&game=quicksum&run=${'a'.repeat(32)}&audience=grownups&day=2026-12-10`);
      const archivedDay = page.getByRole('region', { name: 'Games on December 10, 2026', exact: true });
      await archivedDay.waitFor();
      assert.deepEqual((await archivedDay.locator(':scope > .stats-times dd').allTextContents()).slice(0, 3), ['1', '2', '2/2'],
        'runs beyond the recent-history window stay on their day');
      await archivedDay.getByRole('button', { name: 'More Stats, Quicksum game #1', exact: true }).click();
      await page.getByRole('heading', { name: 'More Stats: Run #1', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Back to Stats', exact: true }).click();
      await archivedDay.waitFor();
      assert.equal(new URL(page.url()).searchParams.get('day'), '2026-12-10', 'run detail returns to its day');
      await page.evaluate(() => localStorage.removeItem('trainyobrain.arcade-archive.v1'));
      await page.reload();
      await archivedDay.getByText('No saved games for Guest on December 10, 2026.', { exact: true }).waitFor();
      await archivedDay.getByText(/Some older games are no longer saved/).waitFor();
      await archivedDay.getByRole('button', { name: 'Close day', exact: true }).click();
      await audience('Kid').click();
      await tab('Progress').click();

      await page.evaluate(({ statsKey, sampleHistory }) => {
        const history = structuredClone(sampleHistory);
        delete history.recent[0].firstTries;
        delete history.recent[0].answers;
        history.recent[1].category = 'quicksum:2:20';
        history.categories['quicksum:2:20'] = { count: 1, bestAverage: 2500, fastestQuestion: 2500, recentAverages: [2500] };
        localStorage.setItem(statsKey, JSON.stringify(history));
        localStorage.removeItem('trainyobrain.picture-pick-arcade.v1');
      }, { statsKey, sampleHistory });
      await page.reload();
      await page.getByRole('heading', { name: 'This run is unavailable', exact: true }).waitFor();
      const legacyProgress = new URL(page.url());
      legacyProgress.searchParams.delete('run');
      await page.goto(legacyProgress.href);
      await page.getByText('First-try scores were not saved for this game.', { exact: true }).waitFor();
      assert.equal(await score.count(), 0, 'legacy scores are unknown, not zero');
      assert.equal(await chart.locator('.progress-select').count(), 6, 'different settings are not mixed into progress');
      assert.equal(await page.locator('.progress-answer-preview').count(), 0);
      await game.selectOption('ten-frame');
      await page.getByRole('heading', { name: 'Your progress starts here' }).waitFor();
      await game.selectOption('quicksum');
      await page.getByText('First-try scores were not saved for this game.', { exact: true }).waitFor();

      await page.evaluate(({ statsKey, category }) => {
        const run = { id: 'f'.repeat(32), date: Date.now(), category, times: Array(99).fill(2000), firstTries: Array(99).fill(false) };
        localStorage.setItem(statsKey, JSON.stringify({
          categories: { [category]: { count: 1, bestAverage: 2000, fastestQuestion: 2000, recentAverages: [2000] } }, recent: [run],
        }));
      }, { statsKey, category });
      await page.reload();
      assert.equal(await score.innerText(), '0 / 99');
      assert.equal(await page.locator('.progress-dots').count(), 0, 'long runs use a compact score track');
      assert.equal(await page.locator('.progress-score-track').count(), 1);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '99-round score fits');
      await practice.click();
      await page.locator('.lobby-setup-summary').waitFor();
      assert.match(await page.locator('.lobby-setup-summary').innerText(), /Practice/);
      if (width === 1440) {
        await page.evaluate(() => {
          const rocket = { id: 'a'.repeat(32), name: 'Rocket', look: 0, existing: false };
          const tiger = { id: 'b'.repeat(32), name: 'Tiger', look: 1, existing: false };
          localStorage.setItem('trainyobrain.players.v1', JSON.stringify({ players: [rocket, tiger], current: rocket.id }));
          localStorage.setItem(`trainyobrain.player.${tiger.id}.arcade-stats.v1`, JSON.stringify({
            categories: { 'frame:5:count': { count: 1, bestAverage: 3500, fastestQuestion: 3500, recentAverages: [3500] } },
            recent: [{ id: 'c'.repeat(32), date: Date.now(), category: 'frame:5:count', times: [3500], firstTries: [true] }],
          }));
        });
        await page.goto(`${home}?view=stats&player=${'b'.repeat(32)}&game=ten-frame&tab=Progress`);
        await page.getByRole('group', { name: 'Change player' }).waitFor();
        assert.equal(await page.locator('#stats-player-name').textContent(), 'Tiger');
        await assertGame('ten-frame');
        assert.equal(await score.innerText(), '1 / 1');
        assert.equal(await page.locator('.progress-dots [data-correct=true]').count(), 1);
        await page.getByRole('button', { name: 'Previous player' }).click();
        assert.equal(await page.locator('#stats-player-name').textContent(), 'Rocket');
        await page.getByRole('button', { name: 'Next player' }).click();
        assert.equal(await score.innerText(), '1 / 1');
        await page.locator('.progress-caption .stats-date').click();
        assert.equal(await page.locator('.stats-day > .stats-times dd').first().textContent(), '1',
          'daily history belongs only to the selected player');
        await page.getByRole('button', { name: 'Previous player' }).click();
        assert.match(await page.locator('.stats-day-empty').textContent(), /^No saved games for Rocket on /,
          'changing player keeps the date but shows only that player\'s games');
        assert.equal(new URL(page.url()).searchParams.get('player'), 'a'.repeat(32));
        await page.getByRole('button', { name: 'Close day', exact: true }).click();
        await page.getByRole('button', { name: 'Next player' }).click();
        await audience('Parent').click();
        assert.equal(await page.locator('#stats-player-name').textContent(), 'Tiger');
        await assertGame('ten-frame');
        await audience('Kid').click();
        assert.equal(await page.locator('#stats-player-name').textContent(), 'Tiger');
        assert.equal(await score.innerText(), '1 / 1');
        await game.selectOption('all');
        await page.getByRole('button', { name: 'Next player' }).click();
        assert.equal(await page.locator('#stats-player-name').textContent(), 'Guest');
        assert.equal(await score.innerText(), '0 / 99', 'Guest keeps separate unclaimed records');
        assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('trainyobrain.players.v1')).current), 'a'.repeat(32),
          'stats browsing does not switch the lobby player');
      }
      assert.deepEqual(errors, [], 'stats navigation produces no uncaught browser errors');
    } finally {
      await context.close();
    }
  }
}

module.exports = checkStatsProgress;
module.exports.sampleHistory = sampleHistory;
