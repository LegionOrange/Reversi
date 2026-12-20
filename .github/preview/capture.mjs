import { writeFileSync } from 'node:fs';
import { chromium, devices, webkit } from 'playwright';

const url = process.env.TEST_URL || 'http://127.0.0.1:4173/Reversi/';
const outputFile = process.env.RESULT_FILE || 'preview-results.json';
const results = [];
const saveResults = () => writeFileSync(outputFile, `${JSON.stringify({
  url,
  updatedAt: new Date().toISOString(),
  note: 'Loopback CI only. WebKit is an emulated iPhone profile, not a physical device. Performance values from software or emulated rendering are diagnostics, not physical-device benchmarks.',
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

    const readGameState = () => page.evaluate(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      const canvas = document.querySelector('canvas');
      const header = document.querySelector('header');
      if (!root || !canvas) return null;
      let actions = {};
      let validMoves = [];
      try { actions = JSON.parse(canvas.dataset.consoleActions || '{}'); } catch {}
      try { validMoves = JSON.parse(canvas.dataset.validMoves || '[]'); } catch {}
      const rect = canvas.getBoundingClientRect();
      const expert = document.querySelector('[data-accessible-difficulty="expert"]');
      return {
        mode: root.getAttribute('data-mode'),
        difficulty: root.getAttribute('data-difficulty'),
        current: root.getAttribute('data-current'),
        moveNumber: Number(root.getAttribute('data-move-number')),
        lightScore: root.getAttribute('data-light-score'),
        darkScore: root.getAttribute('data-dark-score'),
        undoDisabled: root.getAttribute('data-can-undo') !== 'true',
        consoleMounted: root.getAttribute('data-console-mounted') === 'true',
        consoleKind: root.getAttribute('data-console-kind'),
        console3d: canvas.dataset.console3d === 'true',
        difficultyButtons: document.querySelectorAll('[data-accessible-difficulty]').length,
        expertPressed: expert ? expert.getAttribute('aria-pressed') === 'true' : false,
        headerDimmed: header ? header.classList.contains('game-header-dimmed') : null,
        headerOpacity: header ? Number(getComputedStyle(header).opacity) : null,
        center: actions.center || null,
        actions,
        validMoves,
        canvasBounds: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        viewport: { width: window.innerWidth, height: window.innerHeight },
      };
    });

    const clickNormalizedPoint = async (point, label) => {
      if (!point || !point.visible) throw new Error(`${label} is not visible in the 3D viewport`);
      const bounds = await page.locator('canvas').first().boundingBox();
      if (!bounds) throw new Error(`Canvas has no bounds for ${label}`);
      const x = bounds.x + point.x * bounds.width;
      const y = bounds.y + point.y * bounds.height;
      if (target.contextOptions.hasTouch) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
      return { x, y };
    };

    const clickConsoleAction = async (action) => {
      const point = await page.evaluate((actionName) => {
        const canvas = document.querySelector('canvas');
        if (!canvas) return null;
        try { return JSON.parse(canvas.dataset.consoleActions || '{}')[actionName] || null; } catch { return null; }
      }, action);
      return clickNormalizedPoint(point, `Console action ${action}`);
    };

    const clickValidMove = async () => {
      await page.waitForFunction(() => {
        const canvas = document.querySelector('canvas');
        if (!canvas) return false;
        try { return JSON.parse(canvas.dataset.validMoves || '[]').some((move) => move.visible); } catch { return false; }
      }, null, { timeout: 15000 });
      const move = await page.evaluate(() => {
        const canvas = document.querySelector('canvas');
        if (!canvas) return null;
        try { return JSON.parse(canvas.dataset.validMoves || '[]').find((item) => item.visible) || null; } catch { return null; }
      });
      if (!move) throw new Error('No projected valid move is available');
      const point = await clickNormalizedPoint(move, `Board move ${move.index}`);
      return { index: move.index, point };
    };

    const captureVariant = async (name, capture, label, value) => {
      mark(result, `capturing-variant-${name}`);
      const variantUrl = new URL(url);
      variantUrl.searchParams.set('debug', '1');
      variantUrl.searchParams.delete('perf');
      if (capture) variantUrl.searchParams.set('capture', capture);
      else variantUrl.searchParams.delete('capture');
      const variantResponse = await page.goto(variantUrl.toString(), { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForSelector('canvas', { timeout: 60000 });
      await page.waitForSelector('aside[aria-label="Materialdebugg"]', { timeout: 60000 });

      const slider = page.locator('label').filter({ hasText: label }).locator('input[type="range"]');
      await slider.evaluate((input, nextValue) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (!setter) throw new Error('Range value setter is unavailable');
        setter.call(input, String(nextValue));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }, value);
      const expectedOutput = value.toFixed(2);
      await page.waitForFunction(({ label: currentLabel, expected }) => {
        const current = Array.from(document.querySelectorAll('label'))
          .find((item) => item.textContent && item.textContent.includes(currentLabel));
        return current && current.querySelector('output') && current.querySelector('output').textContent === expected;
      }, { label, expected: expectedOutput }, { timeout: 10000 });

      await page.getByRole('button', { name: 'Dölj', exact: true }).click();
      await page.waitForSelector('aside[aria-label="Materialdebugg"]', { state: 'detached' });
      await page.waitForTimeout(8000);
      const record = {
        name,
        label,
        value,
        capture: capture || 'default',
        navigationStatus: variantResponse ? variantResponse.status() : null,
        finalUrl: page.url(),
        screenshot: `preview-${target.key}-variant-${name}.jpg`,
      };
      result.variants ||= [];
      result.variants.push(record);
      await page.screenshot({ path: record.screenshot, type: 'jpeg', quality: 94, fullPage: false, timeout: 30000, scale: 'css' });
      saveResults();
    };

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
      result.closeUpConsole = await readGameState();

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
      result.macroConsoleMounted = await page.locator('[data-testid="game-state"]').getAttribute('data-console-mounted');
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
      result.discConsoleMounted = await page.locator('[data-testid="game-state"]').getAttribute('data-console-mounted');
      result.discScreenshot = `preview-${target.key}-disc.jpg`;
      await page.screenshot({ path: result.discScreenshot, type: 'jpeg', quality: 94, fullPage: false, timeout: 30000, scale: 'css' });
    }

    // One variable per candidate keeps the visual comparison interpretable.
    await captureVariant('felt-normal', 'macro', 'Filt · normaler', 0.75);
    await captureVariant('disc-roughness', 'disc', 'Plast · roughness', 0.38);
    await captureVariant('disc-wear', 'disc', 'Plast · slitage', 1.35);
    await captureVariant('light-fill', null, 'Ljus · fyllnad', 1.35);
    await captureVariant('camera-distance', null, 'Kamera · avstånd', 0.9);

    mark(result, 'capturing-performance-reduced-motion');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const performanceUrl = new URL(url);
    performanceUrl.searchParams.set('perf', '1');
    const performanceResponse = await page.goto(performanceUrl.toString(), { waitUntil: 'domcontentloaded', timeout: 60000 });
    result.performanceNavigationStatus = performanceResponse ? performanceResponse.status() : null;
    result.performanceFinalUrl = page.url();
    await page.waitForSelector('[data-testid="performance-panel"]', { timeout: 60000 });
    await page.waitForFunction(() => {
      const panel = document.querySelector('[data-testid="performance-panel"]');
      return Number(panel ? panel.getAttribute('data-sample-count') : 0) >= 2;
    }, null, { timeout: 30000 });
    result.reducedMotion = await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    result.reducedMotionDom = await page.locator('[data-reduced-motion]').first().getAttribute('data-reduced-motion');
    result.performance = await page.locator('[data-testid="performance-panel"]').evaluate((panel) => {
      return JSON.parse(panel.getAttribute('data-performance') || 'null');
    });
    result.performanceScreenshot = `preview-${target.key}-performance.jpg`;
    await page.screenshot({ path: result.performanceScreenshot, type: 'jpeg', quality: 88, fullPage: false, timeout: 30000, scale: 'css' });

    mark(result, 'testing-console-gui');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const consoleResponse = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    result.consoleNavigationStatus = consoleResponse ? consoleResponse.status() : null;
    await page.waitForSelector('canvas', { timeout: 60000 });
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      const canvas = document.querySelector('canvas');
      if (!root || !canvas || root.getAttribute('data-console-mounted') !== 'true' || canvas.dataset.console3d !== 'true') return false;
      try {
        const actions = JSON.parse(canvas.dataset.consoleActions || '{}');
        return actions.center?.visible && ['undo', 'easy', 'normal', 'hard', 'expert'].every((action) => actions[action]?.visible);
      } catch { return false; }
    }, null, { timeout: 60000 });
    await page.waitForTimeout(2000);
    result.consoleGui = await readGameState();

    await clickConsoleAction('expert');
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      const expert = document.querySelector('[data-accessible-difficulty="expert"]');
      return root?.getAttribute('data-difficulty') === 'expert' && expert?.getAttribute('aria-pressed') === 'true';
    }, null, { timeout: 10000 });
    result.consoleGui.expertSelected = (await readGameState())?.difficulty === 'expert';
    result.consoleGui.expertPressed = (await readGameState())?.expertPressed === true;
    result.consoleScreenshot = `preview-${target.key}-console.jpg`;
    await page.screenshot({ path: result.consoleScreenshot, type: 'jpeg', quality: 94, fullPage: false, timeout: 30000, scale: 'css' });

    mark(result, 'playing-real-move');
    result.playedMove = await clickValidMove();
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      return root && Number(root.getAttribute('data-move-number')) >= 2 && root.getAttribute('data-current') === 'light';
    }, null, { timeout: 30000 });
    await page.waitForTimeout(1400);
    result.consoleActive = await readGameState();
    result.consoleActiveScreenshot = `preview-${target.key}-console-active.jpg`;
    await page.screenshot({ path: result.consoleActiveScreenshot, type: 'jpeg', quality: 94, fullPage: false, timeout: 30000, scale: 'css' });

    mark(result, 'undoing-through-console');
    await clickConsoleAction('undo');
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      return root?.getAttribute('data-move-number') === '0';
    }, null, { timeout: 10000 });
    await page.waitForTimeout(350);
    result.consoleUndo = await readGameState();
    saveResults();

    const variantsFailed = !result.variants || result.variants.length !== 5 || result.variants.some((variant) => {
      return !variant.navigationStatus || variant.navigationStatus >= 400;
    });
    const initial = result.consoleGui;
    const projectedActions = initial?.actions || {};
    const consoleFailed = !initial ||
      initial.mode !== 'cpu' || initial.difficulty !== 'normal' ||
      initial.lightScore !== '2' || initial.darkScore !== '2' ||
      initial.difficultyButtons !== 4 || initial.undoDisabled !== true ||
      initial.expertSelected !== true || initial.expertPressed !== true ||
      initial.consoleMounted !== true || initial.consoleKind !== '3d' || initial.console3d !== true ||
      !initial.center?.visible || Math.abs(initial.center.x - 0.5) > 0.02 || initial.center.y < 0.5 ||
      ['undo', 'easy', 'normal', 'hard', 'expert'].some((action) => !projectedActions[action]?.visible);
    const active = result.consoleActive;
    const undone = result.consoleUndo;
    const interactionFailed = !active || active.moveNumber < 2 || active.current !== 'light' ||
      active.difficulty !== 'expert' || active.lightScore !== '3' || active.darkScore !== '3' ||
      active.undoDisabled !== false || active.headerDimmed !== true ||
      Math.abs(active.headerOpacity - 0.42) > 0.02 || active.consoleMounted !== true ||
      !result.consoleActiveScreenshot || !undone || undone.moveNumber !== 0 || undone.current !== 'light' ||
      undone.difficulty !== 'expert' || undone.lightScore !== '2' || undone.darkScore !== '2' ||
      undone.undoDisabled !== true || undone.headerDimmed !== false || undone.headerOpacity < 0.99 ||
      undone.consoleMounted !== true;
    result.failed = Boolean(
      !result.navigationStatus || result.navigationStatus >= 400 ||
      variantsFailed || consoleFailed || interactionFailed ||
      !result.consoleNavigationStatus || result.consoleNavigationStatus >= 400 || !result.consoleScreenshot ||
      !result.performanceNavigationStatus || result.performanceNavigationStatus >= 400 ||
      result.reducedMotion !== true || result.reducedMotionDom !== 'true' ||
      !result.performance || result.performance.sampleCount < 2 ||
      (target.closeUp && (
        !result.macroNavigationStatus || result.macroNavigationStatus >= 400 ||
        !result.discNavigationStatus || result.discNavigationStatus >= 400 ||
        result.macroConsoleMounted !== 'false' || result.discConsoleMounted !== 'false'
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