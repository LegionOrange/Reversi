import { writeFileSync } from 'node:fs';
import { chromium, devices, webkit } from 'playwright';

const url = process.env.TEST_URL || 'https://legionorange.github.io/Reversi/';
const outputFile = process.env.RESULT_FILE || 'browser-results.json';
const results = [];

function saveResults() {
  writeFileSync(outputFile, `${JSON.stringify({ url, updatedAt: new Date().toISOString(), results }, null, 2)}\n`);
}

function mark(result, stage) {
  result.stage = stage;
  result.updatedAt = new Date().toISOString();
  saveResults();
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
  const targetStarted = Date.now();
  const result = {
    target: target.name,
    startedAt: new Date(targetStarted).toISOString(),
    consoleMessages: [],
    pageErrors: [],
    requestFailures: [],
    httpErrors: [],
  };
  results.push(result);
  mark(result, 'launching');
  let browser;

  try {
    browser = await target.browserType.launch({ headless: process.env.HEADED !== '1', timeout: 30000 });
    mark(result, 'creating-context');
    const context = await browser.newContext(target.contextOptions);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);

    if (target.key === 'webkit') {
      await page.addInitScript(() => {
        const originalGetContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          const context = originalGetContext.call(this, type, ...args);
          console.log(`[diag] getContext ${type} ${this.width}x${this.height}`);
          if (type === '2d' && context && this.width >= 1024 && !context.__diagWrapped) {
            context.__diagWrapped = true;
            for (const method of ['createImageData', 'putImageData', 'stroke', 'fillRect']) {
              const originalMethod = context[method];
              let count = 0;
              context[method] = function (...methodArgs) {
                count += 1;
                const verbose = count <= 2 || count % 10000 === 0;
                if (verbose) console.log(`[diag] 2d ${method} ${this.canvas.width}x${this.canvas.height} #${count} start`);
                const started = performance.now();
                const output = originalMethod.apply(this, methodArgs);
                const elapsed = Math.round(performance.now() - started);
                if (verbose || elapsed > 250) console.log(`[diag] 2d ${method} #${count} end ${elapsed}ms`);
                return output;
              };
            }
          }
          return context;
        };
        const uniformNames = new WeakMap();
        for (const name of ['WebGLRenderingContext', 'WebGL2RenderingContext']) {
          const prototype = window[name] && window[name].prototype;
          if (!prototype || Object.prototype.hasOwnProperty.call(prototype, '__diagWrapped')) continue;
          prototype.__diagWrapped = true;
          const originalShaderSource = prototype.shaderSource;
          if (originalShaderSource) {
            prototype.shaderSource = function (shader, source) {
              const features = ['PHYSICAL', 'STANDARD', 'CLEARCOAT', 'BUMPMAP', 'ENVMAP', 'SHADOWMAP', 'FOG', 'TONEMAPPING'].filter((feature) => source.includes(feature));
              shader.__diagFeatures = `${source.length}ch ${features.join('+')}`;
              console.log(`[diag] ${name}.shaderSource ${shader.__diagFeatures}`);
              return originalShaderSource.call(this, shader, source);
            };
          }
          for (const method of ['shaderSource', 'compileShader', 'getShaderParameter', 'linkProgram', 'getProgramParameter', 'getActiveUniform', 'getActiveAttrib', 'getUniformLocation', 'getAttribLocation', 'useProgram', 'getProgramInfoLog', 'getShaderInfoLog', 'texImage2D', 'generateMipmap', 'drawElements', 'drawArrays', 'readPixels', 'finish', 'flush', 'checkFramebufferStatus', 'getError', 'uniform1i', 'uniform1f', 'uniform2fv', 'uniform3fv', 'uniform4fv', 'uniformMatrix3fv', 'uniformMatrix4fv']) {
            if (method === 'shaderSource') continue;
            const originalMethod = prototype[method];
            if (!originalMethod) continue;
            let count = 0;
            prototype[method] = function (...args) {
              count += 1;
              const chatty = method.startsWith('uniform') || method.startsWith('getActive') || method.startsWith('getUniform') || method.startsWith('getAttrib');
              const verbose = chatty || count <= 12 || count % 100 === 0;
              const subject = method === 'getUniformLocation' ? ` ${String(args[1])}` : (method === 'getActiveUniform' || method === 'getActiveAttrib') ? ` index=${String(args[1])}` : '';
              const uniformSubject = method.startsWith('uniform') ? ` ${args[0] ? uniformNames.get(args[0]) || 'unknown' : 'null'}${method === 'uniform1i' || method === 'uniform1f' ? `=${String(args[1])}` : ''}` : '';
              const features = method === 'compileShader' && args[0] ? ` ${args[0].__diagFeatures || ''}` : '';
              if (verbose) console.log(`[diag] ${name}.${method} #${count}${subject}${uniformSubject}${features} start`);
              if (method.startsWith('uniform') && args[0] === null) {
                console.log(`[diag] ${name}.${method} #${count} null-location skipped`);
                return undefined;
              }
              const started = performance.now();
              const output = originalMethod.apply(this, args);
              if (method === 'getUniformLocation' && output) uniformNames.set(output, String(args[1]));
              const elapsed = Math.round(performance.now() - started);
              if ((verbose && !chatty) || elapsed > 250) console.log(`[diag] ${name}.${method} #${count} end ${elapsed}ms`);
              return output;
            };
          }
        }
        const originalRequestAnimationFrame = window.requestAnimationFrame.bind(window);
        let frame = 0;
        window.requestAnimationFrame = (callback) => originalRequestAnimationFrame((time) => {
          frame += 1;
          if (frame <= 10) console.log(`[diag] animation frame #${frame} start`);
          const started = performance.now();
          try {
            callback(time);
          } finally {
            const elapsed = Math.round(performance.now() - started);
            if (frame <= 10 || (elapsed > 250 && frame <= 30)) {
              console.log(`[diag] animation frame #${frame} end ${elapsed}ms`);
            }
          }
        });
      });
    }

    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning' || message.text().startsWith('[diag]')) {
        result.consoleMessages.push({ type: message.type(), text: message.text(), elapsedMs: Date.now() - targetStarted });
        if (result.consoleMessages.length > 450) {
          result.consoleMessages.splice(0, result.consoleMessages.length - 400);
          result.diagnosticMessagesTruncated = true;
        }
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
    try {
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      result.navigationStatus = response ? response.status() : null;
      result.finalUrl = page.url();
      await page.waitForTimeout(10000);
    } catch (error) {
      result.navigationError = error.stack || error.message;
    }

    mark(result, 'reading-dom');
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

    mark(result, 'capturing-screenshot');
    try {
      await page.screenshot({ path: `browser-${target.name}.png`, fullPage: false, timeout: 15000 });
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
    mark(result, 'closing');
  } catch (error) {
    result.failed = true;
    result.runnerError = error.stack || error.message;
    mark(result, 'error');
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
    mark(result, 'complete');
  }
}

saveResults();
if (results.some((result) => result.failed !== false)) process.exitCode = 1;
console.log(JSON.stringify({ url, results }, null, 2));
