'use strict'

const { spawn } = require('node:child_process')
const { win32 } = require('node:path')
const { createInterface } = require('node:readline')

// GPU Engine instances are per process. Sum each physical engine's process
// counters, then use the busiest engine on each adapter as its utilization.
const collect = String.raw`
$ErrorActionPreference = 'Stop'
$class = 'Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine'
$adapterClass = 'Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory'
$inventory = @()
$nextInventory = [DateTime]::MinValue
while ($true) {
  $engines = @{}
  if ([DateTime]::UtcNow -ge $nextInventory) {
    try {
      $inventory = @(
        foreach ($row in (Get-CimInstance -ClassName $adapterClass)) {
          if ($row.Name -match '^(luid_0x[0-9a-f]+_0x[0-9a-f]+_phys_[0-9]+)$') { $Matches[1] }
        }
      )
    } catch {}
    $nextInventory = [DateTime]::UtcNow.AddSeconds(20)
  }
  foreach ($adapter in $inventory) { $engines[$adapter] = @{} }
  foreach ($row in (Get-CimInstance -ClassName $class)) {
    if ($row.Name -match '^pid_[0-9]+_(luid_0x[0-9a-f]+_0x[0-9a-f]+_phys_[0-9]+)_(eng_[0-9]+)_') {
      $adapter = $Matches[1]
      $engine = $Matches[2]
      if (!$engines.ContainsKey($adapter)) { $engines[$adapter] = @{} }
      $engines[$adapter][$engine] += [double]$row.UtilizationPercentage
    }
  }
  $adapters = @(
    foreach ($adapter in ($engines.Keys | Sort-Object)) {
      $peak = [double]($engines[$adapter].Values | Measure-Object -Maximum).Maximum
      @{ id = $adapter; load = [Math]::Round([Math]::Min(100, [Math]::Max(0, $peak))) }
    }
  )
  [Console]::Out.WriteLine((ConvertTo-Json -InputObject $adapters -Compress))
  Start-Sleep -Milliseconds 2000
}
`

function createGpuTelemetry() {
  let child
  let idle
  let latest
  let startedAt
  let retryAfter = 0

  function stop() {
    clearTimeout(idle)
    if (!child) return
    const worker = child
    child = undefined
    latest = undefined
    worker.kill()
  }

  function start() {
    const executable = win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const command = Buffer.from(collect, 'utf16le').toString('base64')
    const worker = spawn(executable, ['-NoProfile', '-NonInteractive', '-EncodedCommand', command], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    })
    child = worker
    startedAt = Date.now()
    const stdout = createInterface({ input: worker.stdout })
    stdout.on('line', (line) => {
      if (child !== worker) return
      try {
        const adapters = JSON.parse(line)
        if (!Array.isArray(adapters)) return
        latest = {
          adapters: adapters.filter(({ id, load }) => typeof id === 'string' && Number.isFinite(load) && load >= 0 && load <= 100),
          timestamp: Date.now(),
        }
      } catch {
        // A partial or malformed sample can be replaced by the next sample.
      }
    })
    const failed = () => {
      if (child !== worker) return
      child = undefined
      latest = undefined
      retryAfter = Date.now() + 60000
      stdout.close()
    }
    worker.on('error', failed)
    worker.on('close', failed)
  }

  function read() {
    if (process.platform !== 'win32') return { status: 'unsupported', adapters: [] }
    const now = Date.now()
    if (now < retryAfter) return { status: 'unavailable', adapters: [] }
    if (child && now - (latest?.timestamp ?? startedAt) > 12000) {
      stop()
      retryAfter = now + 60000
      return { status: 'unavailable', adapters: [] }
    }
    if (!child) start()
    clearTimeout(idle)
    idle = setTimeout(stop, 10000)
    idle.unref()
    if (latest && now - latest.timestamp < 8000) {
      return { status: latest.adapters.length ? 'ready' : 'unavailable', adapters: latest.adapters }
    }
    return { status: 'sampling', adapters: [] }
  }

  return { read, stop }
}

module.exports = { createGpuTelemetry }
