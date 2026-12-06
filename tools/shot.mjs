import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { serveDist, launchBrowser, waitForRide } from './browser.mjs';

const time = Number(process.argv.find((arg) => /^\d/.test(arg)) || 0);
const out = path.resolve(import.meta.dirname, '../.world-check');
await mkdir(out, { recursive: true });
const { server, url } = await serveDist();
const browser = await launchBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => console.error(error));
  await page.goto(`${url}/?capture=1&t=${time}`, { waitUntil: 'networkidle' });
  await waitForRide(page);
  const file = path.join(out, `shot-${time}.png`);
  await page.screenshot({ path: file });
  console.log(file);
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
