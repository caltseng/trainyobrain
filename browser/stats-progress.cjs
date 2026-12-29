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
      const metrics = page.getByRole('region', { name: 'Saved progress' });
      assert.deepEqual((await metrics.locator('dt + dd').allTextContents()).slice(0, 3), ['70', '74.3%', '1 of 10']);
      assert.equal(await page.getByRole('combobox', { name: 'Game', exact: true }).inputValue(), 'all');
      await page.getByText('Only one player available. Add a player from the lobby.').waitFor();
      const score = page.locator('.progress-score');
      assert.equal(await score.innerText(), '1 / 10');
      assert.equal(await page.locator('.progress-dots [data-correct=true]').count(), 1);
      assert.equal(await page.getByRole('button', { name: 'Reset stats', exact: true }).count(), 0);
      const chart = page.getByRole('list', { name: 'First-try scores, oldest first' });
      assert.deepEqual(await chart.locator('strong').allTextContents(), scores.map((n) => `${n}/10`));
      const heights = await chart.locator('.progress-chart-track > span').evaluateAll((bars) => bars.map((bar) => bar.getBoundingClientRect().height));
      assert(heights[0] > heights[6] * 7.5 && heights[3] > heights[0], 'bar height represents accuracy, not response time');
      const before = await page.evaluate(() => JSON.stringify(localStorage));
      const first = chart.locator('.progress-select').first();
      if (width < 500) await first.tap();
      else {
        await first.focus();
        await page.keyboard.press('Space');
        assert(await first.evaluate((el) => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'));
      }
      assert.equal(await score.innerText(), '8 / 10');
      assert.equal(await first.getAttribute('aria-pressed'), 'true');
      assert.equal(new URL(await page.getByRole('link', { name: /Grown-up stats/ }).getAttribute('href'), page.url())
        .searchParams.get('run'), recent.at(-1).id, 'the selected run carries over to the grown-up page');
      await chart.locator('.progress-select').last().click();
      const opener = page.getByRole('button', { name: 'Look at your answers', exact: true });
      await opener.click();
      await page.getByRole('heading', { name: 'Your answers', exact: true }).waitFor();
      assert.equal(await page.locator('.stats-run-summary').getByText('Avg. time per question', { exact: true }).count(), 0);
      await page.locator('.stats-round-times summary').nth(1).click();
      assert.deepEqual(await page.locator('.stats-answer:visible dd').allTextContents(), ['1 + 1', '3', '2']);
      await page.getByRole('button', { name: 'Back to Stats', exact: true }).click();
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
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({ path: path.join(screenshots, `stats-kids-${width}.png`), fullPage: true });
      await page.getByRole('link', { name: /Grown-up stats/ }).click();
      await page.getByRole('heading', { name: 'Grown-up stats', exact: true }).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('audience'), 'grownups');
      assert.equal(await page.getByRole('button', { name: 'Reset stats', exact: true }).count(), 1);
      await page.getByText('Earlier first-try accuracy', { exact: true }).waitFor();
      assert.deepEqual(await chart.locator('strong').allTextContents(), scores.map((n) => `${n}/10`));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'grown-up page has no horizontal page scroll');
      await page.screenshot({ path: path.join(screenshots, `stats-grownups-${width}.png`), fullPage: true });
      await page.getByRole('link', { name: /My progress/ }).click();
      await page.getByRole('heading', { name: 'My progress', exact: true }).waitFor();
      assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), before, 'browsing both pages never rewrites saved stats');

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
      await page.goto(`${home}?view=stats&game=quicksum&run=${'a'.repeat(32)}`);
      const dailyBefore = await page.evaluate(() => JSON.stringify(localStorage));
      const day = page.getByRole('region', { name: 'Games on December 24, 2026', exact: true });
      const date = page.locator('.progress-caption .stats-date');
      if (width < 500) await date.tap();
      else {
        await date.focus();
        await page.keyboard.press('Enter');
      }
      await day.waitFor();
      assert.equal(await page.locator('#stats-day-heading').evaluate((el) => el === document.activeElement), true);
      assert.deepEqual(await day.locator(':scope > .stats-times dd').allTextContents(), ['4', '6', '3/4'],
        'daily totals span games and settings, exclude adjacent local days, and keep missing first-try records unknown');
      assert.equal(await day.getByRole('region').count(), 3);
      assert.deepEqual(await day.getByRole('region', { name: 'Quicksum on December 24, 2026', exact: true })
        .locator('.stats-times dd').allTextContents(), ['2', '4', '1/2']);
      await day.getByText('First-try scores were saved for 4 of 6 questions.', { exact: true }).waitFor();
      await day.getByRole('region', { name: 'Picture Pick on December 24, 2026', exact: true }).waitFor();
      assert.deepEqual((await metrics.locator('dt + dd').allTextContents()).slice(0, 3), ['5', '66.7%', '1/1']);
      await page.getByRole('combobox', { name: 'Game', exact: true }).selectOption('all');
      assert.deepEqual((await metrics.locator('dt + dd').allTextContents()).slice(0, 3), ['8', '66.7%', '3 of 10']);
      await page.getByRole('combobox', { name: 'Game', exact: true }).selectOption('quicksum');
      await date.click();
      assert.equal(await day.getByText('Time per question', { exact: true }).count(), 0, 'kid day view has no speed metrics');
      const review = day.getByRole('button', { name: 'Review Ten Frame game #1', exact: true });
      await review.click();
      await page.getByRole('heading', { name: 'Your answers', exact: true }).waitFor();
      await page.getByRole('button', { name: 'Back to Stats', exact: true }).click();
      await day.waitFor();
      await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Review Ten Frame game #1');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'kid day fits the viewport');
      await page.screenshot({ path: path.join(screenshots, `stats-day-kids-${width}.png`), fullPage: true });
      await day.getByRole('button', { name: 'Close day', exact: true }).click();
      assert.equal(await date.evaluate((el) => el === document.activeElement), true);
      await chart.locator('.stats-date').last().click();
      await day.waitFor();
      await day.getByRole('button', { name: 'Close day', exact: true }).click();
      await page.getByRole('link', { name: /Grown-up stats/ }).click();
      await page.locator('.stats-run-date .stats-date').filter({ hasText: 'Dec 24' }).first().click();
      await day.waitFor();
      assert.deepEqual(await day.locator(':scope > .stats-times dd').allTextContents(),
        ['4', '6', '3/4', '0 min 22 sec', '3.7 s', '75%']);
      for (const control of await day.locator('button').all()) {
        const box = await control.boundingBox();
        assert(box && box.width >= 44 && box.height >= 44, 'daily controls have 44px touch targets');
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'grown-up day fits the viewport');
      await page.screenshot({ path: path.join(screenshots, `stats-day-grownups-${width}.png`), fullPage: true });
      await day.getByRole('button', { name: 'Review Ten Frame game #1', exact: true }).click();
      await page.getByRole('heading', { name: 'More Stats: Run #1', exact: true }).waitFor();
      await page.locator('.stats-run-summary').getByText('Avg. time per question', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Back to Stats', exact: true }).click();
      await day.getByRole('button', { name: 'Close day', exact: true }).click();
      assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), dailyBefore, 'date drill-down is read-only');
      await page.getByRole('link', { name: /My progress/ }).click();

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
      await page.getByText('First-try scores were not saved for this game.', { exact: true }).waitFor();
      assert.equal(await score.count(), 0, 'legacy scores are unknown, not zero');
      assert.equal(await chart.locator('.progress-select').count(), 6, 'different settings are not mixed into progress');
      assert.equal(await page.locator('.progress-answer-preview').count(), 0);
      await page.getByRole('combobox', { name: 'Game', exact: true }).selectOption('frame');
      await page.getByRole('heading', { name: 'Your progress starts here' }).waitFor();
      const game = page.getByRole('combobox', { name: 'Game', exact: true });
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
        await page.goto(`${home}?view=stats&player=${'b'.repeat(32)}&game=ten-frame`);
        await page.getByRole('group', { name: 'Change player' }).waitFor();
        assert.equal(await page.locator('#stats-player-name').textContent(), 'Tiger');
        assert.equal(await game.inputValue(), 'frame');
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
        assert.equal(await page.locator('.stats-day').count(), 0, 'changing player closes the previous player day');
        await page.getByRole('button', { name: 'Next player' }).click();
        await page.getByRole('link', { name: /Grown-up stats/ }).click();
        assert.equal(await page.locator('#stats-player-name').textContent(), 'Tiger');
        assert.equal(await page.getByRole('combobox', { name: 'Pick a game to see its runs' }).inputValue(), 'frame');
        await page.getByRole('link', { name: /My progress/ }).click();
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
