import { writeFileSync } from 'node:fs';
import { chromium, devices, webkit } from 'playwright';

const url = process.env.TEST_URL || 'http://127.0.0.1:4173/Reversi/';
const outputFile = process.env.RESULT_FILE || 'preview-results.json';
const results = [];
const saveResults = () => writeFileSync(outputFile, `${JSON.stringify({
  url,
  updatedAt: new Date().toISOString(),
  note: 'Loopback CI only. The WebKit iPhone profile is not a physical iPhone or iOS 26 test.',
  results,
}, null, 2)}\n`);
const mark = (result, stage) => {
  result.stage = stage;
  result.updatedAt = new Date().toISOString();
  result.stageHistory ||= [];
  result.stageHistory.push({ stage, at: result.updatedAt });
  saveResults();
  console.log(`[${result.target}] ${stage}`);
};

const targets = [
  {
    key: 'chromium-desktop',
    browserType: chromium,
    contextOptions: { viewport: { width: 1280, height: 900 } },
    closeUp: true,
  },
  {
    key: 'webkit-portrait',
    browserType: webkit,
    contextOptions: {
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      userAgent: devices['iPhone 13'].userAgent,
    },
    closeUp: true,
  },
];
const selected = new Set((process.env.BROWSERS || 'chromium-desktop,webkit-portrait').split(',').map((value) => value.trim()).filter(Boolean));
saveResults();

for (const target of targets.filter((item) => selected.has(item.key))) {
  const started = Date.now();
  const result = {
    target: target.key,
    startedAt: new Date(started).toISOString(),
    consoleMessages: [],
    pageErrors: [],
    requestFailures: [],
    httpErrors: [],
  };
  results.push(result);
  mark(result, 'launching');
  let browser;

  try {
    browser = await target.browserType.launch({ headless: true, timeout: 30000 });
    mark(result, 'creating-context');
    const context = await browser.newContext(target.contextOptions);
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        result.consoleMessages.push({ type: message.type(), text: message.text(), elapsedMs: Date.now() - started });
        if (result.consoleMessages.length > 300) result.consoleMessages.splice(0, result.consoleMessages.length - 250);
        saveResults();
      }
    });
    page.on('pageerror', (error) => {
      result.pageErrors.push(error.stack || error.message);
      saveResults();
    });
    page.on('requestfailed', (request) => {
      result.requestFailures.push({ url: request.url(), failure: request.failure() });
      saveResults();
    });
    page.on('response', (response) => {
      if (response.status() >= 400) {
        result.httpErrors.push({ status: response.status(), url: response.url() });
        saveResults();
      }
    });

    mark(result, 'navigating');
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    result.navigationStatus = response ? response.status() : null;
    result.finalUrl = page.url();
    await page.waitForSelector('canvas', { timeout: 60000 });
    mark(result, 'waiting-for-first-frame');
    await page.waitForTimeout(20000);

    // Screenshot first: a busy WebKit main thread must not erase the visual evidence.
    mark(result, 'capturing-default-before-dom');
    result.defaultScreenshot = `preview-${target.key}-default.png`;
    await page.screenshot({ path: result.defaultScreenshot, fullPage: false, timeout: 30000, scale: 'css' });

    mark(result, 'reading-dom');
    result.dom = await page.evaluate(() => {
      const root = document.querySelector('#root');
      const canvases = Array.from(document.querySelectorAll('canvas'));
      const gl = canvases[0] ? (canvases[0].getContext('webgl2') || canvases[0].getContext('webgl')) : null;
      const debug = gl && gl.getExtension('WEBGL_debug_renderer_info');
      return {
        title: document.title,
        bodyText: document.body.innerText.trim().slice(0, 3000),
        rootChildElementCount: root ? root.childElementCount : -1,
        rootText: root ? root.textContent.trim().slice(0, 3000) : '',
        canvasCount: canvases.length,
        canvasBounds: canvases[0] ? {
          width: canvases[0].getBoundingClientRect().width,
          height: canvases[0].getBoundingClientRect().height,
        } : null,
        webglSupported: Boolean(gl),
        renderer: debug && gl ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null,
        userAgent: navigator.userAgent,
        viewport: { width: window.innerWidth, height: window.innerHeight },
      };
    });

    if (target.closeUp) {
      mark(result, 'capturing-close-up');
      const bounds = await page.locator('canvas').first().boundingBox();
      if (!bounds) throw new Error('Canvas has no bounds for close-up capture');
      const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      for (let index = 0; index < 12; index += 1) {
        // Synthetic WheelEvents work in mobile WebKit too; mouse.wheel does not.
        await page.evaluate(({ x, y }) => {
          const canvas = document.querySelector('canvas');
          if (!canvas) throw new Error('Canvas disappeared before close-up capture');
          canvas.dispatchEvent(new WheelEvent('wheel', {
            deltaY: -500,
            clientX: x,
            clientY: y,
            bubbles: true,
            cancelable: true,
          }));
        }, point);
        await page.waitForTimeout(350);
      }
      await page.waitForTimeout(2000);
      result.closeUpScreenshot = `preview-${target.key}-close.jpg`;
      await page.screenshot({ path: result.closeUpScreenshot, type: 'jpeg', quality: 88, fullPage: false, timeout: 30000, scale: 'css' });

      mark(result, 'capturing-macro');
      // Use an explicit query-only pose instead of pretending that the
      // ordinary camera's minDistance is a fiber-scale macro lens.
      const macroUrl = new URL(url);
      macroUrl.searchParams.set('capture', 'macro');
      const macroResponse = await page.goto(macroUrl.toString(), { waitUntil: 'domcontentloaded', timeout: 60000 });
      result.macroNavigationStatus = macroResponse ? macroResponse.status() : null;
      result.macroFinalUrl = page.url();
      await page.waitForSelector('canvas', { timeout: 60000 });
      await page.waitForTimeout(15000);
      result.macroScreenshot = `preview-${target.key}-macro.jpg`;
      await page.screenshot({ path: result.macroScreenshot, type: 'jpeg', quality: 94, fullPage: false, timeout: 30000, scale: 'css' });

      mark(result, 'capturing-disc-macro');
      const discUrl = new URL(url);
      discUrl.searchParams.set('capture', 'disc');
      const discResponse = await page.goto(discUrl.toString(), { waitUntil: 'domcontentloaded', timeout: 60000 });
      result.discNavigationStatus = discResponse ? discResponse.status() : null;
      result.discFinalUrl = page.url();
      await page.waitForSelector('canvas', { timeout: 60000 });
      await page.waitForTimeout(15000);
      result.discScreenshot = `preview-${target.key}-disc.jpg`;
      await page.screenshot({ path: result.discScreenshot, type: 'jpeg', quality: 94, fullPage: false, timeout: 30000, scale: 'css' });
    }

    result.failed = Boolean(
      !result.navigationStatus || result.navigationStatus >= 400 ||
      (target.closeUp && (
        !result.macroNavigationStatus || result.macroNavigationStatus >= 400 ||
        !result.discNavigationStatus || result.discNavigationStatus >= 400
      )) ||
      result.pageErrors.length || result.requestFailures.length || result.httpErrors.length ||
      result.consoleMessages.some((message) => message.type === 'error') ||
      !result.dom || result.dom.rootChildElementCount === 0 || result.dom.canvasCount === 0 || !result.dom.webglSupported,
    );
    mark(result, 'closing');
  } catch (error) {
    result.failed = true;
    result.runnerError = error.stack || error.message;
    mark(result, 'error');
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch (error) {
        result.failed = true;
        result.closeError = error.stack || error.message;
      }
    }
    mark(result, result.failed ? 'failed' : 'complete');
  }
}

saveResults();
if (results.length === 0 || results.some((result) => result.failed !== false)) process.exitCode = 1;
console.log(JSON.stringify({ url, results }, null, 2));