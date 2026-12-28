const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { once } = require('node:events');
const path = require('node:path');
const { chromium } = require('playwright');
const createServer = require('./server.cjs');
const { dismissalKey } = require('./first-visit.cjs');

async function main() {
  const root = path.resolve(__dirname, '..');
  const server = createServer(path.join(root, 'dist')).listen(0, '127.0.0.1');
  let browser;
  try {
    await once(server, 'listening');
    const home = `http://127.0.0.1:${server.address().port}/trainyobrain/`;
    const channel = process.env.PLAYWRIGHT_CHANNEL || 'msedge';
    browser = await chromium.launch({ channel });
    const page = await browser.newPage({
      viewport: { width: 540, height: 900 },
      deviceScaleFactor: 1.5,
      reducedMotion: 'reduce',
      storageState: { cookies: [], origins: [{ origin: new URL(home).origin, localStorage: [{ name: dismissalKey, value: 'done' }] }] },
    });
    await page.addInitScript(() => {
      let state = 42;
      Math.random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
      };
    });
    const images = new Map();
    const capture = async (name, section) => {
      await page.mouse.move(0, 0);
      images.set(`${name}.jpg`, await section.screenshot({ type: 'jpeg', quality: 90 }));
    };
    const game = (slug) => page.goto(`${home}?game=${slug}`);
    const play = page.locator('.play-area');

    await page.goto(home);
    await capture('home', page.locator('.training-home'));

    await game('grid-sum');
    await play.getByRole('button', { name: /row 1, column 1/ }).click();
    await capture('gridsum', play);

    await game('ten-frame');
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await play.locator('.frame-dot').first().waitFor();
    await capture('ten-frame', play);

    await game('number-bonds');
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await play.getByRole('button', { name: /, tile 1$/ }).click();
    await capture('number-bonds', play);

    await game('quicksum');
    await page.getByRole('group', { name: 'Answer choices' }).waitFor();
    await capture('quicksum', play);

    await game('wordmix');
    await play.getByRole('button', { name: 'Hint', exact: true }).click();
    await play.getByRole('group', { name: 'Letter tiles' }).waitFor();
    await capture('wordmix', play);

    await game('arcade');
    await page.getByRole('radio', { name: 'Quicksum', exact: true }).check({ force: true });
    await require('./customize.cjs').customize(page, (dialog) =>
      dialog.getByRole('combobox', { name: 'Rounds', exact: true }).selectOption('1'));
    await page.getByRole('button', { name: "Let's play", exact: true }).click();
    const prompt = await page.locator('#quicksum-numbers').innerText();
    const total = prompt.split('+').reduce((sum, number) => sum + Number(number), 0);
    await page.getByRole('group', { name: 'Answer choices' })
      .getByRole('button', { name: String(total), exact: true }).click();
    const summary = page.getByRole('region', { name: 'Arcade complete!' });
    await capture('arcade-finish', summary);

    const bytes = [...images.values()].reduce((sum, image) => sum + image.length, 0);
    assert(bytes < 1_000_000, `README screenshots exceed 1 MB (${bytes} bytes)`);
    const output = path.join(root, 'docs', 'screenshots');
    await fs.mkdir(output, { recursive: true });
    await Promise.all([...images].map(([name, image]) => fs.writeFile(path.join(output, name), image)));
    console.log(`Saved ${images.size} README screenshots (${bytes} bytes).`);
  } finally {
    try {
      await browser?.close();
    } finally {
      server.close();
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
