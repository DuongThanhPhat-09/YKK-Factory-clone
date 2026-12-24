/* global document, createImageBitmap, OffscreenCanvas */
/**
 * Opens what was built in a real browser and looks at the 3D picture, which the other tests cannot do.
 *
 *   npm run build && npm run test:browser
 *
 * It needs Chrome (Edge on Windows), or another Chromium named in BROWSER_PATH. The picture is drawn by the processor,
 * so that it is the same with and without a graphics card. Pictures of what was seen are left in browser-pictures.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const ROOT = join(import.meta.dirname, '..');
const PICTURES = join(ROOT, 'browser-pictures');
const PATIENCE_MS = 90_000;
/** Where to look: the whole site, a floor and a machine. */
const PLACES = [
  { name: 'site', hash: '' },
  { name: 'floor', hash: '#F2-2' },
  { name: 'machine', hash: '#WVG-03' },
];
/**
 * A picture has at least so many colours and no more than so much of one of them. It counts once the camera has come to
 * rest, and only if it then shows something else than the place before.
 */
const COLOURS = 60;
const ONE_COLOUR = 0.5;
const DIFFERENT = 25;
const AT_REST = 3;

/** Hides everything but the canvas, at once, so that labels and panels cannot pass for a picture. */
const ONLY_3D =
  '*:not(canvas):not(:has(canvas)) { visibility: hidden !important; transition: none !important; animation: none !important }';

const problems = [];
const server = await preview({ root: ROOT, logLevel: 'error', preview: { port: 4179, host: '127.0.0.1' } });
const browser = await chromium.launch({
  ...(process.env.BROWSER_PATH
    ? { executablePath: process.env.BROWSER_PATH }
    : { channel: process.platform === 'win32' ? 'msedge' : 'chrome' }),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

try {
  // Small, and without camera moves: drawing without a graphics card is slow.
  const context = await browser.newContext({
    viewport: { width: 800, height: 500 },
    locale: 'en-US',
    reducedMotion: 'reduce',
  });
  await context.addInitScript(() => localStorage.setItem('twin.quality', 'LOW'));
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`The page failed: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`The console says: ${m.text()}`));

  /** The picture, small: how many colours it has, how much of it is the commonest one, and its pixels. */
  const look = async () => {
    const png = await page.screenshot({ style: ONLY_3D });
    const seen = await page.evaluate(async (base64) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      // Without the bars at the top and the left.
      const [w, h] = [160, 100];
      const pen = new OffscreenCanvas(w, h).getContext('2d');
      pen.drawImage(image, 90, 60, image.width - 90, image.height - 60, 0, 0, w, h);
      const { data } = pen.getImageData(0, 0, w, h);
      const counts = new Map();
      const pixels = [];
      for (let i = 0; i < data.length; i += 4) {
        const colour = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
        counts.set(colour, (counts.get(colour) ?? 0) + 1);
        pixels.push(data[i], data[i + 1], data[i + 2]);
      }
      return { colours: counts.size, most: Math.max(...counts.values()) / (w * h), pixels };
    }, png.toString('base64'));
    return { png, ...seen };
  };
  const apart = (a, b) => a.reduce((sum, x, i) => sum + Math.abs(x - b[i]), 0) / a.length;
  const clock = () =>
    page.evaluate(() => document.querySelector('header')?.textContent?.match(/D\d+ \d\d:\d\d/)?.[0]);

  const address = server.resolvedUrls.local[0];
  await page.goto(address);
  await page.waitForSelector('[role=toolbar]', { timeout: PATIENCE_MS });
  // At five times the speed a simulated minute takes about three seconds.
  await page.getByRole('button', { name: '5×' }).click();
  const started = await clock();
  let before = null;
  mkdirSync(PICTURES, { recursive: true });
  for (const { name, hash } of PLACES) {
    if (hash) await page.goto(address + hash);
    let now = await look();
    let good = false;
    // A slow machine may take a while to draw it.
    for (const end = Date.now() + PATIENCE_MS; !good && Date.now() < end;) {
      await page.waitForTimeout(1000);
      const last = now;
      now = await look();
      now.moved = apart(now.pixels, last.pixels);
      now.change = before ? apart(now.pixels, before.pixels) : null;
      good =
        now.colours >= COLOURS &&
        now.most <= ONE_COLOUR &&
        now.moved <= AT_REST &&
        (now.change === null || now.change >= DIFFERENT);
    }
    writeFileSync(join(PICTURES, `${name}.png`), now.png);
    const what = `${now.colours} colours, ${Math.round(now.most * 100)} % of one, ${now.change?.toFixed(0) ?? '-'} apart from the place before, moved by ${now.moved.toFixed(1)}`;
    console.log(`${good ? 'ok  ' : 'FAIL'} ${name}: ${what}`);
    if (!good) problems.push(`There is no picture of the ${name}: ${what}`);
    before = now;
  }
  if (await page.locator('[role=alert]').count())
    problems.push(`The page warns: ${await page.locator('[role=alert]').first().textContent()}`);
  let ended = await clock();
  for (const end = Date.now() + 30_000; ended === started && Date.now() < end; ended = await clock())
    await page.waitForTimeout(500);
  console.log(`clock: ${started} to ${ended}`);
  if (!ended || started === ended) problems.push('The simulation does not run: its clock stands still.');
} catch (e) {
  problems.push(e instanceof Error ? e.message : String(e));
} finally {
  await browser.close();
  await server.close();
}

if (problems.length) {
  console.error(`\n${[...new Set(problems)].join('\n')}`);
  process.exit(1);
}
console.log('The 3D view works.');
