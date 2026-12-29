// Un Chrome vero, con mouse, dita e tasti veri. Viene da fermate (test/chrome.mjs).
// CHROME ne indica il percorso, se non è al solito posto.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function openChrome() {
  const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((path) => path && existsSync(path));
  if (!chrome) throw new Error('Chrome non trovato: indica il percorso con CHROME=...');
  const profile = mkdtempSync(join(tmpdir(), 'escursioni-'));
  const quiet = ['--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'];
  const browser = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--lang=it', '--window-size=1440,900', ...quiet, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => {
    let said = '';
    browser.stderr.on('data', (data) => {
      const found = (said += data).match(/ws:\/\/\S+/);
      if (found) resolve(found[0]);
    });
    setTimeout(() => reject(new Error('Chrome non risponde')), 15_000).unref();
  });
  const socket = new WebSocket(endpoint);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
  const waiting = new Map(), listeners = new Map();
  let last = 0;
  socket.addEventListener('message', ({ data }) => {
    const { id, result, error, method, params, sessionId } = JSON.parse(data);
    if (id === undefined) return listeners.get(sessionId)?.(method, params);
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error) reject(new Error(error.message));
    else resolve(result);
  });
  const call = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      waiting.set(++last, { resolve, reject });
      socket.send(JSON.stringify({ id: last, method, params, sessionId }));
    });

  return {
    /** A window of its own. `phone`: a touch screen. `before`: a script that runs ahead of the page. `block`: addresses that don't answer. */
    async tab(url, { width = 1440, height = 900, scale = 1, phone = false, reduced = false, slowdown = 1, before, block = [] } = {}) {
      const { targetId } = await call('Target.createTarget', { url: 'about:blank', newWindow: true });
      const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
      const send = (method, params) => call(method, params, sessionId);
      const errors = [];
      listeners.set(sessionId, (method, params) => {
        if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
        if (method === 'Log.entryAdded' && params.entry.level === 'error') errors.push(`${params.entry.text} ${params.entry.url ?? ''}`);
        if (method === 'Runtime.consoleAPICalled' && params.type === 'error') errors.push(params.args.map((arg) => arg.value ?? arg.description).join(' '));
      });
      await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Log.enable'), send('Network.enable')]);
      await send('Emulation.setFocusEmulationEnabled', { enabled: true });
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: phone });
      if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      if (reduced) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      if (before) await send('Page.addScriptToEvaluateOnNewDocument', { source: before });
      if (block.length) await send('Network.setBlockedURLs', { urls: block });
      await send('Page.navigate', { url });

      const run = async (expression) => {
        const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
      };
      /** Waits until it is true, and returns what it was worth. */
      const until = async (expression, ms = 6000) => {
        const end = Date.now() + ms;
        for (;;) {
          const value = await run(expression).catch(() => undefined);
          if (value) return value;
          if (Date.now() > end) throw new Error(`Non è successo entro ${ms} ms: ${expression}`);
          await pause(40);
        }
      };
      const mouse = (type, x, y, more) => send('Input.dispatchMouseEvent', { type, x, y, pointerType: 'mouse', ...more });
      const touch = (type, points) => send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
      const KEYS = { Enter: 13, Escape: 27, Tab: 9, ' ': 32, PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
      if (slowdown > 1) await send('Emulation.setCPUThrottlingRate', { rate: slowdown });
      return {
        run,
        until,
        send,
        errors,
        move: (x, y) => mouse('mouseMoved', x, y),
        async click(x, y) {
          await mouse('mouseMoved', x, y);
          await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 });
          await mouse('mouseReleased', x, y, { button: 'left', clickCount: 1 });
        },
        async drag(points) {
          await mouse('mouseMoved', ...points[0]);
          await mouse('mousePressed', ...points[0], { button: 'left', buttons: 1, clickCount: 1 });
          for (const point of points.slice(1)) await mouse('mouseMoved', ...point, { button: 'left', buttons: 1 });
          await mouse('mouseReleased', ...points.at(-1), { button: 'left', clickCount: 1 });
        },
        wheel: (x, y, deltaY) => mouse('mouseWheel', x, y, { deltaX: 0, deltaY }),
        async key(key, times = 1) {
          const text = key === 'Enter' ? '\r' : key.length === 1 ? key : undefined;
          for (let i = 0; i < times; i++) {
            await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code: key, windowsVirtualKeyCode: KEYS[key], text });
            await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: KEYS[key] });
          }
        },
        type: (text) => send('Input.insertText', { text }),
        touch,
        async tap(x, y) {
          await touch('touchStart', [[x, y]]);
          await touch('touchEnd', []);
        },
        /** Fingers that move together through the given positions, one every `pace` milliseconds. */
        async fingers(steps, pace = 16) {
          await touch('touchStart', steps[0]);
          for (const step of steps.slice(1)) {
            await pause(pace);
            await touch('touchMove', step);
          }
          await touch('touchEnd', []);
        },
        async shot(path) {
          const { data } = await send('Page.captureScreenshot', { format: 'png' });
          writeFileSync(path, Buffer.from(data, 'base64'));
        },
        close: () => call('Target.closeTarget', { targetId }),
      };
    },
    async close() {
      await call('Browser.close').catch(() => {});
      await new Promise((resolve) => (browser.exitCode === null ? browser.once('exit', resolve) : resolve()));
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    },
  };
}
