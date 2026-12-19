import { writeFileSync } from 'node:fs';
import { devices, webkit } from 'playwright';

const url = process.env.TEST_URL || 'https://legionorange.github.io/Reversi/';
const outputFile = 'browser-results-webkit-macos.json';
const result = {
  target: 'webkit-macos-iphone-13',
  startedAt: new Date().toISOString(),
  consoleMessages: [],
  pageErrors: [],
  requestFailures: [],
  httpErrors: [],
  stage: 'launching',
};

function saveResults() {
  result.updatedAt = new Date().toISOString();
  writeFileSync(outputFile, `${JSON.stringify({ url, result }, null, 2)}\n`);
}

const watchdog = setTimeout(() => {
  result.failed = true;
  result.runnerError = 'Watchdog timeout after 75 seconds';
  result.stage = 'watchdog-timeout';
  saveResults();
  process.exit(2);
}, 75000);

saveResults();
let browser;

try {
  browser = await webkit.launch({ headless: true, timeout: 30000 });
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);

  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      result.consoleMessages.push({ type: message.type(), text: message.text(), elapsedMs: Date.now() - Date.parse(result.startedAt) });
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

  result.stage = 'navigating';
  saveResults();
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  result.navigationStatus = response ? response.status() : null;
  result.finalUrl = page.url();
  await page.waitForTimeout(12000);

  result.stage = 'reading-dom';
  saveResults();
  result.title = await page.title();
  result.dom = await page.evaluate(() => {
    const root = document.querySelector('#root');
    const canvas = document.querySelector('canvas');
    const gl2 = canvas ? canvas.getContext('webgl2') : null;
    const gl1 = canvas ? canvas.getContext('webgl') : null;
    return {
      readyState: document.readyState,
      bodyText: document.body.innerText.trim().slice(0, 4000),
      rootExists: Boolean(root),
      rootChildElementCount: root ? root.childElementCount : -1,
      rootText: root ? root.textContent.trim().slice(0, 4000) : '',
      rootHtmlLength: root ? root.innerHTML.length : -1,
      rootDisplay: root ? getComputedStyle(root).display : '',
      rootVisibility: root ? getComputedStyle(root).visibility : '',
      rootBounds: root ? { width: root.getBoundingClientRect().width, height: root.getBoundingClientRect().height } : null,
      canvasCount: document.querySelectorAll('canvas').length,
      scripts: Array.from(document.scripts).map((script) => script.src).filter(Boolean),
      stylesheets: Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((link) => link.href),
      bodyBackground: getComputedStyle(document.body).backgroundColor,
      webglSupported: Boolean(gl1 || gl2),
      webgl2Supported: Boolean(gl2),
      userAgent: navigator.userAgent,
      viewport: { width: window.innerWidth, height: window.innerHeight },
    };
  });

  result.stage = 'capturing-screenshot';
  saveResults();
  await page.screenshot({ path: 'browser-webkit-macos-iphone.png', fullPage: false, timeout: 20000 });
  result.screenshot = 'browser-webkit-macos-iphone.png';
  result.failed = Boolean(
    !result.navigationStatus ||
    result.navigationStatus >= 400 ||
    result.pageErrors.length ||
    result.consoleMessages.some((message) => message.type === 'error') ||
    result.requestFailures.length ||
    result.httpErrors.length ||
    !result.dom ||
    result.dom.rootChildElementCount === 0,
  );
} catch (error) {
  result.failed = true;
  result.runnerError = error.stack || error.message;
} finally {
  saveResults();
  if (browser) {
    try {
      await browser.close();
    } catch (error) {
      result.failed = true;
      result.closeError = error.stack || error.message;
    }
  }
  result.stage = 'complete';
  saveResults();
  clearTimeout(watchdog);
}

console.log(JSON.stringify({ url, result }, null, 2));
if (result.failed !== false) process.exitCode = 1;
