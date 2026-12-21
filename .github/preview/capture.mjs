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

const settleFrames = async (page) => {
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined)));
  }));
};

const readPerfFrames = async (page) => {
  const raw = await page.locator('canvas').first().getAttribute('data-perf-frames');
  const value = Number(raw);
  if (raw === null || !Number.isInteger(value) || value < 0) {
    throw new Error(`Invalid performance frame counter: ${raw}`);
  }
  return value;
};

const measurePerfIdle = async (page, observationMs = 800, timeoutMs = 20000) => {
  const startedAt = Date.now();
  let previous = await readPerfFrames(page);
  let lastChangeAt = startedAt;
  let settled = false;

  // Wait for active introduction/camera motion to finish first. The actual
  // measurement is a fixed window, so intermittent frames cannot be hidden by
  // repeatedly moving the start of the observation window.
  while (Date.now() - startedAt <= timeoutMs) {
    await page.waitForTimeout(100);
    const current = await readPerfFrames(page);
    const now = Date.now();
    if (current !== previous) {
      previous = current;
      lastChangeAt = now;
    }
    if (now - lastChangeAt >= 300) {
      settled = true;
      break;
    }
  }
  if (!settled) {
    throw new Error(`WebGL rendering did not settle within ${timeoutMs} ms`);
  }

  const start = await readPerfFrames(page);
  const measurementStartedAt = Date.now();
  await page.waitForTimeout(observationMs);
  const end = await readPerfFrames(page);
  return {
    start,
    end,
    renderedFrames: end - start,
    observationMs: Date.now() - measurementStartedAt,
  };
};

const waitForSceneReady = async (page) => {
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.sceneReady === 'true', null, { timeout: 20000, polling: 100 });
  await settleFrames(page);
};

const consoleImageRegion = (state) => {
  if (!state?.center || !state.canvasBounds) return null;
  const points = [state.center, ...['undo', 'reset', 'difficulty', 'brightness'].map((action) => state.actions?.[action])]
    .filter((point) => point?.visible);
  if (points.length < 5) return null;
  const bounds = state.canvasBounds;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const padX = bounds.width * 0.035;
  const padY = bounds.height * 0.025;
  return {
    left: Math.max(bounds.left, bounds.left + Math.min(...xs) * bounds.width - padX),
    top: Math.max(bounds.top, bounds.top + Math.min(...ys) * bounds.height - padY),
    right: Math.min(bounds.left + bounds.width, bounds.left + Math.max(...xs) * bounds.width + padX),
    bottom: Math.min(bounds.top + bounds.height, bounds.top + Math.max(...ys) * bounds.height + padY),
  };
};

const consolePopupImageRegion = (state) => {
  if (!state?.popupCenter || !state.canvasBounds) return null;
  const actionNames = state.popupKind === 'brightness'
    ? ['brightnessDim', 'brightnessNormal', 'brightnessBright', 'brightnessMax', 'closeBrightness']
    : ['easy', 'normal', 'hard', 'expert', 'closeDifficulty'];
  const points = [state.popupCenter, ...actionNames.map((action) => state.popupActions?.[action])]
    .filter((point) => point?.visible);
  if (points.length < 5) return null;
  const bounds = state.canvasBounds;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const padX = bounds.width * 0.025;
  const padY = bounds.height * 0.02;
  return {
    left: Math.max(bounds.left, bounds.left + Math.min(...xs) * bounds.width - padX),
    top: Math.max(bounds.top, bounds.top + Math.min(...ys) * bounds.height - padY),
    right: Math.min(bounds.left + bounds.width, bounds.left + Math.max(...xs) * bounds.width + padX),
    bottom: Math.min(bounds.top + bounds.height, bounds.top + Math.max(...ys) * bounds.height + padY),
  };
};

const measureConsoleImage = async (page, image, region) => {
  if (!region) return null;
  return page.evaluate(async ({ base64, area }) => {
    const source = new Image();
    source.src = `data:image/jpeg;base64,${base64}`;
    await source.decode();
    const canvas = document.createElement('canvas');
    canvas.width = source.naturalWidth;
    canvas.height = source.naturalHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not measure the console screenshot');
    context.drawImage(source, 0, 0);
    const left = Math.max(0, Math.floor(area.left));
    const top = Math.max(0, Math.floor(area.top));
    const right = Math.min(canvas.width, Math.ceil(area.right));
    const bottom = Math.min(canvas.height, Math.ceil(area.bottom));
    const pixels = context.getImageData(left, top, Math.max(0, right - left), Math.max(0, bottom - top)).data;
    let brightPixels = 0;
    let accentPixels = 0;
    let hash = 2166136261;
    for (let index = 0; index < pixels.length; index += 4) {
      const r = pixels[index];
      const g = pixels[index + 1];
      const b = pixels[index + 2];
      if (r > 145 && g > 145 && b > 145) brightPixels += 1;
      if (g > 110 && g > r * 1.25 && g > b * 1.05) accentPixels += 1;
      for (const value of [r, g, b]) {
        hash ^= value;
        hash = Math.imul(hash, 16777619);
      }
    }
    return { brightPixels, accentPixels, hash: (hash >>> 0).toString(16), width: right - left, height: bottom - top };
  }, { base64: image.toString('base64'), area: region });
};

const measureFullImage = async (page, image) => page.evaluate(async (base64) => {
  const source = new Image();
  source.src = `data:image/png;base64,${base64}`;
  await source.decode();
  const canvas = document.createElement('canvas');
  canvas.width = source.naturalWidth;
  canvas.height = source.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not measure the brightness screenshot');
  context.drawImage(source, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  let luma = 0;
  let hash = 2166136261;
  for (let index = 0; index < pixels.length; index += 4) {
    const r = pixels[index];
    const g = pixels[index + 1];
    const b = pixels[index + 2];
    luma += r * 0.2126 + g * 0.7152 + b * 0.0722;
    for (const value of [r, g, b]) {
      hash ^= value;
      hash = Math.imul(hash, 16777619);
    }
  }
  return {
    meanLuma: luma / (pixels.length / 4),
    hash: (hash >>> 0).toString(16),
    width: canvas.width,
    height: canvas.height,
  };
}, image.toString('base64'));

const captureTexture = async (page, kind, path) => {
  const texture = await page.evaluate((textureKind) => {
    const canvases = window.__reversiCaptureCanvases || [];
    const canvas = canvases.find((candidate) => candidate.dataset.reversiTexture === textureKind);
    if (!canvas) return { found: false, trackedCanvases: canvases.length };
    try {
      const context = canvas.getContext('2d');
      if (!context) return { found: true, context: false };
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let brightPixels = 0;
      let opaquePixels = 0;
      let semiTransparentPixels = 0;
      let transparentPixels = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        const alpha = pixels[index + 3];
        if (alpha > 0) opaquePixels += 1;
        if (alpha > 0 && alpha < 250) semiTransparentPixels += 1;
        if (alpha === 0) transparentPixels += 1;
        if (pixels[index] > 145 && pixels[index + 1] > 145 && pixels[index + 2] > 145) brightPixels += 1;
      }
      return {
        found: true,
        context: true,
        width: canvas.width,
        height: canvas.height,
        brightPixels,
        opaquePixels,
        semiTransparentPixels,
        transparentPixels,
        dataUrl: canvas.toDataURL('image/png'),
      };
    } catch (error) {
      return { found: true, error: String(error) };
    }
  }, kind);
  if (texture.dataUrl) {
    writeFileSync(path, Buffer.from(texture.dataUrl.split(',')[1], 'base64'));
    delete texture.dataUrl;
  }
  return texture;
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
      let popupActions = {};
      let validMoves = [];
      try { actions = JSON.parse(canvas.dataset.consoleActions || '{}'); } catch {}
      try { popupActions = JSON.parse(canvas.dataset.consolePopupActions || '{}'); } catch {}
      try { validMoves = JSON.parse(canvas.dataset.validMoves || '[]'); } catch {}
      const rect = canvas.getBoundingClientRect();
      const expert = document.querySelector('[data-accessible-difficulty="expert"]');
      const brightnessNormal = document.querySelector('[data-accessible-brightness="brightnessNormal"]');
      return {
        mode: root.getAttribute('data-mode'),
        difficulty: root.getAttribute('data-difficulty'),
        difficultyOpen: root.getAttribute('data-difficulty-open') === 'true',
        brightnessOpen: root.getAttribute('data-brightness-open') === 'true',
        roomBrightness: Number(root.getAttribute('data-room-brightness')),
        current: root.getAttribute('data-current'),
        moveNumber: Number(root.getAttribute('data-move-number')),
        lightScore: root.getAttribute('data-light-score'),
        darkScore: root.getAttribute('data-dark-score'),
        undoDisabled: root.getAttribute('data-can-undo') !== 'true',
        resetDisabled: root.getAttribute('data-can-reset') !== 'true',
        consoleMounted: root.getAttribute('data-console-mounted') === 'true',
        consoleKind: root.getAttribute('data-console-kind'),
        console3d: canvas.dataset.console3d === 'true',
        sceneReady: canvas.dataset.sceneReady === 'true',
        difficultyButtons: document.querySelectorAll('[data-accessible-difficulty]').length,
        brightnessButtons: document.querySelectorAll('[data-accessible-brightness]').length,
        expertPressed: expert ? expert.getAttribute('aria-pressed') === 'true' : false,
        brightnessNormalPressed: brightnessNormal ? brightnessNormal.getAttribute('aria-pressed') === 'true' : false,
        headerDimmed: header ? header.classList.contains('game-header-dimmed') : null,
        headerOpacity: header ? Number(getComputedStyle(header).opacity) : null,
        center: actions.center || null,
        actions,
        popupCenter: popupActions.center || null,
        popupActions,
        popupKind: canvas.dataset.consolePopupKind || null,
        validMoves,
        canvasBounds: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        viewport: { width: window.innerWidth, height: window.innerHeight },
      };
    });

    const waitForHeaderOpacity = async (dimmed) => {
      await page.waitForFunction((expectedDimmed) => {
        const header = document.querySelector('header');
        if (!header) return false;
        const opacity = Number(getComputedStyle(header).opacity);
        const actualDimmed = header.classList.contains('game-header-dimmed');
        return actualDimmed === expectedDimmed &&
          (expectedDimmed ? Math.abs(opacity - 0.42) <= 0.02 : opacity >= 0.99);
      }, dimmed, { timeout: 20000 });
    };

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

    const clickDifficultyAction = async (action) => {
      const point = await page.evaluate((actionName) => {
        const canvas = document.querySelector('canvas');
        if (!canvas) return null;
        try { return JSON.parse(canvas.dataset.consolePopupActions || '{}')[actionName] || null; } catch { return null; }
      }, action);
      return clickNormalizedPoint(point, `Difficulty action ${action}`);
    };

    const clickBrightnessAction = async (action) => {
      const point = await page.evaluate((actionName) => {
        const canvas = document.querySelector('canvas');
        if (!canvas) return null;
        try { return JSON.parse(canvas.dataset.consolePopupActions || '{}')[actionName] || null; } catch { return null; }
      }, action);
      return clickNormalizedPoint(point, `Brightness action ${action}`);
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
      await waitForSceneReady(page);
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
      }, { label, expected: expectedOutput }, { timeout: 60000 });

      // Debug variants only need the DOM handler. Avoid Playwright actionability
      // waits under SwiftShader; board and console checks still use real canvas clicks.
      await page.getByRole('button', { name: 'Dölj', exact: true }).evaluate((button) => button.click());
      await page.waitForSelector('aside[aria-label="Materialdebugg"]', { state: 'detached' });
      await settleFrames(page);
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
    await waitForSceneReady(page);

    mark(result, 'checking-pwa');
    await page.waitForFunction(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const registration = await navigator.serviceWorker.getRegistration();
      return registration?.active?.state === 'activated';
    }, null, { timeout: 20000 });
    result.pwa = await page.evaluate(async () => {
      const link = document.querySelector('link[rel="manifest"]');
      if (!link) return { manifest: null, serviceWorker: false };
      const manifestResponse = await fetch(link.href);
      const manifest = await manifestResponse.json();
      const iconStatuses = [];
      for (const icon of manifest.icons || []) {
        const response = await fetch(icon.src);
        iconStatuses.push({ src: icon.src, status: response.status });
      }
      const workerResponse = await fetch(new URL('sw.js', link.href));
      const workerSource = await workerResponse.text();
      const registration = await navigator.serviceWorker.getRegistration();
      return {
        manifest: link.getAttribute('href'),
        manifestStatus: manifestResponse.status,
        name: manifest.name,
        display: manifest.display,
        iconStatuses,
        serviceWorker: registration?.active?.state === 'activated',
        controller: Boolean(navigator.serviceWorker.controller),
        workerStatus: workerResponse.status,
        workerVersion: workerSource.match(/const VERSION = "([^"]+)"/)?.[1] || null,
        skipWaiting: workerSource.includes('self.skipWaiting()'),
      };
    });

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
      await waitForSceneReady(page);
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
      await waitForSceneReady(page);
      result.discConsoleMounted = await page.locator('[data-testid="game-state"]').getAttribute('data-console-mounted');
      result.discScreenshot = `preview-${target.key}-disc.jpg`;
      await page.screenshot({ path: result.discScreenshot, type: 'jpeg', quality: 94, fullPage: false, timeout: 30000, scale: 'css' });
    }

    // One variable per candidate keeps the visual comparison interpretable.
    await captureVariant('felt-bump', 'macro', 'Filt · bump', 0.75);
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
    await waitForSceneReady(page);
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

    // Demand mode must stop WebGL completely at idle, then wake for camera input.
    result.idlePerformance = await measurePerfIdle(page);
    const cameraBounds = await page.locator('canvas').first().boundingBox();
    if (!cameraBounds) throw new Error('Canvas has no bounds for the demand-camera check');
    const cameraStart = await readPerfFrames(page);
    await page.evaluate(({ x, y }) => {
      const canvas = document.querySelector('canvas');
      if (!canvas) throw new Error('Canvas disappeared before the demand-camera check');
      canvas.dispatchEvent(new WheelEvent('wheel', {
        deltaY: -500,
        clientX: x,
        clientY: y,
        bubbles: true,
        cancelable: true,
      }));
    }, { x: cameraBounds.x + cameraBounds.width / 2, y: cameraBounds.y + cameraBounds.height / 2 });
    await page.waitForFunction((start) => {
      const value = Number(document.querySelector('canvas')?.getAttribute('data-perf-frames'));
      return Number.isInteger(value) && value > start;
    }, cameraStart, { timeout: 15000 });
    const cameraEnd = await readPerfFrames(page);
    result.cameraWake = { start: cameraStart, end: cameraEnd, renderedFrames: cameraEnd - cameraStart };
    result.postCameraIdle = await measurePerfIdle(page);

    // Reduced motion is useful for deterministic captures, but it must not be
    // the only idle proof. Reload with normal motion, keep the pointer outside
    // the canvas, and wait for the introduction and camera damping to settle.
    mark(result, 'capturing-performance-normal-motion');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.mouse.move(0, 0);
    const normalMotionResponse = await page.goto(performanceUrl.toString(), { waitUntil: 'domcontentloaded', timeout: 60000 });
    result.normalMotionNavigationStatus = normalMotionResponse ? normalMotionResponse.status() : null;
    await waitForSceneReady(page);
    await page.waitForSelector('[data-testid="performance-panel"]', { timeout: 60000 });
    await page.waitForFunction(() => {
      const panel = document.querySelector('[data-testid="performance-panel"]');
      return Number(panel ? panel.getAttribute('data-sample-count') : 0) >= 2;
    }, null, { timeout: 30000 });
    result.normalMotionReducedMotion = await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    await page.mouse.move(0, 0);
    result.fullMotionIdle = await measurePerfIdle(page, 800, 30000);

    // Edge's idle case can leave the pointer over a valid move. Prove that
    // hover wakes demand rendering once, then settles to zero frames too.
    if (target.key === 'chromium-desktop') {
      const hoverMove = await page.evaluate(() => {
        const canvas = document.querySelector('canvas');
        if (!canvas) return null;
        try {
          return JSON.parse(canvas.dataset.validMoves || '[]').find((move) => move.visible) || null;
        } catch { return null; }
      });
      const hoverBounds = await page.locator('canvas').first().boundingBox();
      if (!hoverMove || !hoverBounds) throw new Error('No visible valid move for the hover-idle check');
      const hoverStart = await readPerfFrames(page);
      await page.mouse.move(
        hoverBounds.x + hoverMove.x * hoverBounds.width,
        hoverBounds.y + hoverMove.y * hoverBounds.height,
      );
      await page.waitForFunction((start) => {
        const value = Number(document.querySelector('canvas')?.getAttribute('data-perf-frames'));
        return Number.isInteger(value) && value > start;
      }, hoverStart, { timeout: 15000 });
      const hoverEnd = await readPerfFrames(page);
      result.hoverWake = {
        index: hoverMove.index,
        start: hoverStart,
        end: hoverEnd,
        renderedFrames: hoverEnd - hoverStart,
      };
      result.hoverIdle = await measurePerfIdle(page, 800, 30000);
      await page.mouse.move(0, 0);
    }

    mark(result, 'testing-console-gui');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      const originalCreateElement = document.createElement.bind(document);
      window.__reversiCaptureCanvases = [];
      document.createElement = (name, options) => {
        const element = originalCreateElement(name, options);
        if (String(name).toLowerCase() === 'canvas') window.__reversiCaptureCanvases.push(element);
        return element;
      };
    });
    const consoleResponse = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    result.consoleNavigationStatus = consoleResponse ? consoleResponse.status() : null;
    await page.waitForSelector('canvas', { timeout: 60000 });
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      const canvas = document.querySelector('canvas');
      if (!root || !canvas || root.getAttribute('data-console-mounted') !== 'true' ||
          canvas.dataset.console3d !== 'true' || canvas.dataset.sceneReady !== 'true') return false;
      try {
        const actions = JSON.parse(canvas.dataset.consoleActions || '{}');
        return actions.center?.visible && ['undo', 'reset', 'difficulty', 'brightness'].every((action) => actions[action]?.visible);
      } catch { return false; }
    }, null, { timeout: 60000 });
    await settleFrames(page);
    result.consoleTexture = await captureTexture(
      page,
      'table-console',
      `preview-${target.key}-console-texture.png`,
    );
    result.consoleGui = await readGameState();

    mark(result, 'opening-difficulty-popup');
    await clickConsoleAction('difficulty');
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      const canvas = document.querySelector('canvas');
      if (!root || !canvas || root.getAttribute('data-difficulty-open') !== 'true') return false;
      try {
        const actions = JSON.parse(canvas.dataset.consolePopupActions || '{}');
        return actions.center?.visible && ['easy', 'normal', 'hard', 'expert', 'closeDifficulty'].every((action) => actions[action]?.visible) &&
          document.querySelectorAll('[data-accessible-difficulty]').length === 4;
      } catch { return false; }
    }, null, { timeout: 60000 });
    await settleFrames(page);
    result.consolePopup = await readGameState();
    result.difficultyTexture = await captureTexture(
      page,
      'difficulty-popup',
      `preview-${target.key}-difficulty-texture.png`,
    );
    result.consolePopupScreenshot = `preview-${target.key}-console-difficulty.jpg`;
    const popupImage = await page.screenshot({ path: result.consolePopupScreenshot, type: 'jpeg', quality: 94, fullPage: false, timeout: 30000, scale: 'css' });
    result.consolePopupImagePixels = await measureConsoleImage(page, popupImage, consolePopupImageRegion(result.consolePopup));

    // Click a real, valid board move outside the popup. The click must be
    // swallowed by the modal console state, not close the popup or play behind it.
    result.consolePopupOutsideMove = await clickValidMove();
    await settleFrames(page);
    result.consolePopupOutside = await readGameState();

    await clickDifficultyAction('closeDifficulty');
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      return root?.getAttribute('data-difficulty-open') === 'false';
    }, null, { timeout: 60000 });
    result.consolePopupClosed = await readGameState();

    await clickConsoleAction('difficulty');
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      const canvas = document.querySelector('canvas');
      if (!root || !canvas || root.getAttribute('data-difficulty-open') !== 'true') return false;
      try {
        const actions = JSON.parse(canvas.dataset.consolePopupActions || '{}');
        return actions.closeDifficulty?.visible === true;
      } catch { return false; }
    }, null, { timeout: 60000 });
    await clickDifficultyAction('expert');
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      return root?.getAttribute('data-difficulty') === 'expert' && root?.getAttribute('data-difficulty-open') === 'false';
    }, null, { timeout: 60000 });
    result.consoleGui.expertSelected = (await readGameState())?.difficulty === 'expert';

    await clickConsoleAction('difficulty');
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      const expert = document.querySelector('[data-accessible-difficulty="expert"]');
      return root?.getAttribute('data-difficulty-open') === 'true' && expert?.getAttribute('aria-pressed') === 'true';
    }, null, { timeout: 60000 });
    result.consolePopupExpert = await readGameState();
    result.consoleGui.expertPressed = result.consolePopupExpert.expertPressed === true;
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('[data-testid="game-state"]')?.getAttribute('data-difficulty-open') === 'false');
    await settleFrames(page);

    mark(result, 'testing-room-brightness');
    result.brightnessNormalScreenshot = `preview-${target.key}-brightness-normal.png`;
    const brightnessNormalImage = await page.screenshot({ path: result.brightnessNormalScreenshot, fullPage: false, timeout: 30000, scale: 'css' });
    result.brightnessNormalPixels = await measureFullImage(page, brightnessNormalImage);
    await clickConsoleAction('brightness');
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      const canvas = document.querySelector('canvas');
      if (!root || !canvas || root.getAttribute('data-brightness-open') !== 'true' ||
          root.getAttribute('data-difficulty-open') !== 'false' || canvas.dataset.consolePopupKind !== 'brightness') return false;
      try {
        const actions = JSON.parse(canvas.dataset.consolePopupActions || '{}');
        return actions.center?.visible && ['brightnessDim', 'brightnessNormal', 'brightnessBright', 'brightnessMax', 'closeBrightness']
          .every((action) => actions[action]?.visible) && document.querySelectorAll('[data-accessible-brightness]').length === 4;
      } catch { return false; }
    }, null, { timeout: 60000 });
    await settleFrames(page);
    result.consoleBrightnessPopup = await readGameState();
    result.brightnessTexture = await captureTexture(
      page,
      'brightness-popup',
      `preview-${target.key}-brightness-texture.png`,
    );
    result.consoleBrightnessScreenshot = `preview-${target.key}-console-brightness.jpg`;
    const brightnessPopupImage = await page.screenshot({ path: result.consoleBrightnessScreenshot, type: 'jpeg', quality: 94, fullPage: false, timeout: 30000, scale: 'css' });
    result.consoleBrightnessImagePixels = await measureConsoleImage(page, brightnessPopupImage, consolePopupImageRegion(result.consoleBrightnessPopup));

    await clickBrightnessAction('brightnessBright');
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      return root?.getAttribute('data-room-brightness') === '1.4' && root?.getAttribute('data-brightness-open') === 'false';
    }, null, { timeout: 60000 });
    await settleFrames(page);
    await page.waitForTimeout(150);
    result.consoleBrightnessBright = await readGameState();
    result.brightnessBrightScreenshot = `preview-${target.key}-brightness-bright.png`;
    const brightnessBrightImage = await page.screenshot({ path: result.brightnessBrightScreenshot, fullPage: false, timeout: 30000, scale: 'css' });
    result.brightnessBrightPixels = await measureFullImage(page, brightnessBrightImage);

    await clickConsoleAction('brightness');
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      const selected = document.querySelector('[data-accessible-brightness="brightnessBright"]');
      return root?.getAttribute('data-brightness-open') === 'true' && selected?.getAttribute('aria-pressed') === 'true';
    }, null, { timeout: 60000 });
    await clickBrightnessAction('brightnessNormal');
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      return root?.getAttribute('data-room-brightness') === '1' && root?.getAttribute('data-brightness-open') === 'false';
    }, null, { timeout: 60000 });
    await settleFrames(page);
    await page.waitForTimeout(150);
    result.consoleBrightnessReset = await readGameState();
    result.brightnessResetScreenshot = `preview-${target.key}-brightness-reset.png`;
    const brightnessResetImage = await page.screenshot({ path: result.brightnessResetScreenshot, fullPage: false, timeout: 30000, scale: 'css' });
    result.brightnessResetPixels = await measureFullImage(page, brightnessResetImage);

    result.consoleScreenshot = `preview-${target.key}-console.jpg`;
    const consoleImage = await page.screenshot({ path: result.consoleScreenshot, type: 'jpeg', quality: 94, fullPage: false, timeout: 30000, scale: 'css' });
    result.consoleImagePixels = await measureConsoleImage(page, consoleImage, consoleImageRegion(result.consoleGui));

    mark(result, 'playing-real-move');
    result.playedMove = await clickValidMove();
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      return root && Number(root.getAttribute('data-move-number')) >= 2 && root.getAttribute('data-current') === 'light';
    }, null, { timeout: 30000 });
    await page.waitForTimeout(1400);
    result.consoleActive = await readGameState();
    result.consoleActiveScreenshot = `preview-${target.key}-console-active.jpg`;
    const consoleActiveImage = await page.screenshot({ path: result.consoleActiveScreenshot, type: 'jpeg', quality: 94, fullPage: false, timeout: 30000, scale: 'css' });
    result.consoleActiveImagePixels = await measureConsoleImage(page, consoleActiveImage, consoleImageRegion(result.consoleActive));

    mark(result, 'undoing-through-console');
    await clickConsoleAction('undo');
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      return root?.getAttribute('data-move-number') === '0';
    }, null, { timeout: 60000 });
    // The state can update before the CSS opacity transition has finished,
    // especially on a loaded software-WebKit runner. Wait for the actual
    // computed style instead of weakening the opacity assertion.
    await waitForHeaderOpacity(false);
    result.consoleUndo = await readGameState();

    mark(result, 'resetting-through-console');
    result.resetSetupMove = await clickValidMove();
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      return root && Number(root.getAttribute('data-move-number')) >= 1;
    }, null, { timeout: 60000 });
    await clickConsoleAction('reset');
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      return root?.getAttribute('data-move-number') === '0';
    }, null, { timeout: 60000 });
    await waitForHeaderOpacity(false);
    await settleFrames(page);
    result.consoleReset = await readGameState();

    mark(result, 'testing-brightness-popup-idle');
    const brightnessPerfUrl = new URL(url);
    brightnessPerfUrl.searchParams.set('perf', '1');
    const brightnessPerfResponse = await page.goto(brightnessPerfUrl.toString(), { waitUntil: 'domcontentloaded', timeout: 60000 });
    result.brightnessPerformanceNavigationStatus = brightnessPerfResponse ? brightnessPerfResponse.status() : null;
    await page.waitForSelector('canvas', { timeout: 60000 });
    await page.waitForFunction(() => {
      const canvas = document.querySelector('canvas');
      if (!canvas || canvas.dataset.sceneReady !== 'true') return false;
      try {
        const actions = JSON.parse(canvas.dataset.consoleActions || '{}');
        return actions.brightness?.visible === true;
      } catch { return false; }
    }, null, { timeout: 60000 });
    await clickConsoleAction('brightness');
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-testid="game-state"]');
      const canvas = document.querySelector('canvas');
      return root?.getAttribute('data-brightness-open') === 'true' && canvas?.dataset.consolePopupKind === 'brightness';
    }, null, { timeout: 60000 });
    result.brightnessPopupIdle = await measurePerfIdle(page, 800, 30000);
    saveResults();

    const variantsFailed = !result.variants || result.variants.length !== 5 || result.variants.some((variant) => {
      return !variant.navigationStatus || variant.navigationStatus >= 400;
    });
    const initial = result.consoleGui;
    const popup = result.consolePopup;
    const popupExpert = result.consolePopupExpert;
    const projectedActions = initial?.actions || {};
    const projectedPopupActions = popup?.popupActions || {};
    const consoleFailed = !initial ||
      initial.mode !== 'cpu' || initial.difficulty !== 'normal' || initial.difficultyOpen !== false ||
      initial.brightnessOpen !== false || initial.roomBrightness !== 1 || initial.brightnessButtons !== 0 ||
      initial.lightScore !== '2' || initial.darkScore !== '2' ||
      initial.difficultyButtons !== 0 || initial.undoDisabled !== true || initial.resetDisabled !== false ||
      initial.expertSelected !== true || initial.expertPressed !== true ||
      initial.consoleMounted !== true || initial.consoleKind !== '3d' || initial.console3d !== true || initial.sceneReady !== true ||
      !initial.center?.visible || Math.abs(initial.center.x - 0.5) > 0.02 || initial.center.y < 0.5 ||
      ['undo', 'reset', 'difficulty', 'brightness'].some((action) => !projectedActions[action]?.visible) ||
      !popup || popup.difficultyOpen !== true || popup.difficulty !== 'normal' || popup.difficultyButtons !== 4 ||
      !popup.popupCenter?.visible ||
      ['easy', 'normal', 'hard', 'expert', 'closeDifficulty'].some((action) => !projectedPopupActions[action]?.visible) ||
      !popupExpert || popupExpert.difficultyOpen !== true || popupExpert.difficulty !== 'expert' || popupExpert.expertPressed !== true ||
      !result.consolePopupScreenshot;
    const popupDismissalFailed = result.consolePopupOutside?.difficultyOpen !== true ||
      result.consolePopupOutside?.moveNumber !== 0 || result.consolePopupClosed?.difficultyOpen !== false;
    const brightnessPopup = result.consoleBrightnessPopup;
    const brightnessNormal = result.brightnessNormalPixels;
    const brightnessBright = result.brightnessBrightPixels;
    const brightnessReset = result.brightnessResetPixels;
    const brightnessFailed = !brightnessPopup || brightnessPopup.brightnessOpen !== true ||
      brightnessPopup.difficultyOpen !== false || brightnessPopup.popupKind !== 'brightness' ||
      brightnessPopup.roomBrightness !== 1 || brightnessPopup.brightnessButtons !== 4 ||
      brightnessPopup.brightnessNormalPressed !== true || !brightnessPopup.popupCenter?.visible ||
      ['brightnessDim', 'brightnessNormal', 'brightnessBright', 'brightnessMax', 'closeBrightness']
        .some((action) => !brightnessPopup.popupActions?.[action]?.visible) ||
      !result.consoleBrightnessBright || result.consoleBrightnessBright.roomBrightness !== 1.4 ||
      result.consoleBrightnessBright.brightnessOpen !== false ||
      !result.consoleBrightnessReset || result.consoleBrightnessReset.roomBrightness !== 1 ||
      result.consoleBrightnessReset.brightnessOpen !== false ||
      !brightnessNormal || !brightnessBright || !brightnessReset ||
      brightnessNormal.hash === brightnessBright.hash ||
      brightnessBright.meanLuma <= brightnessNormal.meanLuma + Math.max(2, brightnessNormal.meanLuma * 0.04) ||
      Math.abs(brightnessReset.meanLuma - brightnessNormal.meanLuma) > Math.max(2, brightnessNormal.meanLuma * 0.05) ||
      !result.consoleBrightnessScreenshot || !result.consoleBrightnessImagePixels ||
      !(result.consoleBrightnessImagePixels.brightPixels > 50) || !(result.consoleBrightnessImagePixels.accentPixels > 15);
    const active = result.consoleActive;
    const undone = result.consoleUndo;
    const reset = result.consoleReset;
    const interactionFailed = !active || active.moveNumber < 2 || active.current !== 'light' ||
      active.difficulty !== 'expert' || active.difficultyOpen !== false || active.lightScore !== '3' || active.darkScore !== '3' ||
      active.undoDisabled !== false || active.headerDimmed !== true ||
      Math.abs(active.headerOpacity - 0.42) > 0.02 || active.consoleMounted !== true ||
      !result.consoleActiveScreenshot || !undone || undone.moveNumber !== 0 || undone.current !== 'light' ||
      undone.difficulty !== 'expert' || undone.lightScore !== '2' || undone.darkScore !== '2' ||
      undone.undoDisabled !== true || undone.headerDimmed !== false || undone.headerOpacity < 0.99 ||
      undone.consoleMounted !== true || !reset || reset.moveNumber !== 0 || reset.current !== 'light' ||
      reset.difficulty !== 'expert' || reset.lightScore !== '2' || reset.darkScore !== '2' ||
      reset.resetDisabled !== false || reset.headerDimmed !== false || reset.headerOpacity < 0.99 || reset.consoleMounted !== true;
    const popupTextureFailed = [result.difficultyTexture, result.brightnessTexture].some((texture) => {
      return texture?.found !== true || texture?.context !== true || !(texture?.brightPixels > 500) ||
        texture.opaquePixels !== texture.width * texture.height || texture.semiTransparentPixels !== 0 || texture.transparentPixels !== 0;
    });
    const textureFailed = result.consoleTexture?.found !== true || result.consoleTexture?.context !== true ||
      !(result.consoleTexture?.opaquePixels > 100000) || !(result.consoleTexture?.brightPixels > 500) || popupTextureFailed;
    const initialPixels = result.consoleImagePixels;
    const activePixels = result.consoleActiveImagePixels;
    const popupPixels = result.consolePopupImagePixels;
    const imageFailed = !initialPixels || !activePixels || !popupPixels ||
      !(initialPixels.brightPixels > 50) || !(initialPixels.accentPixels > 2) ||
      !(activePixels.brightPixels > 50) || !(activePixels.accentPixels > 2) ||
      !(popupPixels.brightPixels > 50) || !(popupPixels.accentPixels > 15) ||
      initialPixels.hash === activePixels.hash;
    const pwa = result.pwa;
    const pwaFailed = !pwa || pwa.manifest !== '/Reversi/manifest.webmanifest' || pwa.manifestStatus !== 200 ||
      pwa.display !== 'standalone' || pwa.serviceWorker !== true || pwa.workerStatus !== 200 ||
      !pwa.workerVersion || pwa.skipWaiting !== true || !pwa.iconStatuses || pwa.iconStatuses.length < 3 ||
      pwa.iconStatuses.some((icon) => icon.status !== 200);
    result.failed = Boolean(
      !result.navigationStatus || result.navigationStatus >= 400 ||
      variantsFailed || consoleFailed || popupDismissalFailed || brightnessFailed || interactionFailed || textureFailed || imageFailed || pwaFailed ||
      !result.consoleNavigationStatus || result.consoleNavigationStatus >= 400 || !result.consoleScreenshot ||
      !result.performanceNavigationStatus || result.performanceNavigationStatus >= 400 ||
      result.reducedMotion !== true || result.reducedMotionDom !== 'true' ||
      !result.performance || result.performance.sampleCount < 2 ||
      !result.normalMotionNavigationStatus || result.normalMotionNavigationStatus >= 400 ||
      result.normalMotionReducedMotion !== false ||
      !result.fullMotionIdle || result.fullMotionIdle.renderedFrames !== 0 ||
      !result.brightnessPerformanceNavigationStatus || result.brightnessPerformanceNavigationStatus >= 400 ||
      !result.brightnessPopupIdle || result.brightnessPopupIdle.renderedFrames !== 0 ||
      (target.key === 'chromium-desktop' && (
        !result.hoverWake || result.hoverWake.renderedFrames < 1 ||
        !result.hoverIdle || result.hoverIdle.renderedFrames !== 0
      )) ||
      !result.idlePerformance || result.idlePerformance.renderedFrames !== 0 ||
      !result.cameraWake || result.cameraWake.renderedFrames < 1 ||
      !result.postCameraIdle || result.postCameraIdle.renderedFrames !== 0 ||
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