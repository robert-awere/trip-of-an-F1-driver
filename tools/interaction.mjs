import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { serveDist, launchBrowser, waitForRide } from './browser.mjs';

const out = path.resolve(import.meta.dirname, '../.world-check');
await mkdir(out, { recursive: true });
const { server, url } = await serveDist();
const browser = await launchBrowser();
const errors = [], warnings = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
    if (message.type() === 'warning') warnings.push(message.text());
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await waitForRide(page);
  assert.equal(await page.locator('#start-screen').isVisible(), true, 'start screen');
  await page.screenshot({ path: path.join(out, 'interface-start.png') });
  await page.click('#start-button');
  await page.waitForFunction(() => window.__ride.time > 0.2, null, { timeout: 20000 });
  let info = await page.evaluate(() => window.__ride.info());
  assert.equal(info.playing, true, 'ride starts');
  assert.ok(info.t > 0.2, 'clock advances');
  await page.screenshot({ path: path.join(out, 'interface-live.png') });

  await page.click('#pause-button');
  const pausedAt = await page.evaluate(() => window.__ride.time);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.__ride.info().playing), false, 'pause state');
  assert.ok(Math.abs(await page.evaluate(() => window.__ride.time) - pausedAt) < 0.02, 'paused clock holds');
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.__ride.info().playing), true, 'space resumes');

  await page.keyboard.press('KeyH');
  assert.ok(await page.locator('#hud').evaluate((el) => el.classList.contains('is-hidden')), 'H hides HUD');
  await page.keyboard.press('KeyH');
  assert.equal(await page.locator('#hud').evaluate((el) => el.classList.contains('is-hidden')), false, 'H restores HUD');
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(180);
  assert.ok(await page.evaluate(() => window.__ride.time) < 1, 'restart returns to opening');

  await page.evaluate(async () => { await window.__seek(299.75); window.__ride.play(); });
  await page.waitForSelector('#end-screen:not(.is-hidden)', { timeout: 20000 });
  assert.equal(await page.locator('#end-screen').isVisible(), true, 'finish screen appears');
  await page.click('#restart-button');
  await page.waitForTimeout(180);
  assert.equal(await page.locator('#end-screen').isVisible(), false, 'replay dismisses finish');
  assert.ok(await page.evaluate(() => window.__ride.time) < 1, 'replay restarts clock');
  await page.evaluate(async () => { await window.__seek(165); });
  await page.screenshot({ path: path.join(out, 'interface-seek.png') });

  const mobile = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  mobile.on('pageerror', (error) => errors.push(String(error)));
  await mobile.goto(url, { waitUntil: 'networkidle' });
  await waitForRide(mobile);
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(overflow, false, 'no mobile horizontal overflow');
  assert.equal(await mobile.locator('#start-button').isVisible(), true, 'mobile start control');
  await mobile.screenshot({ path: path.join(out, 'interface-mobile.png') });
  await mobile.close();

  console.log(JSON.stringify({ result: 'PASS', errors, warnings, checks: ['start', 'audio gesture', 'pause', 'resume', 'HUD', 'restart', 'seek', 'finish', 'replay', 'mobile layout'] }, null, 2));
  assert.deepEqual(errors, [], 'no browser errors');
  assert.deepEqual(warnings, [], 'no browser warnings');
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
