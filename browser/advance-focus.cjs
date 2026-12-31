const assert = require('node:assert/strict');
const path = require('node:path');

const games = {
  quicksum: {
    choices: '.quicksum .frame-choices',
    prompt: '#quicksum-numbers',
    async solve(page, choices) {
      const text = await page.locator(this.prompt).innerText();
      const total = text.match(/\d+/g).reduce((sum, value) => sum + Number(value), 0);
      await choices.getByRole('button', { name: String(total), exact: true }).press('Enter');
    },
  },
  wordmix: {
    choices: '.wordmix-tiles',
    async solve(page, choices) {
      for (const letter of 'WATER') {
        await choices.getByRole('button', { name: letter, exact: true })
          .and(page.locator('[aria-disabled=false]')).first().press('Enter');
      }
    },
  },
  firstletter: {
    slug: 'first-letter',
    choices: '.first-letter .frame-choices',
    prompt: '.first-letter-picture img',
    async solve(page, choices) {
      const letter = (await page.locator(this.prompt).getAttribute('src')).split('/').pop()[0].toUpperCase();
      await choices.getByRole('button', { name: letter, exact: true }).press('Enter');
    },
  },
  picturepick: {
    slug: 'picture-pick',
    choices: '.picture-pick-choices',
    prompt: '.picture-pick-image img',
    async solve(page, choices) {
      const word = (await page.locator(this.prompt).getAttribute('src')).split('/').pop().replace('.svg', '');
      await choices.getByRole('button', { name: word, exact: true }).press('Enter');
    },
  },
};

module.exports = async function checkAdvanceFocus(browser, home, screenshots, baseline = false) {
  const failures = [];
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1], [320, 740, 1]]) {
    if (baseline && width !== 390) continue;
    for (const [game, spec] of Object.entries(games)) {
      const scenarios = baseline ? ['left'] : ['left', 'retained', 'offscreen'];
      if (!baseline && game === 'quicksum' && width === 390) scenarios.push('zoomed');
      for (const scenario of scenarios) {
        const zoomed = scenario === 'zoomed';
        const page = await browser.newPage({
          viewport: { width, height }, deviceScaleFactor, reducedMotion: 'reduce', isMobile: zoomed, hasTouch: zoomed,
        });
        page.setDefaultTimeout(4000);
        const label = `${game}, ${width}px, ${scenario}`;
        try {
          await page.addInitScript(() => { Math.random = () => 0.99999; });
          await page.goto(new URL(`?game=${spec.slug ?? game}`, home).href);
          await page.addStyleTag({ content: 'html::-webkit-scrollbar { width: 17px; } body { min-height: calc(100vh + 1px); }' });
          const section = page.locator(`.play-area[data-game=${game}]`);
          const choices = page.locator(spec.choices);
          const buttons = choices.locator('button:not(:disabled):not([aria-disabled=true])');
          const feedback = section.locator('.frame-feedback');
          const sound = section.getByRole('switch', { name: 'Sound' });
          await buttons.first().waitFor({ timeout: 3000 });
          await page.clock.install();
          await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
          await spec.solve(page, choices);
          await feedback.locator('strong').first().waitFor({ timeout: 3000 });
          if (scenario === 'left') {
            // Tab backwards from the status through the game until Sound has focus.
            for (let i = 0; i < 12 && !(await sound.evaluate((el) => el.matches(':focus'))); i++) {
              await page.keyboard.press('Shift+Tab');
            }
            assert(await sound.evaluate((el) => el.matches(':focus')), 'Sound is reachable by keyboard during feedback');
          } else if (scenario === 'offscreen') {
            await page.evaluate(() => {
              // Give the player somewhere to scroll even on a tall viewport.
              document.body.style.paddingBottom = '100vh';
              window.scrollTo(0, document.documentElement.scrollHeight);
            });
          } else if (zoomed) {
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 4 });
            assert.equal(await page.evaluate(() => visualViewport.scale), 4);
          }
          const position = await page.evaluate(() => [scrollX, scrollY, visualViewport.pageLeft, visualViewport.pageTop]);
          await page.clock.runFor(950);
          await page.clock.resume();
          await feedback.locator('strong').first().waitFor({ state: 'detached', timeout: 3000 });
          await buttons.first().waitFor({ timeout: 3000 });
          if (screenshots && game === 'quicksum' && width === 390 && scenario === 'left') {
            await page.screenshot({ path: path.join(screenshots, `focus-${baseline ? 'before' : 'after'}.png`) });
          }
          if (scenario === 'left') {
            assert(await sound.evaluate((el) => el.matches(':focus')), 'Sound lost focus on advance');
          } else {
            const visible = await buttons.evaluateAll((elements) => elements.findIndex((el) => {
              const { top, bottom, left, right } = el.getBoundingClientRect();
              return top >= 0 && bottom <= innerHeight && left >= 0 && right <= document.documentElement.clientWidth;
            }));
            if (scenario === 'offscreen') assert.equal(visible, -1, 'choices should be offscreen');
            if (zoomed) {
              assert.notEqual(visible, -1, 'at least one choice should fit in the layout viewport');
              assert(await buttons.evaluateAll((elements) => elements.every((el) => {
                const { bottom, right } = el.getBoundingClientRect();
                return bottom > visualViewport.height || right > visualViewport.width;
              })), 'no choice should fit in the zoomed viewport');
            }
            if (visible === -1 || zoomed) assert(await feedback.evaluate((el) => el.matches(':focus')), 'offscreen options took focus');
            else assert(await buttons.nth(visible).evaluate((el) => el.matches(':focus-visible')), 'visible choice did not receive keyboard focus');
          }
          assert.deepEqual(await page.evaluate(() => [scrollX, scrollY, visualViewport.pageLeft, visualViewport.pageTop]),
            position, 'advance scrolled the page');
          assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'page overflowed horizontally');
        } catch (error) {
          failures.push(`${label}: ${error.message}`);
        } finally {
          await page.close();
        }
      }
    }
  }
  assert.deepEqual(failures, []);
};
