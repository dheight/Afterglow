const { spawn } = require('node:child_process')
const { readFileSync } = require('node:fs')
const { createInterface } = require('node:readline')
const { join } = require('node:path')

function createOverlayFocus() {
  const pending = new Map()
  let worker, ready, sequence = 0

  function start() {
    if (process.platform !== 'win32' || worker) return
    const script = readFileSync(join(__dirname, 'overlay-focus.ps1'), 'utf8')
    const encoded = Buffer.from(script, 'utf16le').toString('base64')
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
    })
    worker = child
    const lines = createInterface({ input: child.stdout })
    lines.on('line', (line) => {
      if (line === 'ready') ready = true
      const [id, value] = line.trim().split(' ')
      pending.get(Number(id))?.(value)
    })
    const disconnected = () => {
      if (worker !== child) return
      worker = null
      ready = false
      for (const finish of pending.values()) finish()
    }
    child.on('error', disconnected)
    child.on('exit', disconnected)
    child.stdin.on('error', disconnected)
  }

  function request(action, overlayHandle, previousWindow = '0:0') {
    if (!ready) return
    const id = ++sequence
    const deadline = Date.now() + 180
    return new Promise((resolve) => {
      const timer = setTimeout(finish, 180)
      function finish(value) {
        clearTimeout(timer)
        pending.delete(id)
        resolve(/^\d+:\d+$/.test(value) && value !== '0:0' ? value : null)
      }
      pending.set(id, finish)
      worker.stdin.write(`${id} ${action} ${overlayHandle} ${previousWindow} ${deadline}\n`)
    })
  }

  return {
    start,
    capture: (handle) => request('capture', handle),
    restore: (handle, previousWindow) => request('restore', handle, previousWindow),
    stop: () => worker?.kill(),
  }
}

module.exports = { createOverlayFocus }
