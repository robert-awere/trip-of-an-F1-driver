import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

export async function serveDist() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      let file = path.join(root, 'dist', url.pathname === '/' ? 'index.html' : url.pathname);
      if (!file.startsWith(path.join(root, 'dist'))) throw new Error('Bad path');
      if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html' : 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404); res.end('Not found');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

export async function launchBrowser() {
  const executablePath = process.env.CHROME_PATH || undefined;
  return chromium.launch({
    executablePath,
    headless: true,
    args: [
      '--no-sandbox', '--enable-unsafe-webgpu', '--enable-unsafe-swiftshader',
      '--use-angle=vulkan', '--use-vulkan=swiftshader',
      '--enable-features=Vulkan', '--disable-vulkan-surface',
    ],
  });
}

export async function waitForRide(page) {
  await page.waitForFunction(() => window.__SCENE_READY__ === true || window.__APP_ERROR__, null, { timeout: 120000 });
  const error = await page.evaluate(() => window.__APP_ERROR__);
  if (error) throw new Error(error);
}
