import { writeFileSync } from 'node:fs';
import { chromium, devices, webkit } from 'playwright';

const url = process.env.TEST_URL || 'https://legionorange.github.io/Reversi/';
const outputFile = process.env.RESULT_FILE || 'browser-results.json';
const results = [];

function saveResults() {
  writeFileSync(outputFile, `${JSON.stringify({ url, startedAt: new Date().toISOString(), results }, null, 2)}\n`);
}

const targets = [
  {
    key: 'chromium',
    name: 'chromium-desktop',
    browserType: chromium,
    contextOptions: { viewport: { width: 1280, height: 900 } },
  },
  {
    key: 'webkit',
    name: 'webkit-iphone-13',
    browserType: webkit,
    contextOptions: { ...devices['iPhone 13'] },
  },
];
const selected = new Set((process.env.BROWSERS || 'chromium,webkit').split(',').map((value) => value.trim()).filter(Boolean));
const selectedTargets = targets.filter((target) => selected.has(target.key));

saveResults();

for (const target of selectedTargets) {
  const result = {
    target: target.name,
    consoleMessages: [],
    pageErrors: [],
    requestFailures: [],
    httpErrors: [],
  };
  results.push(result);
  let browser;

  try {
    browser = await target.browserType.launch({ headless: true });
    const context = await browser.newContext(target.contextOptions);
    const page = await context.newPage();

    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') {
        result.consoleMessages.push({ type: message.type(), text: message.text() });
      }
    });
    page.on('pageerror', (error) => {
      result.pageErrors.push(error.stack || error.message);
    });
    page.on('requestfailed', (request) => {
      result.requestFailures.push({ url: request.url(), failure: request.failure() });
    });
    page.on('response', (response) => {
      if (response.status() >= 400) {
        result.httpErrors.push({ status: response.status(), url: response.url() });
      }
    });

    try {
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      result.navigationStatus = response ? response.status() : null;
      result.finalUrl = page.url();
      await page.waitForTimeout(10000);
    } catch (error) {
      result.navigationError = error.stack || error.message;
    }

    try {
      result.title = await page.title();
      result.dom = await page.evaluate(() => {
        const root = document.querySelector('#root');
        const canvas = document.createElement('canvas');
        const gl2 = canvas.getContext('webgl2');
        const gl1 = canvas.getContext('webgl');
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
    } catch (error) {
      result.domError = error.stack || error.message;
    }

    try {
      await page.screenshot({ path: `browser-${target.name}.png`, fullPage: false });
      result.screenshot = `browser-${target.name}.png`;
    } catch (error) {
      result.screenshotError = error.stack || error.message;
    }

    result.failed = Boolean(
      result.navigationError ||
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
    if (browser) await browser.close();
    saveResults();
  }
}

saveResults();
if (results.some((result) => result.failed)) process.exitCode = 1;
console.log(JSON.stringify({ url, results }, null, 2));
