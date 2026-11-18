const { execFile } = require('node:child_process')
const { join } = require('node:path')
const { promisify } = require('node:util')

const run = promisify(execFile)
const spotifyCommands = {
  previous: 'TrySkipPreviousAsync',
  toggle: 'TryTogglePlayPauseAsync',
  next: 'TrySkipNextAsync',
}
const musicBeeCommands = { previous: '/Previous', toggle: '/PlayPause', next: '/Next' }

async function controlDesktopPlayback(player, action) {
  if (process.platform !== 'win32') throw new Error('Desktop playback requires Windows.')
  if (!['spotify', 'musicbee'].includes(player) || !Object.hasOwn(spotifyCommands, action)) {
    throw new Error('Unknown playback command.')
  }
  const result = await runPlaybackScript(player === 'spotify' ? sessionScript(player, `
    if (!$session) { Write-Output 'missing'; exit }
    if (Wait-Operation ($session.${spotifyCommands[action]}()) ([bool])) { Write-Output 'ok' }
    else { Write-Output 'unsupported' }
  `) : `
    $player = Get-Process -Name MusicBee -ErrorAction SilentlyContinue |
      Where-Object { $_.Path -and [IO.Path]::GetFileName($_.Path) -ieq 'MusicBee.exe' } |
      Select-Object -First 1
    if (!$player) { Write-Output 'missing'; exit }
    Start-Process -FilePath $player.Path -ArgumentList '${musicBeeCommands[action]}' -ErrorAction Stop
    Write-Output 'ok'
  `)
  if (result === 'missing') throw new Error(player === 'spotify' ? 'Open Spotify Desktop and start a track first.' : 'Open MusicBee first.')
  if (result !== 'ok') throw new Error('This player did not accept the playback command.')
}

function sessionScript(player, operation) {
  const appId = player === 'spotify' ? '^(Spotify([.]exe)?|SpotifyAB[.]SpotifyMusic_[^!]+![^!]+)$'
    : '(^|[\\\\/!])(MusicBee|MBXHub)([.]exe)?$'
  return `
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
    $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetParameters().Length -eq 1 -and
      $_.GetParameters()[0].ParameterType.Name.StartsWith('IAsyncOperation')
    } | Select-Object -First 1
    function Wait-Operation($operation, $resultType) {
      $task = $asTask.MakeGenericMethod($resultType).Invoke($null, @($operation))
      if (!$task.Wait(3000)) { throw 'Windows media control timed out.' }
      return ,$task.Result
    }
    $manager = Wait-Operation ($managerType::RequestAsync()) $managerType
    $session = $manager.GetSessions() | Where-Object {
      $_.SourceAppUserModelId -match '${appId}'
    } | Select-Object -First 1
    ${operation}
  `
}

async function runPlaybackScript(script) {
  const powershell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const encoded = Buffer.from("$ErrorActionPreference = 'Stop'\n[Console]::OutputEncoding = [Text.Encoding]::UTF8\n" + script, 'utf16le').toString('base64')
  let stdout
  try {
    ({ stdout } = await run(powershell, ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
      timeout: 9000, windowsHide: true, maxBuffer: 768 * 1024,
    }))
  } catch {
    throw new Error('Windows could not send the playback command.')
  }
  return stdout.trim()
}

let readingMusicBee;
let cachedCover;

async function musicBeeFromHub() {
  const origin = 'http://127.0.0.1:8080'
  const options = { redirect: 'error', signal: AbortSignal.timeout(1500) }
  const response = await fetch(origin + '/nowplaying', options)
  if (!response.ok) return null
  const { success, data } = await response.json()
  if (!success || typeof data?.title !== 'string' || typeof data.playing !== 'boolean') return null
  const { title, artist, album, playing } = data
  const key = JSON.stringify([data.url, title, artist, album])
  if (cachedCover?.key !== key || Date.now() >= cachedCover.expires) {
    let artwork
    try {
      const cover = await fetch(origin + '/nowplaying/artwork', { ...options, signal: AbortSignal.timeout(1500) })
      const type = cover.headers.get('content-type')?.split(';')[0].trim()
      if (cover.ok && /^image\/(?:jpeg|png|webp|bmp|gif)$/.test(type)) {
        const reader = cover.body.getReader()
        const chunks = []
        let size = 0
        while (true) {
          const { done, value } = await reader.read()
          if (done) {
            if (size) artwork = `data:${type};base64,${Buffer.concat(chunks, size).toString('base64')}`
            break
          }
          size += value.byteLength
          if (size > 1024 * 1024) {
            await reader.cancel()
            break
          }
          chunks.push(Buffer.from(value))
        }
      }
    } catch {}
    cachedCover = { key, artwork, expires: Date.now() + (artwork ? 60000 : 15000) }
  }
  return { title, artist: typeof artist === 'string' ? artist : '', album: typeof album === 'string' ? album : '',
    playing, artwork: cachedCover.artwork }
}

function musicBeeNowPlaying() {
  if (process.platform !== 'win32') return null
  if (readingMusicBee) return readingMusicBee
  readingMusicBee = musicBeeFromHub().catch(() => null).then(track => track || runPlaybackScript(sessionScript('musicbee', `
    if (!$session) {
      $player = Get-Process -Name MusicBee -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($player) { @{ connected = $true; windowTitle = $player.MainWindowTitle } | ConvertTo-Json -Compress }
      else { Write-Output 'null' }
      exit
    }
    $propertiesType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime]
    $media = Wait-Operation ($session.TryGetMediaPropertiesAsync()) $propertiesType
    $art = $null
    if ($media.Thumbnail) {
      try {
        $streamType = [Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
        $stream = Wait-Operation ($media.Thumbnail.OpenReadAsync()) $streamType
        try {
          if ($stream.Size -gt 0 -and $stream.Size -le 524288) {
            $reader = [Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime]::new($stream.GetInputStreamAt(0))
            try {
              $length = Wait-Operation ($reader.LoadAsync([uint32]$stream.Size)) ([uint32])
              $bytes = New-Object byte[] $length
              $reader.ReadBytes($bytes)
              $mime = $stream.ContentType
              if ($mime -notmatch '^image/(jpeg|png|webp|bmp|gif)$' -and $length -ge 8) {
                if ($bytes[0] -eq 255 -and $bytes[1] -eq 216 -and $bytes[2] -eq 255) { $mime = 'image/jpeg' }
                elseif ([BitConverter]::ToString($bytes, 0, 8) -eq '89-50-4E-47-0D-0A-1A-0A') { $mime = 'image/png' }
              }
              if ($mime -match '^image/(jpeg|png|webp|bmp|gif)$') {
                $art = 'data:' + $mime + ';base64,' + [Convert]::ToBase64String($bytes)
              }
            } finally { $reader.Dispose() }
          }
        } finally { $stream.Dispose() }
      } catch {}
    }
    @{ title = $media.Title; artist = $media.Artist; album = $media.AlbumTitle; artwork = $art;
       playing = $session.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing' } | ConvertTo-Json -Compress
  `)).then(JSON.parse)).finally(() => { readingMusicBee = undefined })
  return readingMusicBee
}

module.exports = { controlDesktopPlayback, musicBeeNowPlaying }
