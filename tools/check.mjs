import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { serveDist, launchBrowser, waitForRide } from './browser.mjs';

const out = path.resolve(import.meta.dirname, '../.world-check');
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const { server, url } = await serveDist();
const browser = await launchBrowser();
const errors = [], warnings = [], missing = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
    if (message.type() === 'warning') warnings.push(message.text());
  });
  page.on('response', (response) => { if (response.status() === 404) missing.push(response.url()); });
  await page.goto(`${url}/?capture=1&t=0`, { waitUntil: 'networkidle' });
  await waitForRide(page);
  for (const time of [0, 55, 110, 165, 225, 299]) {
    await page.evaluate(async (t) => {
      await window.__seek(t);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, time);
    const file = path.join(out, `ride-${String(time).padStart(3, '0')}.png`);
    await page.screenshot({ path: file });
    console.log(`captured ${time}s -> ${file}`);
  }
  const stats = await page.evaluate(() => window.__ride.stats());
  console.log(JSON.stringify({ stats, errors, warnings, missing, screenshots: out }, null, 2));
  if (errors.length || missing.length) process.exitCode = 1;
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
