import { devices, webkit } from 'playwright';

const url = process.env.PROBE_URL;
const screenshot = process.env.PROBE_SCREENSHOT;
if (!url) throw new Error('PROBE_URL is required');

const startedAt = Date.now();
const log = (stage, details) => {
  console.log(JSON.stringify({ stage, elapsedMs: Date.now() - startedAt, ...details }));
};
const consoleMessages = [];
const pageErrors = [];
let browser;
let failed = false;

try {
  log('launching', { url });
  browser = await webkit.launch({ headless: true, timeout: 15000 });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: devices['iPhone 13'].userAgent,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('console', (message) => {
    if (message.type() !== 'error' && message.type() !== 'warning') return;
    const entry = { type: message.type(), text: message.text(), elapsedMs: Date.now() - startedAt };
    consoleMessages.push(entry);
    log('console', entry);
  });
  page.on('pageerror', (error) => {
    pageErrors.push(error.stack || error.message);
    log('pageerror', { message: error.message });
  });
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
  log('navigated', { status: response?.status() ?? null });
  await page.waitForSelector('canvas', { timeout: 15000 });
  log('waiting-for-scene', {});
  await page.waitForFunction(
    () => document.querySelector('canvas')?.dataset.sceneReady === 'true',
    null,
    { timeout: 15000, polling: 100 },
  );
  log('scene-ready', {});
  if (screenshot) {
    await page.screenshot({ path: screenshot, fullPage: false, timeout: 15000, scale: 'css' });
    log('screenshot', { path: screenshot });
  }
  failed = pageErrors.length > 0 || consoleMessages.some((message) => message.type === 'error');
} catch (error) {
  failed = true;
  log('error', { message: error.stack || error.message });
} finally {
  if (browser) {
    try {
      await browser.close();
      log('closed', {});
    } catch (error) {
      failed = true;
      log('close-error', { message: error.stack || error.message });
    }
  }
}

log('result', { failed, consoleMessages, pageErrors });
if (failed) process.exitCode = 1;
