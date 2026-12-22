import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
};

export async function withBrowser(root, mock, test, { browserArgs = [], disableGpu = true } = {}) {
  root = resolve(root);
  const server = createServer(async (request, response) => {
    try {
      const route = new URL(request.url, 'http://localhost').pathname;
      const filename = resolve(root, '.' + decodeURIComponent(route === '/' ? '/index.html' : route));
      if (!filename.startsWith(root + sep) || !(await stat(filename)).isFile()) {
        response.writeHead(404).end();
        return;
      }
      response.setHeader('Content-Type', types[extname(filename)] || 'application/octet-stream');
      createReadStream(filename).pipe(response);
    } catch {
      response.writeHead(404).end();
    }
  });
  const profile = await mkdtemp(join(tmpdir(), 'overlay-qa-'));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const browser = spawn(process.env.CHROMIUM_PATH || 'chromium', [
    '--headless', '--no-sandbox', '--disable-dev-shm-usage',
    ...(disableGpu ? ['--disable-gpu'] : []),
    ...browserArgs,
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let launchError;
  let stderr = '';
  browser.on('error', error => { launchError = error; });
  browser.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-4000); });
  let socket;
  try {
    let port;
    for (let attempt = 0; attempt < 100 && !port; attempt++) {
      if (launchError) throw launchError;
      if ((browser.exitCode !== null && browser.exitCode !== 0) || browser.signalCode !== null) {
        throw new Error('Chromium exited before opening its debugging port\n' + stderr);
      }
      try {
        port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
      } catch (error) {
        if (!['ENOENT', 'EBUSY'].includes(error.code)) throw error;
        await delay(50);
      }
    }
    if (!port) throw new Error('Chromium debugging port was unavailable\n' + stderr);
    const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    const page = targets.find(target => target.type === 'page');
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolveSocket, rejectSocket) => {
      socket.addEventListener('open', resolveSocket, { once: true });
      socket.addEventListener('error', rejectSocket, { once: true });
    });
    const pending = new Map();
    const errors = [];
    let nextId = 0;
    socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (message.method === 'Runtime.exceptionThrown') {
        errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
      }
      if (!pending.has(message.id)) return;
      const { finish, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else finish(message.result);
    });
    async function command(method, params = {}) {
      const id = ++nextId;
      let timeout;
      try {
        return await new Promise((finish, reject) => {
          pending.set(id, { finish, reject });
          timeout = setTimeout(() => reject(new Error('Timed out: ' + method)), 10000);
          socket.send(JSON.stringify({ id, method, params }));
        });
      } finally {
        pending.delete(id);
        clearTimeout(timeout);
      }
    }
    await command('Runtime.enable');
    await command('Page.enable');
    await command('Emulation.setDeviceMetricsOverride', {
      width: 1440, height: 900, deviceScaleFactor: 1, mobile: false,
    });
    await command('Page.addScriptToEvaluateOnNewDocument', { source: mock });
    await command('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port });
    async function evaluate(expression) {
      const result = await command('Runtime.evaluate', {
        expression, returnByValue: true, awaitPromise: true,
      });
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      }
      return result.result.value;
    }
    async function waitFor(expression, timeout = 2500) {
      const deadline = Date.now() + timeout;
      do {
        if (await evaluate(expression)) return;
        await delay(40);
      } while (Date.now() < deadline);
      throw new Error('Timed out waiting for: ' + expression);
    }
    async function mouse(type, x, y, buttons = 0) {
      return command('Input.dispatchMouseEvent', {
        type, x, y, buttons,
        button: type === 'mouseMoved' ? 'none' : 'left',
        clickCount: type === 'mouseMoved' ? 0 : 1,
      });
    }
    async function center(selector) {
      const position = await evaluate(`(() => {
        const node = document.querySelector(${JSON.stringify(selector)});
        if (!node) return null;
        const rect = node.getBoundingClientRect();
        return [rect.x + rect.width / 2, rect.y + rect.height / 2];
      })()`);
      if (!position) throw new Error('Missing element: ' + selector);
      return position;
    }
    async function click(selector) {
      const [x, y] = await center(selector);
      await mouse('mouseMoved', x, y);
      await mouse('mousePressed', x, y, 1);
      await mouse('mouseReleased', x, y);
    }
    async function drag(fromX, fromY, toX, toY) {
      await mouse('mouseMoved', fromX, fromY);
      await mouse('mousePressed', fromX, fromY, 1);
      await mouse('mouseMoved', toX, toY, 1);
      await mouse('mouseReleased', toX, toY);
    }
    await test({ command, evaluate, waitFor, mouse, center, click, drag, errors });
  } finally {
    // Edge can hand startup off to a browser process while the launcher exits successfully.
    if (browser.exitCode === 0 && socket?.readyState === WebSocket.OPEN) {
      const closed = once(socket, 'close');
      socket.send(JSON.stringify({ id: 0, method: 'Browser.close' }));
      await Promise.race([closed, delay(1200)]);
    }
    socket?.close();
    if (browser.pid && browser.exitCode === null && browser.signalCode === null) {
      const stopped = once(browser, 'exit');
      browser.kill('SIGKILL');
      await stopped;
    }
    server.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}
