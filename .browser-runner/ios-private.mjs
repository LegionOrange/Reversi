import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { request as httpRequest } from 'node:http';

const udid = process.env.DEVICE_UDID;
const targetUrl = process.env.TEST_URL || 'https://legionorange.github.io/Reversi/?ios-private=1';
const server = 'http://127.0.0.1:4723';
const elementKey = 'element-6066-11e4-a52e-4f735466cecf';
const result = {
  target: 'ios-26-mobile-safari-private',
  udid,
  targetUrl,
  startedAt: new Date().toISOString(),
  stage: 'starting',
  failed: null,
  stages: [],
};
let sessionId = null;

function save() {
  result.updatedAt = new Date().toISOString();
  writeFileSync('ios-private-result.json', `${JSON.stringify(result, null, 2)}\n`);
}

function captureAppiumLog() {
  try {
    const log = readFileSync('ios-private-appium-full.txt', 'utf8');
    writeFileSync('ios-private-appium.txt', log.split('\n').slice(-500).join('\n'));
  } catch (error) {
    result.appiumLogError = error.message;
  }
}

function publish(label) {
  if (process.env.PUBLISH_DIAGNOSTICS !== '1') return;
  captureAppiumLog();
  save();
  try {
    execFileSync('/tmp/reversi-publish-ios-private.sh', [`Stage: ${label}`], { stdio: 'inherit' });
  } catch (error) {
    result.publishErrors ||= [];
    result.publishErrors.push(error.message);
    save();
  }
}

function stage(name, data = {}) {
  result.stage = name;
  result.stages.push({ name, at: new Date().toISOString(), ...data });
  save();
  publish(name);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const watchdog = setTimeout(() => {
  result.failed = true;
  result.runnerError = 'Watchdog timeout after 20 minutes';
  result.stage = 'watchdog-timeout';
  save();
  publish('watchdog-timeout');
  process.exit(2);
}, 1200000);

async function request(method, path, body, timeout = 60000) {
  // Node's global fetch/undici has a separate headers timeout of about five
  // minutes. The first XCUITest session can legitimately take longer while
  // Xcode builds WebDriverAgent, so use node:http with one explicit timeout.
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      callback(value);
    };
    const req = httpRequest(`${server}${path}`, {
      method,
      headers: payload === null ? {} : {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(payload),
      },
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('error', (error) => finish(reject, error));
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let payload;
        try {
          payload = text ? JSON.parse(text) : {};
        } catch {
          finish(reject, new Error(`${method} ${path} returned HTTP ${response.statusCode}: ${text.slice(0, 1000)}`));
          return;
        }
        if ((response.statusCode || 500) >= 400 || payload?.value?.error) {
          const value = payload?.value || payload;
          finish(reject, new Error(`${method} ${path} failed: ${value?.error || response.statusCode} ${value?.message || text.slice(0, 1000)}`));
          return;
        }
        finish(resolve, payload?.value ?? payload);
      });
    });
    const timer = setTimeout(() => {
      req.destroy(new Error(`${method} ${path} timed out after ${timeout} ms`));
    }, timeout);
    req.on('error', (error) => finish(reject, error));
    if (payload !== null) req.write(payload);
    req.end();
  });
}

async function session(method, path, body, timeout) {
  if (!sessionId) throw new Error('No WebDriver session');
  return request(method, `/session/${sessionId}${path}`, body, timeout);
}

async function waitForServer() {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    try {
      const status = await request('GET', '/status', undefined, 3000);
      if (status?.ready) return status;
    } catch {}
    await sleep(2000);
  }
  throw new Error('Appium did not become ready');
}

function idOf(element) {
  return element?.[elementKey] || element?.ELEMENT;
}

async function describe(element) {
  const id = idOf(element);
  const [label, name, rect, displayed] = await Promise.all([
    session('GET', `/element/${id}/attribute/label`).catch(() => ''),
    session('GET', `/element/${id}/name`).catch(() => ''),
    session('GET', `/element/${id}/rect`).catch(() => null),
    session('GET', `/element/${id}/displayed`).catch(() => false),
  ]);
  return { id, label: label || '', name: name || '', rect, displayed: Boolean(displayed) };
}

async function findElements(using, value, label) {
  const elements = await session('POST', '/elements', { using, value });
  const described = [];
  for (const element of (elements || []).slice(0, 80)) {
    try {
      described.push(await describe(element));
    } catch (error) {
      described.push({ error: error.message });
    }
  }
  result[label] = described;
  save();
  return described;
}

async function buttons(label) {
  return findElements('class name', 'XCUIElementTypeButton', label);
}

async function textFields(label) {
  return findElements('class name', 'XCUIElementTypeTextField', label);
}

async function tapElement(element) {
  const id = idOf(element) || element.id;
  try {
    await session('POST', `/element/${id}/click`, {});
    return;
  } catch (clickError) {
    const rect = element.rect;
    if (!rect) throw clickError;
    const x = Math.round(rect.x + rect.width / 2);
    const y = Math.round(rect.y + rect.height / 2);
    await session('POST', '/actions', {
      actions: [{
        type: 'pointer',
        id: 'finger',
        parameters: { pointerType: 'touch' },
        actions: [
          { type: 'pointerMove', duration: 0, origin: 'viewport', x, y },
          { type: 'pointerDown', button: 0 },
          { type: 'pointerUp', button: 0 },
        ],
      }],
    });
    await session('DELETE', '/actions');
  }
}

async function screenshot(name) {
  const base64 = await session('GET', '/screenshot');
  writeFileSync(name, Buffer.from(base64, 'base64'));
  result.screenshots ||= [];
  result.screenshots.push(name);
  save();
}

async function optionalScreenshot(name) {
  try {
    await screenshot(name);
  } catch (error) {
    result.screenshotErrors ||= {};
    result.screenshotErrors[name] = error.message;
    save();
  }
}

async function source(name) {
  const xml = await session('GET', '/source');
  writeFileSync(name, typeof xml === 'string' ? xml : JSON.stringify(xml, null, 2));
}

async function readDom(label) {
  const script = `return (() => {
    const root = document.querySelector('#root');
    const canvas = document.querySelector('canvas');
    let webgl = null;
    if (canvas) {
      webgl = {
        webgl2: Boolean(canvas.getContext('webgl2')),
        webgl1: Boolean(canvas.getContext('webgl')),
      };
    }
    return {
      href: location.href,
      title: document.title,
      readyState: document.readyState,
      bodyText: document.body ? document.body.innerText.trim().slice(0, 4000) : '',
      rootExists: Boolean(root),
      rootChildElementCount: root ? root.childElementCount : -1,
      rootText: root ? root.textContent.trim().slice(0, 4000) : '',
      rootHtmlLength: root ? root.innerHTML.length : -1,
      canvasCount: document.querySelectorAll('canvas').length,
      webgl,
      scripts: Array.from(document.scripts).map((entry) => entry.src).filter(Boolean),
      resources: performance.getEntriesByType('resource').map((entry) => ({
        name: entry.name,
        duration: Math.round(entry.duration),
        transferSize: entry.transferSize,
      })),
      userAgent: navigator.userAgent,
      viewport: { width: innerWidth, height: innerHeight },
    };
  })()`;
  const dom = await session('POST', '/execute/sync', { script, args: [] }, 60000);
  writeFileSync(`ios-private-dom-${label}.json`, `${JSON.stringify(dom, null, 2)}\n`);
  result[`dom${label}`] = dom;
  save();
  return dom;
}

async function collectBrowserLogs() {
  if (!sessionId) return;
  try {
    result.logTypes = await session('GET', '/log/types', undefined, 30000);
  } catch (error) {
    result.logTypesError = error.message;
  }
  for (const type of ['safariConsole', 'safariNetwork']) {
    try {
      const entries = await session('POST', '/log', { type }, 30000);
      const filename = `ios-private-log-${type}.json`;
      writeFileSync(filename, `${JSON.stringify(entries, null, 2)}\n`);
      result.logCounts ||= {};
      result.logCounts[type] = Array.isArray(entries) ? entries.length : 1;
      result.logFiles ||= [];
      result.logFiles.push(filename);
    } catch (error) {
      result.logErrors ||= {};
      result.logErrors[type] = error.message;
    }
  }
  save();
}

async function run() {
  if (!udid) throw new Error('DEVICE_UDID is required');
  save();
  stage('waiting-for-appium');
  result.appiumStatus = await waitForServer();

  stage('creating-native-safari-session');
  const created = await request('POST', '/session', {
    capabilities: {
      alwaysMatch: {
        platformName: 'iOS',
        'appium:automationName': 'XCUITest',
        'appium:deviceName': 'iPhone 17 Pro',
        'appium:platformVersion': '26.2',
        'appium:udid': udid,
        'appium:bundleId': 'com.apple.mobilesafari',
        'appium:noReset': true,
        'appium:newCommandTimeout': 180,
        'appium:isHeadless': true,
        'appium:simulatorStartupTimeout': 300000,
        'appium:wdaLaunchTimeout': 240000,
        'appium:showXcodeLog': true,
        'appium:showSafariConsoleLog': true,
        'appium:showSafariNetworkLog': true,
        'appium:webviewConnectTimeout': 60000,
        'appium:nativeWebTap': true,
        'appium:wdaBindingIP': '127.0.0.1',
      },
      firstMatch: [{}],
    },
  }, 900000);
  sessionId = created.sessionId;
  result.capabilities = created.capabilities;
  stage('native-safari-session-created');

  await session('POST', '/context', { name: 'NATIVE_APP' });
  await session('POST', '/timeouts', { implicit: 0, pageLoad: 60000, script: 60000 });
  result.windowRect = await session('GET', '/window/rect');
  await screenshot('ios-private-00-start.png');
  await source('ios-private-00-start.xml');
  stage('initial-safari-captured');

  const closeCandidates = await findElements(
    '-ios predicate string',
    "label IN {'Close', 'Stäng', 'Dismiss'}",
    'closeCandidates',
  );
  const close = closeCandidates.find((entry) => entry.displayed && entry.rect);
  if (close) {
    await tapElement(close);
    await sleep(800);
    result.dismissedOverlay = close.label;
  }

  const initialButtons = await buttons('initialButtons');
  const width = result.windowRect?.width || 402;
  const height = result.windowRect?.height || 874;
  const visibleButtons = initialButtons.filter((entry) => entry.displayed && entry.rect);
  const bottomButtons = visibleButtons.filter((entry) => entry.rect.y > height * 0.70);
  const labeledMore = [...bottomButtons, ...visibleButtons].find((entry) =>
    /^(more|more options|ellipsis|mer)$/i.test(entry.label.trim()),
  );
  const rightmostBottom = bottomButtons
    .filter((entry) => entry.rect.x > width * 0.60)
    .sort((a, b) => b.rect.x - a.rect.x)[0];
  const more = labeledMore || rightmostBottom;
  if (!more) throw new Error('Could not locate Safari More button');
  result.moreButton = more;
  stage('opening-safari-more-menu', { label: more.label, rect: more.rect });
  await tapElement(more);
  await sleep(1500);
  await screenshot('ios-private-01-more-menu.png');
  await source('ios-private-01-more-menu.xml');

  const privateCandidates = await findElements(
    '-ios predicate string',
    "label CONTAINS[c] 'private'",
    'privateCandidates',
  );
  const privateItem = privateCandidates.find((entry) =>
    entry.displayed && /new private tab/i.test(entry.label),
  ) || privateCandidates.find((entry) => entry.displayed && /^private$/i.test(entry.label.trim()));
  if (!privateItem) throw new Error('Could not locate New Private Tab');
  result.privateItem = privateItem;
  stage('opening-private-tab', { label: privateItem.label });
  await tapElement(privateItem);
  await sleep(2500);
  await screenshot('ios-private-02-private-start.png');
  await source('ios-private-02-private-start.xml');
  await session('POST', '/context', { name: 'NATIVE_APP' });

  const privateButtons = await buttons('privateStartButtons');
  const notNow = privateButtons.find((entry) =>
    entry.displayed && /^(not now|inte nu|senare)$/i.test(entry.label.trim()),
  );
  if (notNow) {
    result.dismissedLockedPrivatePrompt = notNow.label;
    await tapElement(notNow);
    await sleep(1200);
  }

  const largestVisibleField = (entries) => entries
    .filter((entry) => entry.displayed && entry.rect)
    .sort((a, b) => b.rect.width - a.rect.width)[0];
  let fields = await textFields('addressFieldsBefore');
  let addressField = largestVisibleField(fields);
  if (!addressField) {
    const addressButton = privateButtons
      .filter((entry) => entry.displayed && entry.rect)
      .filter((entry) => entry.rect.width > width * 0.25)
      .filter((entry) => entry.rect.y > height * 0.72 || entry.rect.y < height * 0.22)
      .filter((entry) => !/more|reload|back|tabs|private|not now|locked|continue|edit|customize/i.test(entry.label))
      .sort((a, b) => b.rect.width - a.rect.width)[0];
    if (addressButton) {
      result.addressButton = addressButton;
      await tapElement(addressButton);
      await sleep(1200);
      fields = await textFields('addressFieldsAfterButton');
      addressField = largestVisibleField(fields);
    }
  }
  if (!addressField) throw new Error('Could not locate Safari address field');
  result.addressField = addressField;
  await tapElement(addressField);
  await sleep(1200);

  // iOS 26 can replace TabBarItemTitle with a new URL field when the address
  // bar opens. Always resolve the visible field again before typing into it.
  fields = await textFields('addressFieldsAfterFocus');
  addressField = largestVisibleField(fields) || addressField;
  result.addressFieldAfterFocus = addressField;
  stage('entering-live-url', { label: addressField.label, rect: addressField.rect });
  const text = `${targetUrl}\uE007`;
  try {
    await session('POST', `/element/${addressField.id}/value`, { text });
  } catch (error) {
    if (!/stale element reference/i.test(error.message)) throw error;
    fields = await textFields('addressFieldsAfterStaleReference');
    const retryField = largestVisibleField(fields);
    if (!retryField || retryField.id === addressField.id) throw error;
    result.addressFieldRetry = retryField;
    stage('retrying-live-url', { label: retryField.label, rect: retryField.rect });
    await session('POST', `/element/${retryField.id}/value`, { text });
  }
  stage('live-url-entered');
  await sleep(20000);
  await session('POST', '/context', { name: 'NATIVE_APP' });
  await screenshot('ios-private-20s.png');
  await source('ios-private-20s-native.xml');

  const contexts = await session('GET', '/contexts');
  result.contexts = contexts;
  const webContexts = (contexts || []).filter((name) => name !== 'NATIVE_APP');
  const contextInfo = [];
  for (const name of webContexts) {
    try {
      await session('POST', '/context', { name });
      const href = await session('GET', '/url');
      const title = await session('GET', '/title').catch(() => '');
      contextInfo.push({ name, href, title });
    } catch (error) {
      contextInfo.push({ name, error: error.message });
    }
  }
  result.contextInfo = contextInfo;
  save();
  let selected = contextInfo.find((entry) =>
    typeof entry.href === 'string' && entry.href.includes('legionorange.github.io/Reversi'),
  )?.name;
  if (!selected && webContexts.length === 1) selected = webContexts[0];
  if (!selected) throw new Error(`No Reversi web context found: ${JSON.stringify(contextInfo)}`);
  await session('POST', '/context', { name: selected });
  result.selectedContext = selected;
  const currentHref = await session('GET', '/url').catch(() => '');
  if (!String(currentHref).includes('legionorange.github.io/Reversi')) {
    await session('POST', '/url', { url: targetUrl });
    await sleep(15000);
  }

  stage('reading-private-dom-20s');
  const dom20 = await readDom('20s');
  await optionalScreenshot('ios-private-20s-web.png');
  await sleep(40000);
  stage('reading-private-dom-60s');
  const dom60 = await readDom('60s');
  await optionalScreenshot('ios-private-60s.png');

  await collectBrowserLogs();
  stage('browser-logs-collected');
  result.failed = Boolean(
    !dom20 ||
    !dom60 ||
    dom20.rootChildElementCount === 0 ||
    dom60.rootChildElementCount === 0 ||
    dom20.canvasCount === 0 ||
    dom60.canvasCount === 0,
  );
  stage('complete', { failed: result.failed });
}

try {
  await run();
} catch (error) {
  result.failed = true;
  result.runnerError = error.stack || error.message;
  if (error.cause) {
    result.runnerCause = {
      name: error.cause.name,
      message: error.cause.message,
      code: error.cause.code,
      errno: error.cause.errno,
      syscall: error.cause.syscall,
      address: error.cause.address,
      port: error.cause.port,
      stack: error.cause.stack,
    };
  }
  stage('error');
  try {
    await screenshot('ios-private-error.png');
  } catch {}
  try {
    await source('ios-private-error.xml');
  } catch {}
  await collectBrowserLogs();
  publish('error-browser-logs');
} finally {
  if (sessionId) {
    try {
      await request('DELETE', `/session/${sessionId}`, undefined, 30000);
    } catch (error) {
      result.cleanupError = error.message;
    }
  }
  save();
}

clearTimeout(watchdog);
console.log(JSON.stringify(result, null, 2));
if (result.failed !== false) process.exitCode = 1;
