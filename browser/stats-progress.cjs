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
      isMobile: width < 500, reducedMotion: 'reduce', locale: 'en-US',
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
      const score = page.locator('.progress-score');
      assert.equal(await score.innerText(), '1 / 10');
      assert.equal(await page.locator('.progress-dots [data-correct=true]').count(), 1);
      assert.equal(await page.getByRole('button', { name: 'Reset stats', exact: true }).count(), 0);
      const chart = page.getByRole('list', { name: 'First-try scores, oldest first' });
      assert.deepEqual(await chart.locator('strong').allTextContents(), scores.map((n) => `${n}/10`));
      const heights = await chart.locator('.progress-chart-track > span').evaluateAll((bars) => bars.map((bar) => bar.getBoundingClientRect().height));
      assert(heights[0] > heights[6] * 7.5 && heights[3] > heights[0], 'bar height represents accuracy, not response time');
      const before = await page.evaluate(() => JSON.stringify(localStorage));
      const first = chart.getByRole('button').first();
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
      await chart.getByRole('button').last().click();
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
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'grown-up page has no horizontal page scroll');
      await page.screenshot({ path: path.join(screenshots, `stats-grownups-${width}.png`), fullPage: true });
      await page.getByRole('link', { name: /My progress/ }).click();
      await page.getByRole('heading', { name: 'My progress', exact: true }).waitFor();
      assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), before, 'browsing both pages never rewrites saved stats');

      await page.evaluate(({ statsKey, sampleHistory }) => {
        const history = structuredClone(sampleHistory);
        delete history.recent[0].firstTries;
        delete history.recent[0].answers;
        history.recent[1].category = 'quicksum:2:20';
        history.categories['quicksum:2:20'] = { count: 1, bestAverage: 2500, fastestQuestion: 2500, recentAverages: [2500] };
        localStorage.setItem(statsKey, JSON.stringify(history));
      }, { statsKey, sampleHistory });
      await page.reload();
      await page.getByText('First-try scores were not saved for this game.', { exact: true }).waitFor();
      assert.equal(await score.count(), 0, 'legacy scores are unknown, not zero');
      assert.equal(await chart.getByRole('button').count(), 6, 'different settings are not mixed into progress');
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
          const rocket = { id: 'a'.repeat(32), name: 'Rocket', look: 0, existing: true };
          const tiger = { id: 'b'.repeat(32), name: 'Tiger', look: 1, existing: false };
          localStorage.setItem('trainyobrain.players.v1', JSON.stringify({ players: [rocket, tiger], current: rocket.id }));
          localStorage.setItem(`trainyobrain.player.${tiger.id}.arcade-stats.v1`, JSON.stringify({
            categories: { 'frame:5:count': { count: 1, bestAverage: 3500, fastestQuestion: 3500, recentAverages: [3500] } },
            recent: [{ id: 'c'.repeat(32), date: Date.now(), category: 'frame:5:count', times: [3500], firstTries: [true] }],
          }));
        });
        await page.goto(`${home}?view=stats&player=${'b'.repeat(32)}&game=ten-frame`);
        assert.equal(await page.locator('#stats-player-name').textContent(), 'Tiger');
        assert.equal(await game.inputValue(), 'frame');
        assert.equal(await score.innerText(), '1 / 1');
        assert.equal(await page.locator('.progress-dots [data-correct=true]').count(), 1);
        await page.getByRole('button', { name: 'Previous player' }).click();
        assert.equal(await page.locator('#stats-player-name').textContent(), 'Rocket');
        await page.getByRole('button', { name: 'Next player' }).click();
        assert.equal(await score.innerText(), '1 / 1');
        await page.getByRole('link', { name: /Grown-up stats/ }).click();
        assert.equal(await page.locator('#stats-player-name').textContent(), 'Tiger');
        assert.equal(await page.getByRole('combobox', { name: 'Pick a game to see its runs' }).inputValue(), 'frame');
        await page.getByRole('link', { name: /My progress/ }).click();
        assert.equal(await page.locator('#stats-player-name').textContent(), 'Tiger');
        assert.equal(await score.innerText(), '1 / 1');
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
