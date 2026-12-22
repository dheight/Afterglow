'use strict'
const { screenPosition, normalizeRegion, samplingRegion, samplingBands, contains } = require('./room-sampling.js')
const { ROOM_MUSIC_CHANNELS } = require('./room-music.js')

const LIMIT = 16
const TICK_MS = 200
const SCREEN_TICK_MS = 120
const STREAM_TICK_MS = 1000 / 30
const STREAM_60_TICK_MS = 1000 / 60
const SCREEN_TRANSITION_MIN_MS = 45
const SCREEN_TRANSITION_MAX_MS = 75
const H6076_SEGMENT_COUNT = 7
const H6076_LENGTH_METERS = 1.363
const SEGMENT_TICK_MS = 1000 / 60
const EFFECT_TICK_MS = 1000 / 60
const EFFECT_SMOOTHING_MS = 300
const SCREEN_BLACK_THRESHOLD = 8
const MIN_BULB_INTERVAL_MS = 100
const MAX_BULB_FADE_MS = 170
const SCREEN_WHITE_KELVIN = 9000
const SCREEN_COLOR_REFRESH_MS = 500
const GOVEE_SEGMENT_REFRESH_MS = 100
const OVERLAY_REVEAL_GRACE_MS = 240
const POWERED_REFRESH_MS = 2000
const THUMBNAIL = { width: 96, height: 54 }
const LIGHT_THEMES = {
  forest: { hue: 95, hueRange: 65, saturation: 83, low: 18, range: 52, speed: .26 },
  rose: { hue: 320, hueRange: 35, saturation: 78, low: 20, range: 55, speed: .3 },
  glacier: { hue: 180, hueRange: 40, saturation: 68, low: 28, range: 48, speed: .22 },
  candlelight: { hue: 24, hueRange: 20, saturation: 65, low: 22, range: 40, speed: .2 },
  sunset: { hue: 340, hueRange: 65, saturation: 88, low: 20, range: 60, speed: .24 },
  candy: { hue: 265, hueRange: 95, saturation: 62, low: 25, range: 55, speed: .35 },
  embers: { hue: 14, hueRange: 24, saturation: 92, low: 14, range: 55, speed: .65 },
  burningforest: { hue: 24, hueRange: 18, saturation: 92, low: 16, range: 54, speed: .38 },
  ocean: { hue: 192, hueRange: 52, saturation: 83, low: 22, range: 58, speed: .42 },
  ultraviolet: { hue: 274, hueRange: 39, saturation: 94, low: 16, range: 62, speed: .55 },
}
const COLOR_PALETTES = {
  forest: [[82, 76], [104, 84], [132, 78], [164, 72], [194, 58]],
  burningforest: [[3, 96], [12, 100], [24, 98], [38, 90], [52, 72], [76, 58], [96, 62]],
  rose: [[316, 70], [338, 82], [356, 75], [12, 66], [38, 58]],
  glacier: [[178, 64], [195, 74], [212, 70], [230, 66], [180, 58]],
  // Keep Candlelight in the amber range. Avoid red/pink and green hues so a
  // floor lamp reads as warm firelight throughout its color cycle.
  candlelight: [[26, 62], [30, 68], [34, 74], [39, 62], [44, 60]],
  sunset: [
    [258, 72], [276, 86], [294, 78], // violet and deep purple
    [316, 82], [334, 92], [350, 84], // pink and magenta
    [210, 72], [226, 86], [244, 76], // twilight blues
    [12, 90], [28, 96], [44, 82], // sunset orange
  ],
  candy: [[268, 60], [292, 66], [320, 60], [344, 58], [18, 60], [185, 62]],
  complementary: [[190, 82], [205, 92], [222, 78], [32, 82], [18, 92], [5, 74]],
  opposing: [[338, 82], [358, 92], [20, 78], [160, 74], [180, 88], [200, 72], [65, 78], [245, 78]],
  pastels: [[320, 58], [342, 64], [20, 62], [48, 60], [190, 58], [215, 64], [155, 58], [275, 60]],
  peachmint: [[4, 60], [22, 68], [42, 62], [130, 58], [160, 64], [178, 60]],
  lavendercitrus: [[250, 58], [270, 65], [292, 60], [42, 62], [65, 76], [82, 62]],
  tealcoral: [[160, 70], [178, 84], [198, 74], [350, 72], [12, 84], [28, 70]],
  purpleorange: [[258, 78], [278, 92], [300, 82], [326, 74], [350, 78], [16, 94], [34, 88], [48, 78]],
  berrylime: [[270, 76], [292, 90], [318, 74], [344, 64], [42, 78], [68, 90], [88, 76]],
  arcticfire: [[172, 62], [194, 82], [218, 78], [240, 70], [278, 60], [8, 88], [28, 94], [48, 82]],
  tropical: [[155, 72], [174, 86], [194, 78], [320, 72], [344, 88], [8, 80], [48, 94], [76, 78]],
}
const SUNSET_HEIGHT_COLORS = [
  [0, 4, 96], [.18, 20, 98], [.34, 36, 92], [.48, 350, 94], [.62, 326, 94],
  [.76, 300, 90], [.9, 278, 88], [1, 266, 86],
]
const BURNING_FOREST_HEIGHT_COLORS = [
  [0, 3, 96], [.18, 12, 100], [.38, 24, 98], [.58, 38, 90],
  [.76, 52, 72], [.9, 76, 58], [1, 96, 62],
]
function burningForestColor(light, elapsed) {
  const height = clamp(Number.isFinite(light.z) ? light.z : .5, 0, 1)
  let index = 0
  while (index < BURNING_FOREST_HEIGHT_COLORS.length - 2 && height > BURNING_FOREST_HEIGHT_COLORS[index + 1][0]) index++
  const [fromHeight, fromHue, fromSaturation] = BURNING_FOREST_HEIGHT_COLORS[index]
  const [toHeight, toHue, toSaturation] = BURNING_FOREST_HEIGHT_COLORS[index + 1]
  const mix = (height - fromHeight) / (toHeight - fromHeight)
  const shimmer = Math.sin(elapsed * .72 + light.x * 2.4 + light.y * 1.8 + height * 3) * 2.2
  const flicker = .5 + .5 * Math.sin(elapsed * 1.35 + light.x * 4.1 + light.y * 3.2 + height * 5.4)
  const breathe = .5 + .5 * Math.sin(elapsed * .34 - light.x * 1.7 + light.y * 1.3)
  return {
    hue: wrapHue(fromHue + (toHue - fromHue) * mix + shimmer),
    saturation: clamp(fromSaturation + (toSaturation - fromSaturation) * mix, 42, 100),
    brightness: (1 - height) * (18 + 34 * flicker) + height * (12 + 22 * breathe),
  }
}
function sunsetColor(light, elapsed) {
  const isKFixture = /^K\d+\b/i.test(String(light.label || ''))
  if (isKFixture) {
    const palette = [[326, 92], [222, 88], [274, 90]]
    const position = ((light.x * .38 + light.y * .24 + elapsed * .045) % 1 + 1) % 1
    const scaled = position * palette.length
    const index = Math.floor(scaled)
    const mix = scaled - index
    const [fromHue, fromSaturation] = palette[index]
    const [toHue, toSaturation] = palette[(index + 1) % palette.length]
    const hueDelta = ((toHue - fromHue + 540) % 360) - 180
    return { hue: wrapHue(fromHue + hueDelta * mix),
      saturation: fromSaturation + (toSaturation - fromSaturation) * mix }
  }
  // Spread the sunset palette over the physical length of a tall Govee lamp,
  // then use its actual room elevation for ordinary point fixtures.
  const height = Number.isFinite(light.segmentHeight)
    ? clamp(light.segmentHeight, 0, 1) : clamp(Number.isFinite(light.z) ? light.z : .5, 0, 1)
  // Move the color bands slowly while keeping floor lights warm and ceiling
  // lights in the violet range. The envelope keeps the endpoints anchored.
  const wave = Math.sin(elapsed * .48 + light.x * 1.6 + light.y * 1.1)
  const colorHeight = clamp(height + .12 * wave * Math.sin(height * Math.PI), 0, 1)
  let index = 0
  while (index < SUNSET_HEIGHT_COLORS.length - 2 && colorHeight > SUNSET_HEIGHT_COLORS[index + 1][0]) index++
  const [fromHeight, fromHue, fromSaturation] = SUNSET_HEIGHT_COLORS[index]
  const [toHeight, toHue, toSaturation] = SUNSET_HEIGHT_COLORS[index + 1]
  const mix = (colorHeight - fromHeight) / (toHeight - fromHeight)
  const hueDelta = ((toHue - fromHue + 540) % 360) - 180
  let hue = wrapHue(fromHue + hueDelta * mix + wave * 10)
  // Low Govee sections stay red/orange; higher sections move through pink to purple.
  if (height <= .34) hue = clamp(hue > 180 ? hue - 360 : hue, 0, 40)
  else if (height >= .76) hue = clamp(hue, 260, 310)
  return { hue, saturation: clamp(fromSaturation + (toSaturation - fromSaturation) * mix + wave * 3, 0, 100) }
}
function themeColor(theme, light, elapsed) {
  const colors = COLOR_PALETTES[theme]
  if (!colors) return sceneColor(theme, light, elapsed)
  if (theme === 'burningforest') return burningForestColor(light, elapsed)
  if (theme === 'sunset') return sunsetColor(light, elapsed)
  // Travel continuously through the palette. Interpolating by the shortest hue
  // arc keeps adjacent fixtures related while the room still moves through the
  // entire multi-color theme over time.
  const position = ((light.x * .38 + light.y * .27 + light.z * .35 + elapsed * .035) % 1 + 1) % 1
  const scaled = position * colors.length
  const index = Math.floor(scaled)
  const mix = scaled - index
  const [fromHue, fromSaturation] = colors[index]
  const [toHue, toSaturation] = colors[(index + 1) % colors.length]
  const hueDelta = ((toHue - fromHue + 540) % 360) - 180
  const hue = wrapHue(fromHue + hueDelta * mix)
  const saturation = fromSaturation + (toSaturation - fromSaturation) * mix
  return { hue, saturation }
}
const isMusicMode = mode => mode === 'instruments' || mode === 'stem-lights'
const MODES = new Set(['screen', 'aurora', 'pulse', 'chase', 'dusk', 'audio', 'concert', 'spotlight', 'ripple',
  'visualizer', 'instruments', 'stem-lights', 'comet', 'cascade', 'tide', 'breathe', 'pinwheel', 'fireflies', ...Object.keys(LIGHT_THEMES)])
const usesDisplay = (mode) => mode === 'screen' || mode === 'concert'
const isSoundMode = (mode) => ['audio', 'visualizer', 'instruments', 'stem-lights'].includes(mode)
const lampId = /^(?:[a-f0-9]{12}|govee:(?:[a-f0-9]{12}|[a-f0-9]{16}))$/
const MONSTER_ID = 'monster-neon'
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const wrapHue = (value) => (value % 360 + 360) % 360
function goveeSegmentHeight(fixture, index, count, roomHeight) {
  const order = fixture.segmentFirst === 'top' ? 1 - (index + .5) / count : (index + .5) / count
  return clamp(fixture.z + order * H6076_LENGTH_METERS / roomHeight, 0, 1)
}

function rgbColor(r, g, b) {
  const max = Math.max(r, g, b)
  const chroma = max - Math.min(r, g, b)
  const saturation = max ? chroma / max * 100 : 0
  const rawHue = !chroma ? 0 : max === r ? (g - b) / chroma : max === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma
  return { hue: wrapHue(rawHue * 60), saturation }
}

function screenColorNoise(previous, next) {
  if ((previous.brightness <= 3) !== (next.brightness <= 3) ||
      (previous.saturation <= 12) !== (next.saturation <= 12)) return false
  const hueDistance = Math.abs(((next.hue - previous.hue + 540) % 360) - 180)
  const visibleHueDistance = hueDistance * Math.min(previous.saturation, next.saturation) / 100
  return visibleHueDistance <= 2 && Math.abs(next.saturation - previous.saturation) <= 2 &&
    Math.abs(next.brightness - previous.brightness) <= 2
}

function closeScreenRgb(left, right, tolerance = 2) {
  if (!left || !right) return false
  const color = (value) => {
    const hue = value.hue * Math.PI / 180
    const saturation = value.saturation / 100
    const brightness = value.brightness / 100
    const chroma = brightness * saturation
    const part = chroma * (1 - Math.abs((hue * 3 / Math.PI) % 2 - 1))
    const match = brightness - chroma
    const sector = Math.floor(value.hue / 60) % 6
    const rgb = sector === 0 ? [chroma, part, 0] : sector === 1 ? [part, chroma, 0]
      : sector === 2 ? [0, chroma, part] : sector === 3 ? [0, part, chroma]
        : sector === 4 ? [part, 0, chroma] : [chroma, 0, part]
    return rgb.map((channel) => Math.round((channel + match) * 255))
  }
  // Ignore tiny capture noise per channel. Meaningful color changes still
  // pass immediately, while one- or two-level pixel fluctuations do not make
  // the lamp shimmer or flood its LAN queue.
  const a = color(left), b = color(right)
  return a.every((value, index) => Math.abs(value - b[index]) <= tolerance)
}

function readFrame(image) {
  const { width, height } = image.getSize()
  const bitmap = image.toBitmap()
  if (!width || !height || bitmap.length < width * height * 4) throw new Error('No screen pixels are available.')
  return { width, height, bitmap }
}

function sampleZone(image, x, y, previous, scale = 1, sampleRegion) {
  const region = sampleRegion && samplingRegion({ screenX: x, screenY: y, sampleRegion }, undefined, scale)
  return sampleFrameZone(readFrame(image), x, y, previous, scale, region)
}

function screenTransition(previous, next, interval) {
  if (!previous) return Math.floor(interval)
  const hueDistance = Math.abs(((next.hue - previous.hue + 540) % 360) - 180) / 180
  const visibleHueDistance = hueDistance * Math.min(previous.saturation, next.saturation) / 100
  const change = Math.max(visibleHueDistance, Math.abs(next.saturation - previous.saturation) / 100,
    Math.abs(next.brightness - previous.brightness) / 100)
  return Math.floor(interval * (.7 + .3 * change))
}

function easeSceneColor(previous, target, elapsedMs) {
  const deltaMs = clamp(Number.isFinite(elapsedMs) ? elapsedMs : EFFECT_TICK_MS, 1, 100)
  const amount = 1 - Math.exp(-deltaMs / EFFECT_SMOOTHING_MS)
  const hueDelta = ((target.hue - previous.hue + 540) % 360) - 180
  return {
    ...target,
    hue: wrapHue(previous.hue + hueDelta * amount),
    saturation: previous.saturation + (target.saturation - previous.saturation) * amount,
    brightness: previous.brightness + (target.brightness - previous.brightness) * amount,
  }
}

function screenSyncTransition(previous, frameInterval) {
  // Send the exact sampled target immediately and let the bulb ease toward it.
  // Retarget every captured frame so transitions never queue behind one another.
  if (!previous) return 0
  const frameMs = Number.isFinite(frameInterval) ? Math.max(16, frameInterval) : SCREEN_TICK_MS
  return clamp(Math.round(frameMs * 1.5), SCREEN_TRANSITION_MIN_MS, SCREEN_TRANSITION_MAX_MS)
}

function streamTickMs(method) {
  return method === 'frame60' || method === 'stream60' ? STREAM_60_TICK_MS : STREAM_TICK_MS
}

function streamScheduleFloorMs(method) {
  return method === 'frame60' || method === 'stream60' ? 8 : 16
}

function sampleFrameZone(frame, x, y, previous, scale, region) {
  if (region?.explicit) return samplePixels(frame, x, y, region.radiusX, region.radiusX * .4, previous, region)
  const edge = Math.min(x, y, 1 - x, 1 - y) <= .1
  const nearest = samplePixels(frame, x, y, (edge ? .17 : .15) * scale, (edge ? .07 : .06) * scale, previous)
  if (!edge || nearest.brightness > 14) return nearest
  const insetX = clamp(x, .16, .84)
  const insetY = clamp(y, .16, .84)
  const inside = samplePixels(frame, insetX, insetY, .17 * scale, .07 * scale, previous)
  return inside.brightness >= nearest.brightness + 10 ? inside : nearest
}

function sampleGroup(hue, saturation, value) {
  if (value < 18) return 16
  if (saturation <= 12) return 12 + Math.min(3, Math.floor(value / 64))
  return Math.round(hue / 30) % 12
}

function samplePixels({ width, height, bitmap }, x, y, radius, falloff, previous, region) {
  const groups = new Map()
  const left = clamp(Math.floor((region?.left ?? x - radius) * width), 0, width - 1)
  const right = clamp(Math.ceil((region?.right ?? x + radius) * width), left + 1, width)
  const top = clamp(Math.floor((region?.top ?? y - radius) * height), 0, height - 1)
  const bottom = clamp(Math.ceil((region?.bottom ?? y + radius) * height), top + 1, height)
  for (let row = top; row < bottom; row++) {
    for (let col = left; col < right; col++) {
      const offset = (row * width + col) * 4
      const distanceX = (col + .5) / width - x
      const distanceY = (row + .5) / height - y
      if (region && !contains(region, (col + .5) / width, (row + .5) / height)) continue
      const b = bitmap[offset], g = bitmap[offset + 1], r = bitmap[offset + 2]
      const max = Math.max(r, g, b)
      const { hue, saturation } = rgbColor(r, g, b)
      const key = sampleGroup(hue, saturation, max)
      const distanceWeight = region
        ? Math.exp(-2 * ((distanceX / region.radiusX) ** 2 + (distanceY / region.radiusY) ** 2))
        : Math.exp(-(distanceX ** 2 + distanceY ** 2) / (2 * falloff ** 2))
      const weight = key === 16 ? distanceWeight * .45 : distanceWeight
      const group = groups.get(key) ?? { score: 0, bestWeight: 0, color: undefined }
      group.score += weight
      if (weight > group.bestWeight) {
        group.bestWeight = weight
        group.color = { hue, saturation, brightness: key === 16 ? 3 : max / 255 * 100 }
      }
      groups.set(key, group)
    }
  }
  let dominant
  for (const group of groups.values()) {
    if (!dominant || group.score > dominant.score) dominant = group
  }
  if (dominant && previous) {
    const previousGroup = groups.get(sampleGroup(previous.hue, previous.saturation, Math.round(previous.brightness * 255 / 100)))
    if (previousGroup && previousGroup.score >= dominant.score * .86) return previousGroup.color
  }
  return dominant?.color ?? { hue: 0, saturation: 0, brightness: 3 }
}

function concertPalette({ bitmap }) {
  const groups = new Map()
  let visible = 0
  for (let offset = 0; offset < bitmap.length; offset += 4) {
    const b = bitmap[offset], g = bitmap[offset + 1], r = bitmap[offset + 2]
    const max = Math.max(r, g, b)
    if (max < 18) continue
    visible++
    const chroma = max - Math.min(r, g, b)
    const saturation = chroma / max * 100
    const hue = !chroma ? 0 : max === r ? (g - b) / chroma : max === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma
    const angle = wrapHue(hue * 60)
    const key = saturation < 12 ? 12 : Math.round(angle / 30) % 12
    const group = groups.get(key) ?? { key, count: 0, color: undefined }
    group.count++
    const brightness = max / 255 * 100
    if (!group.color || brightness > group.color.brightness) group.color = { hue: angle, saturation, brightness }
    groups.set(key, group)
  }
  const minimumCount = Math.max(1, Math.floor(visible * .012))
  return [...groups.values()].filter(({ count }) => count >= minimumCount)
    .sort((a, b) => b.count - a.count).slice(0, 6).sort((a, b) => a.key - b.key).map(({ color }) => color)
}

function concertNoise(seed, cue, lane) {
  let value = (seed + Math.imul(cue + 2, 1597334677) + Math.imul(lane + 1, 3812015801)) | 0
  value = Math.imul(value ^ (value >>> 16), 2246822507)
  return ((value ^ (value >>> 13)) >>> 0) / 4294967296
}

function concertPattern(light, seconds, cue, seed, pace) {
  const beat = seconds * pace
  const reverse = concertNoise(seed, cue, 0) < .5 ? -1 : 1
  const x = .5 + (light.x - .5) * reverse
  const position = x + (light.y - .5) * .36 + (light.z - .5) * .22
  const speed = .82 + concertNoise(seed, cue, 1) * .36
  const phase = beat * speed
  const sweep = .5 + .5 * Math.sin(phase * 1.1)
  const distance = Math.hypot(x - .5, light.y, (light.z - .5) * .6)
  const pattern = ((seed % 5) + cue + 5) % 5
  if (pattern === 0) return Math.exp(-Math.min((position - sweep) ** 2, (position - (1 - sweep)) ** 2) / .04)
  if (pattern === 1) return (.5 + .5 * Math.cos((phase * .7 - position * 1.3) * Math.PI * 2)) ** 3
  if (pattern === 2) return (.5 + .5 * Math.cos((phase * .45 - distance * 1.4) * Math.PI * 2)) ** 2
  if (pattern === 3) return .5 + .5 * Math.sin(phase * 1.35 - x * 3.2 - light.y * 2.4 - light.z * 1.2)
  const orbit = Math.hypot(x - sweep, light.y - .5 - .42 * Math.cos(phase * 1.1), (light.z - .5) * .6)
  return Math.exp(-(orbit ** 2) / .15)
}

function sceneColor(mode, light, elapsed, bands = [0, 0, 0], palette = [], concert = {}) {
  const phase = elapsed + light.x * 1.2 + light.y * .8 + light.z * .65
  if (mode === 'burningforest') {
    const color = burningForestColor(light, elapsed)
    return color
  }
  if (mode === 'breathe') {
    const wave = .5 - .5 * Math.cos(elapsed * .4 + light.x * .45 + light.y * .35 + light.z * .8);
    return { hue: wrapHue(200 + light.x * 88 + light.z * 36 + elapsed * 3), saturation: 65, brightness: 15 + 70 * wave };
  }
  if (mode === 'tide') {
    const wave = .5 + .5 * Math.sin(elapsed * .5 - light.y * 4 - light.z * 2);
    return { hue: 175 + wave * 55 + light.x * 12, saturation: 78, brightness: 12 + 75 * wave };
  }
  if (mode === 'pinwheel') {
    const angle = Math.atan2(light.y - .5, light.x - .5);
    const wave = .5 + .5 * Math.cos(angle * 2 - elapsed * .8 + light.z);
    return { hue: wrapHue(angle * 180 / Math.PI + elapsed * 15), saturation: 85, brightness: 15 + 75 * wave };
  }
  if (mode === 'fireflies') {
    const position = light.x * 7 + light.y * 11 + light.z * 5;
    const glow = Math.max(0, Math.sin(elapsed * .8 + position) * Math.sin(elapsed * .31 + position * 1.7)) ** 2;
    return { hue: 65 + light.z * 40, saturation: 75, brightness: 8 + 85 * glow };
  }
  const theme = Object.hasOwn(LIGHT_THEMES, mode) ? LIGHT_THEMES[mode] : undefined
  if (theme) {
    const wave = .5 + .5 * Math.sin(phase * theme.speed * 2 + light.z * 1.7)
    const color = mode === 'sunset' ? sunsetColor(light, elapsed) : undefined
    return { hue: color?.hue ?? wrapHue(theme.hue + theme.hueRange * (.55 * wave + .45 * light.y)),
      saturation: theme.saturation, brightness: theme.low + theme.range * wave }
  }
  if (mode === 'comet') {
    const angle = elapsed * 1.5
    const headX = .5 + .42 * Math.cos(angle)
    const headY = .5 + .42 * Math.sin(angle)
    const distance = Math.hypot(light.x - headX, light.y - headY, (light.z - .45) * .55)
    const glow = Math.exp(-(distance ** 2) / .078)
    return { hue: wrapHue(192 + elapsed * 37 + distance * 105), saturation: 89, brightness: 10 + 90 * glow }
  }
  if (mode === 'cascade') {
    const wave = .5 + .5 * Math.cos((elapsed * .8 + light.z * .9 - light.y * .52 - light.x * .18) * Math.PI * 2)
    return { hue: wrapHue(142 + light.x * 106 + elapsed * 23), saturation: 86, brightness: 12 + 88 * wave ** 2 }
  }
  if (mode === 'concert') {
    if (!palette.length) return { hue: 0, saturation: 0, brightness: 0 }
    const { seed = 0, style = 'auto' } = concert
    const vivid = palette.some(({ saturation }) => saturation > 50)
    const warm = vivid && palette.some(({ hue, saturation }) => saturation > 50 && (hue < 75 || hue > 310))
    const pace = style === 'smooth' ? .7 : style === 'energetic' ? 1.15 : warm ? 1 : vivid ? .86 : .75
    const pulseDepth = style === 'smooth' ? .025 : style === 'energetic' ? .13 : vivid ? .075 : .035
    const cueLength = 7
    const cue = Math.floor(elapsed / cueLength)
    const cueAge = elapsed - cue * cueLength
    const blend = cue === 0 ? 1 : Math.min(1, cueAge / 1.1)
    const previousLevel = concertPattern(light, elapsed, Math.max(0, cue - 1), seed, pace)
    const currentLevel = concertPattern(light, elapsed, cue, seed, pace)
    const beam = previousLevel + (currentLevel - previousLevel) * blend
    const position = light.x + (light.y - .5) * .36 + (light.z - .5) * .22
    const wash = .5 + .5 * Math.sin((elapsed * .51 * pace - light.y * .65 - light.z * .25) * Math.PI * 2)
    const shimmer = Math.sin((elapsed * 1.35 - position * .45) * Math.PI * 2) ** 2
    const colorOffset = Math.floor(concertNoise(seed, cue, 2) * palette.length)
    const colorRun = Math.floor(elapsed * pace / 2.6 + light.y * .28 + light.z * .22)
    const color = palette[(colorOffset + colorRun + (position < .5 ? 0 : 1)) % palette.length]
    return { ...color, brightness: color.brightness * clamp(.14 + wash * .18 + beam * (.68 - pulseDepth) + shimmer * pulseDepth * beam, 0, 1) }
  }
  if (mode === 'spotlight') {
    const sweep = .5 + .5 * Math.sin(elapsed * 1.4)
    const distance = light.x - sweep + (light.y - .5) * .24 - (light.z - .5) * .12
    const beam = Math.exp(-(distance ** 2) / .026)
    return { hue: 34 + light.y * 18, saturation: 32 + light.z * 22, brightness: 10 + 90 * beam }
  }
  if (mode === 'ripple') {
    const distance = Math.hypot(light.x - .5, light.y, (light.z - .4) * .65)
    const wave = ((1 + Math.cos((elapsed * .95 - distance * 1.6) * Math.PI * 2)) / 2) ** 2
    return { hue: wrapHue(171 + distance * 78 + elapsed * 17), saturation: 87, brightness: 13 + wave * 87 }
  }
  if (mode === 'pulse') {
    const wave = .5 + .5 * Math.sin((elapsed * 1.2 - 1.5 * Math.hypot(light.x - .5, light.y - .5, (light.z - .5) * .8)) * 2 * Math.PI)
    return { hue: wrapHue(278 + wave * 50 + light.z * 32), saturation: 82, brightness: 12 + wave * 88 }
  }
  if (mode === 'chase') {
    const wave = (.5 + .5 * Math.cos((elapsed * .65 - light.x + light.y * .35 - light.z * .3) * 2 * Math.PI)) ** 4
    return { hue: wrapHue(elapsed * 55 + light.x * 190 + light.z * 60), saturation: 90, brightness: 8 + wave * 92 }
  }
  if (mode === 'dusk') {
    return { hue: wrapHue(347 + light.z * 38 + light.x * 14 + Math.sin(phase * .18) * 13), saturation: 68,
      brightness: 30 + 40 * (.5 + .5 * Math.cos(phase * .3)) }
  }
  if (mode === 'audio') {
    const lane = clamp(Math.floor((light.x * .68 + light.y * .2 + light.z * .12) * 3), 0, 2)
    const level = bands[lane] * .7 + Math.max(...bands) * .3
    return { hue: wrapHue(291 + light.x * 115 + light.z * 45 + bands[2] * 38), saturation: 84,
      brightness: 8 + clamp(level, 0, 1) * (82 + 10 * light.z) }
  }
  if (mode === 'visualizer') {
    const [bass, mid, treble] = bands.map(value => clamp(value, 0, 1))
    const lane = Math.min(2, Math.floor((light.x * .72 + light.y * .16 + light.z * .12) * 3))
    const localEnergy = [bass, mid, treble][lane]
    const position = light.x + light.y * .36 + light.z * .22
    const sweep = .5 + .5 * Math.sin(elapsed * 1.7 - position * Math.PI * 2)
    const kick = bass * (.35 + .65 * (.5 + .5 * Math.sin(elapsed * 2.3 - position * Math.PI * 4)))
    const shimmer = treble * (.5 + .5 * Math.sin(elapsed * 7.5 - position * Math.PI * 6))
    return {
      hue: wrapHue(252 + mid * 50 + treble * 110 + elapsed * 9 + position * 42),
      saturation: clamp(64 + mid * 20 + treble * 16, 0, 100),
      brightness: clamp(7 + localEnergy * 42 + kick * 30 + mid * sweep * 14 + shimmer * 7, 0, 100),
    }
  }
  return { hue: wrapHue(152 + 115 * (.5 + .5 * Math.sin(phase * .66 + light.z * 1.75))), saturation: 85,
    brightness: 22 + 72 * (.5 + .5 * Math.sin(phase * .88)) }
}

function createLifxRoomEngine({ desktopCapturer, screenCapture, screen, lifx, now = Date.now, schedule = setTimeout, clear = clearTimeout }) {
  let active
  let timer
  let lastError = ''
  let captureAfter = 0
  const previewStarted = now()
  const status = () => ({ roomId: active?.roomId || '', mode: active?.mode || '',
    error: lastError || (active?.failed.size ? 'Some room lights did not respond.' : ''), updating: active?.updating || 0,
    eligibleIds: active?.eligible.map(({ id }) => id) || [],
    segmentedIds: isMusicMode(active?.mode) ? [] :
      active?.eligible.filter(({ screenProfile }) => screenProfile === 'govee-h6076-segmented').map(({ id }) => id) || [],
    failedIds: active ? [...active.failed] : [],
    segmentSendAges: active ? Object.fromEntries([...active.zoneOutputs].map(([id, output]) =>
      [id, Math.max(0, now() - output.sentAt)])) : {},
    frameIntervalMs: active?.frameIntervalMs, captureMs: active?.captureMs, captureMode: active?.captureMode, captureProducer: active?.captureProducer,
    bulbIntervalMs: active?.bulbIntervalMs, musicNote: active?.musicSignals.get('mix')?.note,
    musicLevel: active ? Math.max(0, ...active.bands.map(value => Number(value) || 0),
      ...[...active.musicSignals.values()].map(signal => Number(signal?.level) || 0)) : 0,
    samples: active && usesDisplay(active.mode) ? Object.fromEntries(active.samples) : undefined })
  const displays = () => (screen?.getAllDisplays?.() || []).map((display, index) => ({
    id: String(display.id), name: display.label || 'Display ' + (index + 1),
    width: display.size?.width ?? display.bounds?.width ?? 0, height: display.size?.height ?? display.bounds?.height ?? 0,
  }))
  function preview(roomId, { theme, fixtures, strength = .6, minimum = 5 } = {}) {
    if (active && active.roomId === roomId) return Object.fromEntries(active.previewColors)
    if (active || (!['aurora', 'dusk'].includes(theme) &&
        !Object.hasOwn(LIGHT_THEMES, theme) && !Object.hasOwn(COLOR_PALETTES, theme)) ||
        !Array.isArray(fixtures) || fixtures.length > LIMIT) return null
    const scale = Number.isFinite(strength) ? clamp(strength, .05, 1) : .6
    const min = Number.isFinite(minimum) ? clamp(minimum, 0, scale * 100) : 0
    const elapsed = (now() - previewStarted) / 1000
    const colors = []
    for (const light of fixtures) {
      if (!light || typeof light.id !== 'string' || !lampId.test(light.id) ||
          light.includeInEffect === false || ![light.x, light.y, light.z].every(Number.isFinite)) continue
      const level = themeColor(theme, light, elapsed)
      colors.push([light.id, { hue: level.hue, saturation: level.saturation,
        brightness: clamp((level.brightness ?? 75) * scale, min, scale * 100) }])
    }
    return Object.fromEntries(colors)
  }

  function stop(roomId) {
    if (!roomId || active?.roomId === roomId) {
      for (const fixture of active?.lifxFixtures || []) {
        if (fixture.screenProfile === 'govee-h6076-segmented') {
          void lifx.stopScreenSegments?.({ id: fixture.id }).catch(() => {})
        }
      }
      clear(timer)
      timer = undefined
      active = undefined
      screenCapture?.stop()
    }
    return status()
  }

  function queue(session, elapsed = 0) {
    if (active === session) {
      const streaming = session.captureMethod !== 'thumbnail' && session.captureMode !== 'fallback'
      const interval = streaming ? streamTickMs(session.captureMethod) : SCREEN_TICK_MS
      const floor = streaming ? streamScheduleFloorMs(session.captureMethod) : 16
      const segmented = session.eligible.some(({ screenProfile }) => screenProfile === 'govee-h6076-segmented')
      const delay = usesDisplay(session.mode) ? Math.max(floor, interval - elapsed, captureAfter - now())
        : isMusicMode(session.mode) || session.routedAudio ? Math.max(8, 33 - elapsed)
          : segmented ? Math.max(1, SEGMENT_TICK_MS - elapsed)
            : !isSoundMode(session.mode) ? Math.max(1, EFFECT_TICK_MS - elapsed) : TICK_MS
      timer = schedule(() => void tick(session), delay)
      timer?.unref?.()
    }
  }

  function wakeForFrame(displayId) {
    const session = active
    if (!session || !usesDisplay(session.mode) || session.captureMethod === 'thumbnail' ||
        session.displayId !== displayId || session.ticking || now() < captureAfter) return
    clear(timer)
    timer = schedule(() => void tick(session), 0)
    timer?.unref?.()
  }
  screenCapture?.setFrameListener?.(wakeForFrame)

  async function refreshPoweredFixtures(session) {
    const lights = session.lifxFixtures.length ? (await lifx.lights()).lights : []
    if (active !== session) return
    const powered = new Set(lights.filter((entry) => entry.power).map(({ id }) => id))
    session.eligible = session.lifxFixtures.filter((fixture) => {
      const { id } = fixture
      // An included H6076 owns its own segmented stream. Do not couple its
      // eligibility to a LIFX lamp's power state or stale Govee readback;
      // the Govee sender asserts power before writing its segment colors.
      const selfPoweredSegmented = id.startsWith('govee:') && fixture.sku === 'H6076' &&
        fixture.screenProfile === 'govee-h6076-segmented'
      if (powered.has(id) || selfPoweredSegmented) return true
      session.colors.delete(id)
      session.previewColors.delete(id)
      session.failed.delete(id)
      session.samples.delete(id)
      session.zoneSamples.delete(id)
      session.zoneOutputs.delete(id)
      return false
    })
    session.poweredExpires = now() + POWERED_REFRESH_MS
  }

  async function tick(session) {
    if (active !== session || session.ticking) return
    session.ticking = true
    const tickStarted = now()
    const screenSync = usesDisplay(session.mode)
    const instruments = isMusicMode(session.mode)
    try {
      if (screenSync && tickStarted < captureAfter) return
      if (!session.routedAudio && ['audio', 'visualizer'].includes(session.mode) && now() - session.audioAt > 2200) {
        stop(session.roomId)
        return
      }
      if ((!screenSync && !instruments && !session.routedAudio) || session.poweredExpires === -Infinity) {
        await refreshPoweredFixtures(session)
      } else if (!session.poweredRefresh && now() >= session.poweredExpires) {
        session.poweredRefresh = refreshPoweredFixtures(session).catch(() => {
          session.poweredExpires = now() + POWERED_REFRESH_MS
        }).finally(() => { session.poweredRefresh = undefined })
      }
      if (active !== session) return
      const eligible = session.eligible
      session.updating = eligible.length
      let frame
      if (screenSync && now() < captureAfter) return
      if (screenSync && session.updating) {
        const captureStarted = now()
        frame = session.captureMethod !== 'thumbnail' && screenCapture ? screenCapture.takeFrame(session.displayId, session.captureMethod) : null
        if (frame === undefined) return
        if (frame === null) {
          const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: THUMBNAIL })
          const source = sources.find((entry) => entry.display_id === session.displayId)
          if (!source?.thumbnail || source.thumbnail.isEmpty()) throw new Error('The selected display is unavailable for screen sync.')
          frame = readFrame(source.thumbnail)
          session.captureMode = session.captureMethod === 'thumbnail' ? 'thumbnail' : 'fallback'
          session.captureProducer = undefined
          session.captureMs = now() - captureStarted
        } else {
          session.captureMode = 'stream'
          session.captureProducer = frame.producer
          session.captureMs = undefined
        }
        const captured = frame.capturedAt ?? now()
        if (session.lastCaptured !== undefined) session.frameIntervalMs = captured - session.lastCaptured
        session.lastCaptured = captured
      }
      if (active !== session) return
      const elapsed = (now() - session.started) / 1000 * session.tempo
      if (session.musicScreen && !session.musicScreenPending && now() >= session.musicScreenNext) {
        session.musicScreenNext = now() + SCREEN_TICK_MS
        session.musicScreenPending = Promise.resolve().then(() =>
          desktopCapturer.getSources({ types: ['screen'], thumbnailSize: THUMBNAIL })).then(sources => {
          const thumbnail = sources.find(entry => entry.display_id === session.displayId)?.thumbnail
          if (active === session && thumbnail && !thumbnail.isEmpty()) session.musicFrame = readFrame(thumbnail)
        }).catch(() => {}).finally(() => { session.musicScreenPending = undefined })
      }
      const direct = session.mode === 'screen'
      const smoothScene = !screenSync && !isSoundMode(session.mode) && !session.routedAudio
      const palette = session.mode === 'concert' && frame ? concertPalette(frame) : []
      if (session.routedAudio && !instruments && tickStarted - session.audioAt > 350) session.bands = [0, 0, 0]
      const commands = eligible.flatMap((fixture) => {
        if (instruments) {
          if (session.pending.has(fixture.id)) return []
          const channel = ROOM_MUSIC_CHANNELS[fixture.musicChannel]
          const signal = session.musicSignals.get(fixture.musicChannel)
          const previous = session.colors.get(fixture.id)
          const age = signal ? tickStarted - signal.at : Infinity
          if (signal && fixture.lastSignal !== signal) {
            const previous = fixture.lastSignal
            const lingering = previous ? (fixture.gatedTail ?? 0) * Math.exp(-(signal.at - previous.at) / 170) : 0
            const threshold = fixture.musicTrigger * (fixture.gateOpen && channel.stem ? .75 : 1)
            fixture.gateOpen = signal.level >= threshold
            fixture.gatedTail = Math.max(lingering, fixture.gateOpen ? signal.level * .42 : 0)
            fixture.lastSignal = signal
          }
          const directLevel = age < channel.hold && fixture.gateOpen ? signal.level : 0
          const tail = fixture.musicReverb && signal ? fixture.gatedTail * Math.exp(-Math.max(0, age - channel.hold) / 170) : 0
          const level = clamp(Math.max(directLevel, tail > .012 ? tail : 0) * fixture.musicGain, 0, 1)
          const spatialGain = .88 + .12 * clamp(fixture.z, 0, 1)
          const brightness = session.minimum + level * (session.strength * 100 - session.minimum) * spatialGain
          if (brightness === 0 && previous?.brightness === 0 && fixture.screenProfile !== 'govee-h6076-segmented') return []
          let color = { hue: channel.hue, saturation: 90 }
          if (fixture.musicColor === 'custom' && fixture.musicTint) color = fixture.musicTint
          if (fixture.musicColor === 'theme' && session.theme !== 'original') color = themeColor(session.theme, fixture, elapsed)
          if (fixture.musicColor === 'screen' && session.musicFrame) {
            const position = screenPosition(fixture, session.screenPlacement)
            color = sampleFrameZone(session.musicFrame, position.x, position.y, session.samples.get(fixture.id), 1,
              samplingRegion(fixture, session.screenPlacement, 1))
            session.samples.set(fixture.id, color)
          }
          if (fixture.musicColor === 'notes') color.hue = signal?.note != null ? signal.note * 30 : previous?.hue ?? channel.hue
          const { hue, saturation } = color
          if (fixture.screenProfile === 'govee-h6076-segmented') {
            const zones = H6076_SEGMENT_COUNT
            const screenBands = fixture.musicColor === 'screen' && session.musicFrame
              ? samplingBands(fixture, session.screenPlacement, 1, zones, fixture.segmentFirst, 1) : undefined
            const output = Array.from({ length: zones }, (_, index) => {
              const z = goveeSegmentHeight(fixture, index, zones, session.roomHeight)
              const virtual = { ...fixture, z }
              let segmentColor = color
              if (fixture.musicColor === 'theme' && session.theme !== 'original') segmentColor = themeColor(session.theme, virtual, elapsed)
              else if (screenBands?.[index]) segmentColor = sampleFrameZone(session.musicFrame, screenBands[index].x,
                screenBands[index].y, undefined, 1, screenBands[index])
              const verticalTint = fixture.musicColor === 'notes' ? (z - fixture.z) * 44 : 0
              const verticalLevel = .9 + .1 * z
              return { hue: wrapHue((segmentColor.hue ?? hue) + verticalTint),
                saturation: clamp(segmentColor.saturation ?? saturation, 0, 100),
                brightness: clamp(brightness * verticalLevel, session.minimum, session.strength * 100) }
            })
            const last = session.zoneOutputs.get(fixture.id)
            if (last && output.every((zone, index) => closeScreenRgb(zone, last.colors[index], 0))) return []
            session.pending.add(fixture.id)
            return [async () => {
              try {
                if (active !== session) return
                if (await lifx.sendScreenSegments({ id: fixture.id, colors: output })) {
                  const sentAt = now()
                  const representative = output[Math.floor(output.length / 2)]
                  session.zoneOutputs.set(fixture.id, { colors: output, sentAt })
                  session.colors.set(fixture.id, { ...representative, sentAt })
                  session.previewColors.set(fixture.id, { ...representative,
                    zones: fixture.segmentFirst === 'top' ? output.slice().reverse() : output })
                  session.failed.delete(fixture.id)
                }
              } catch {
                session.failed.add(fixture.id)
              } finally {
                session.pending.delete(fixture.id)
              }
            }]
          }
          if (previous && Math.abs(previous.hue - hue) < 1 && Math.abs(previous.saturation - saturation) < 1 &&
              Math.abs(previous.brightness - brightness) < 2 &&
              (brightness !== session.minimum || previous.brightness === brightness)) return []
          session.pending.add(fixture.id)
          return [async () => {
            try {
              if (active !== session) return
              const transitionMs = previous && brightness < previous.brightness ? channel.releaseMs ?? 0 : 0
              if (await lifx.sendScreenColor({ id: fixture.id, brightness, color: { hue, saturation } },
                transitionMs, { smooth: transitionMs > 0, blackout: true })) {
                session.colors.set(fixture.id, { hue, saturation, brightness })
                session.previewColors.set(fixture.id, { hue, saturation, brightness })
                session.failed.delete(fixture.id)
              }
            } catch {
              session.failed.add(fixture.id)
            } finally {
              session.pending.delete(fixture.id)
            }
          }]
        }
        if (session.pending.has(fixture.id) && fixture.screenProfile !== 'govee-h6076-segmented') return []
        if (fixture.screenProfile === 'govee-h6076-segmented') {
          if (!direct) {
            const previousOutput = session.zoneOutputs.get(fixture.id)
            // Keep H6076 scene output at its direct target; do not interpolate
            // colors in the app before sending them to the lamp.
            const zones = H6076_SEGMENT_COUNT
            const firstAtTop = fixture.segmentFirst === 'top'
            const output = Array.from({ length: zones }, (_, index) => {
              const heightPosition = goveeSegmentHeight(fixture, index, zones, session.roomHeight)
              const localSegmentHeight = fixture.segmentFirst === 'top'
                ? 1 - (index + .5) / zones : (index + .5) / zones
              const virtual = { ...fixture, z: heightPosition, segmentHeight: localSegmentHeight }
              const target = sceneColor(session.mode, virtual, elapsed, session.bands, palette, session.concert)
              if (session.theme !== 'original') {
                const themed = themeColor(session.theme, virtual, elapsed)
                target.hue = themed.hue
                target.saturation = themed.saturation
                if (Number.isFinite(themed.brightness)) target.brightness = themed.brightness
              }
              const candlelightBrightness = session.theme === 'candlelight'
                ? 18 + 48 * (.5 + .5 * Math.sin(elapsed * .42 + heightPosition * 3.2 + fixture.x * 1.7))
                : target.brightness
              const sunsetBreath = session.theme === 'sunset' || session.mode === 'sunset'
                ? .90 + .10 * Math.sin(elapsed * .8 + fixture.x * 2 + localSegmentHeight * 2) : 1
              return { hue: wrapHue(target.hue), saturation: clamp(target.saturation, 0, 100),
                brightness: clamp((candlelightBrightness ?? 75) * sunsetBreath * session.strength, session.minimum, session.strength * 100) }
            })
            const last = previousOutput
            // Animated themes stream only changed segment colors. Screen sync
            // uses a periodic full-frame refresh below to recover missed UDP
            // writes without flooding the lamp with identical frames.
            if (last && output.every((color, index) => closeScreenRgb(color, last.colors[index], 0)) &&
                now() - last.sentAt < GOVEE_SEGMENT_REFRESH_MS) return []
            session.pending.add(fixture.id)
            return [async () => {
              try {
                if (active !== session) return
                const sent = await lifx.sendScreenSegments({ id: fixture.id, colors: output })
                if (sent) {
                  const sentAt = now()
                  session.zoneOutputs.set(fixture.id, { colors: output, sentAt })
                  session.previewColors.set(fixture.id, { ...output[Math.floor(output.length / 2)],
                    zones: firstAtTop ? output.slice().reverse() : output })
                  session.colors.set(fixture.id, { ...output[Math.floor(output.length / 2)], sentAt })
                  session.failed.delete(fixture.id)
                }
              } catch {
                session.failed.add(fixture.id)
              } finally {
                session.pending.delete(fixture.id)
              }
            }]
          }
          if (!frame) return []
          const verticalScale = fixture.sku === 'H6076' ? 1 : session.samplingScale
          const sampleRegion = samplingRegion(fixture, session.screenPlacement, session.samplingScale, verticalScale)
          const count = H6076_SEGMENT_COUNT
          const bands = samplingBands(fixture, session.screenPlacement, session.samplingScale, count, fixture.segmentFirst, verticalScale)
          // Each H6076 zone represents a separate vertical slice of the screen.
          // Do not apply the single-light previous-color hysteresis here: it can
          // make a small, sharp color change (such as a red test block) wait for
          // that color to dominate the whole slice before the corresponding LEDs
          // react. Send each sampled zone directly for responsive screen sync.
          const sampled = bands.map((band) => sampleFrameZone(frame, band.x, band.y, undefined,
            session.samplingScale, band))
          session.zoneSamples.set(fixture.id, sampled)
          session.samples.set(fixture.id, sampled[Math.floor(sampled.length / 2)] || { hue: 0, saturation: 0, brightness: 3 })
          const output = sampled.map((sample) => {
            return sample.brightness <= SCREEN_BLACK_THRESHOLD ? { hue: 200, saturation: 5, brightness: 0 }
              : sample.saturation <= 12 ? { hue: 200, saturation: 5,
                brightness: clamp(sample.brightness * session.strength, session.minimum, session.strength * 100) }
                : { hue: sample.hue, saturation: sample.saturation,
                  brightness: clamp(sample.brightness * session.strength, session.minimum, session.strength * 100) }
          })
          const last = session.zoneOutputs.get(fixture.id)
          const unchanged = last && output.every((color, index) => closeScreenRgb(color, last.colors[index]))
          // Refresh unchanged frames periodically, including black.
          const newlyBlack = last && output.some((color, index) =>
            color.brightness === 0 && last.colors[index]?.brightness > 0)
          if (unchanged && !newlyBlack && now() - last.sentAt < GOVEE_SEGMENT_REFRESH_MS) return []
          session.pending.add(fixture.id)
          return [async () => {
            try {
              if (active !== session) return
              const sent = await lifx.sendScreenSegments({ id: fixture.id, colors: output, force: true })
              if (sent) {
                const sentAt = now()
                if (last) session.bulbIntervalMs = sentAt - last.sentAt
                session.zoneOutputs.set(fixture.id, { colors: output, sentAt })
                session.previewColors.set(fixture.id, { ...output[Math.floor(output.length / 2)],
                  zones: fixture.segmentFirst === 'top' ? output.slice().reverse() : output })
                session.colors.set(fixture.id, { ...output[Math.floor(output.length / 2)], sentAt })
                session.failed.delete(fixture.id)
              }
            } catch {
              session.failed.add(fixture.id)
            } finally {
              session.pending.delete(fixture.id)
            }
          }]
        }
        const position = direct && screenPosition(fixture, session.screenPlacement)
        const verticalScale = fixture.sku === 'H6076' ? 1 : session.samplingScale
        const region = direct && samplingRegion(fixture, session.screenPlacement, session.samplingScale, verticalScale)
        let next = direct ? sampleFrameZone(frame, position.x, position.y, session.samples.get(fixture.id), session.samplingScale, region)
          : sceneColor(session.mode, fixture, elapsed, session.bands, palette, session.concert)
        if (!usesDisplay(session.mode) && session.theme !== 'original') {
          const color = themeColor(session.theme, fixture, elapsed)
          next.hue = color.hue
          next.saturation = color.saturation
          if (Number.isFinite(color.brightness)) next.brightness = color.brightness
        }
        if (frame) session.samples.set(fixture.id, { ...next })
        if (direct && next.saturation <= 12) {
          next.hue = 0
          next.saturation = 0
          next.kelvin = SCREEN_WHITE_KELVIN
        }
        const previous = session.colors.get(fixture.id)
        if (screenSync && !direct && previous && now() - previous.sentAt < MIN_BULB_INTERVAL_MS) return []
        if (screenSync && previous) {
          const unchanged = direct ? screenColorNoise(previous, next)
            : previous.hue === next.hue && previous.saturation === next.saturation && previous.brightness === next.brightness
          if (unchanged && now() - previous.sentAt < SCREEN_COLOR_REFRESH_MS) return []
        }
        // Dark or nearly gray samples have no stable hue.
        if (!screenSync && next.saturation < 9 && previous) next.hue = previous.hue
        if (smoothScene && previous) next = easeSceneColor(previous, next, now() - previous.sentAt)
        if (previous && !direct && !smoothScene) {
          const offset = ((next.hue - previous.hue + 540) % 360) - 180
          const response = session.routedAudio ? .9 : screenSync ? .65 : .57
          if (!screenSync) {
            next.hue = wrapHue(previous.hue + offset * response)
            next.saturation = previous.saturation + (next.saturation - previous.saturation) * .55
          }
          if (!screenSync || palette.length) next.brightness = previous.brightness + (next.brightness - previous.brightness) * response
          if (!screenSync && Math.abs(offset) < 3 && Math.abs(previous.saturation - next.saturation) < 2 &&
              Math.abs(previous.brightness - next.brightness) < 2) return []
        }
        session.pending.add(fixture.id)
        return [async () => {
          try {
            if (active !== session) return
            const dark = direct ? next.brightness <= 3 : screenSync && !palette.length
            const change = { id: fixture.id, brightness: dark ? 0 :
              clamp(next.brightness * session.strength, session.minimum, session.strength * 100),
              color: { hue: next.hue, saturation: next.saturation, kelvin: next.kelvin } }
            if (screenSync) {
              const capturedInterval = session.frameIntervalMs ?? SCREEN_TICK_MS
              const interval = clamp(capturedInterval, MIN_BULB_INTERVAL_MS, MAX_BULB_FADE_MS)
              const sentAt = now()
              const transitionMs = direct ? screenSyncTransition(previous, capturedInterval) : screenTransition(previous, next, interval)
              if (await lifx.sendScreenColor(change, transitionMs, { smooth: false })) {
                if (previous && (previous.hue !== next.hue || previous.saturation !== next.saturation || previous.brightness !== next.brightness)) {
                  session.bulbIntervalMs = sentAt - previous.sentAt
                }
                session.colors.set(fixture.id, { ...next, sentAt })
                session.previewColors.set(fixture.id, { ...change.color, brightness: change.brightness })
              }
            } else if (session.routedAudio) {
              if (await lifx.sendScreenColor(change, 0)) {
                session.colors.set(fixture.id, next)
                session.previewColors.set(fixture.id, { ...change.color, brightness: change.brightness })
              }
            } else if (smoothScene) {
              // The scene loop runs at 60 Hz. Send each LIFX update over one
              // frame so the lamp interpolates continuously instead of
              // receiving queued 250 ms commands every 200 ms.
              const sentAt = now()
              const transitionMs = clamp(Math.round(sentAt - (previous?.sentAt ?? sentAt - EFFECT_TICK_MS)), 8, 40)
              if (await lifx.sendScreenColor(change, transitionMs)) {
                session.colors.set(fixture.id, { ...next, sentAt })
                session.previewColors.set(fixture.id, { ...change.color, brightness: change.brightness })
              }
            } else {
              await lifx.setLight(change)
              session.colors.set(fixture.id, next)
              session.previewColors.set(fixture.id, { ...change.color, brightness: change.brightness })
            }
            session.failed.delete(fixture.id)
          } catch {
            session.failed.add(fixture.id)
          } finally {
            session.pending.delete(fixture.id)
          }
        }]
      })
      const sending = Promise.all(commands.map((send) => send()))
      if (!screenSync && !instruments && !session.routedAudio) await sending
      if (active === session) lastError = ''
    } catch (error) {
      if (active === session) {
        lastError = error?.message || 'Room lighting is unavailable.'
        if (screenSync) stop(session.roomId)
      }
    } finally {
      session.ticking = false
      queue(session, now() - tickStarted)
    }
  }

  function samplingScale(percent) {
    if (!Number.isFinite(percent) || percent < 50 || percent > 300) throw new Error('Sampling area must be between 50% and 300%.')
    return percent / 100
  }

  function setSamplingArea({ roomId, percent } = {}) {
    if (active?.mode !== 'screen' || active.roomId !== roomId) return false
    active.samplingScale = samplingScale(percent)
    return true
  }

  function start({ roomId, mode, theme = 'original', screenDefault = false, displayId, fixtures, screenPlacement, roomHeight = 2.5, samplingArea = 100, captureMethod = 'thumbnail', concertStyle = 'auto', strength = .6, minimum = 5, tempo = 1, routedAudio = false } = {}) {
    screenDefault = mode === 'screen' && screenDefault === true
    if (screenDefault) {
      samplingArea = 100
      captureMethod = fixtures?.some((fixture) => fixture?.sku === 'H6076' && fixture.includeInEffect !== false)
        ? 'stream60' : 'frame'
    }
    if (theme !== 'original' && !['aurora', 'dusk', ...Object.keys(LIGHT_THEMES), ...Object.keys(COLOR_PALETTES)].includes(theme)) {
      throw new Error('Choose a room color theme.')
    }
    if (typeof roomId !== 'string' || !/^[\w-]{1,100}$/.test(roomId) || !MODES.has(mode)) {
      throw new Error('Choose a room lighting effect.')
    }
    if (!Array.isArray(fixtures) || !fixtures.length || fixtures.length > LIMIT || fixtures.some((light) =>
      !light || typeof light.id !== 'string' || (light.id !== MONSTER_ID && !lampId.test(light.id)) ||
      ['x', 'y'].some((key) => !Number.isFinite(light[key]) || light[key] < 0 || light[key] > 2.5) ||
      !Number.isFinite(light.z) || light.z < 0 || light.z > 1 ||
      (light.includeInEffect !== undefined && typeof light.includeInEffect !== 'boolean'))) {
      throw new Error('Place one to sixteen discovered LIFX or Govee lights in the room.')
    }
    if (!fixtures.some(({ id, includeInEffect }) => id !== MONSTER_ID && includeInEffect !== false)) {
      throw new Error('Place a LIFX light to start the room effect, or add a Govee light. Monster Neon control is disabled.')
    }
    if (usesDisplay(mode) && (!(desktopCapturer || screenCapture) || !displays().some(({ id }) => id === displayId))) {
      throw new Error('Choose an available display for screen sync.')
    }
    if (usesDisplay(mode) && screenPlacement !== undefined) {
      const { left, right, bottom, top } = screenPlacement ?? {}
      if (![left, right, bottom, top].every(Number.isFinite) || left >= right || bottom >= top) {
        throw new Error('Check the TV position and dimensions in Room Studio.')
      }
    }
    if (!Number.isFinite(strength) || strength < .05 || strength > 1 || !Number.isFinite(minimum) || minimum < 0 || minimum > strength * 100 || !Number.isFinite(tempo) || tempo < .02 || tempo > 2) {
      throw new Error('Choose a valid effect intensity and speed.')
    }
    if (!Number.isFinite(roomHeight) || roomHeight < .1 || roomHeight > 100) throw new Error('Choose a valid room height.')
    if (fixtures.some(fixture => fixture.screenProfile === 'govee-h6076-segmented' &&
        (!fixture.id.startsWith('govee:') || (fixture.sku && fixture.sku !== 'H6076') ||
          !Number.isInteger(fixture.segmentZones ?? H6076_SEGMENT_COUNT) || (fixture.segmentZones ?? H6076_SEGMENT_COUNT) < 1 || (fixture.segmentZones ?? H6076_SEGMENT_COUNT) > H6076_SEGMENT_COUNT ||
          !['bottom', 'top'].includes(fixture.segmentFirst)))) {
      throw new Error('Choose valid H6076 segment settings (1–7 color zones and a vertical order).')
    }
    if (mode === 'screen' && captureMethod === 'thumbnail' && fixtures.some(fixture => fixture.screenProfile === 'govee-h6076-segmented')) {
      throw new Error('Experimental H6076 segmented output requires a frame-driven or continuous 30/60 fps capture mode.')
    }
    if (fixtures.some(fixture => fixture.sampleRegion !== undefined && !normalizeRegion(fixture.sampleRegion))) {
      throw new Error('Choose a box or circle with valid sampling dimensions.')
    }
    const unique = new Map(fixtures.map(({ id, label, x, y, z, screenX, screenY, sampleRegion, includeInEffect, screenProfile, sku,
      segmentZones, segmentFirst, musicChannel, stemColor, stemTint, stemSensitivity, visualReverb, visualTrigger }) => [id, { id, x, y, z, musicChannel,
      label: typeof label === 'string' ? label : '',
      musicReverb: visualReverb === true,
      musicTrigger: Number.isFinite(visualTrigger) ? clamp(visualTrigger, 0, 100) / 100 : 0,
      musicColor: mode === 'stem-lights' && ['fixed', 'custom', 'theme', 'screen'].includes(stemColor) ? stemColor : 'notes',
      musicTint: typeof stemTint === 'string' && /^#[\da-f]{6}$/i.test(stemTint)
        ? rgbColor(...stemTint.slice(1).match(/../g).map(value => parseInt(value, 16))) : undefined,
      musicGain: mode === 'stem-lights' && Number.isFinite(stemSensitivity) ? clamp(stemSensitivity, 25, 100) / 100 : 1,
      includeInEffect: includeInEffect !== false,
      sku: id.startsWith('govee:') && sku === 'H6076' ? 'H6076' : undefined,
      screenProfile: id.startsWith('govee:') && sku === 'H6076' ? 'govee-h6076-segmented'
        : id.startsWith('govee:') && ['govee-h6076-tall', 'govee-h6076-segmented'].includes(screenProfile) ? screenProfile : undefined,
      segmentZones: id.startsWith('govee:') && sku === 'H6076' ? H6076_SEGMENT_COUNT : Number.isInteger(segmentZones) ? segmentZones : 7,
      segmentFirst: segmentFirst === 'top' ? 'top' : 'bottom',
      sampleRegion: normalizeRegion(sampleRegion),
      screenX: Number.isFinite(screenX) ? clamp(screenX, 0, 1) : undefined,
      screenY: Number.isFinite(screenY) ? clamp(screenY, 0, 1) : undefined }]))
    const lifxFixtures = [...unique.values()].filter(({ id, includeInEffect, musicChannel }) =>
      id !== MONSTER_ID && includeInEffect && (!isMusicMode(mode) || (Object.hasOwn(ROOM_MUSIC_CHANNELS, musicChannel) &&
        (mode === 'stem-lights' || !ROOM_MUSIC_CHANNELS[musicChannel].stem))))
    if (!lifxFixtures.length) throw new Error('Assign an enabled light to a music channel.')
    const musicScreen = mode === 'stem-lights' && lifxFixtures.some(fixture => fixture.musicColor === 'screen')
    if (musicScreen && (!desktopCapturer || !displays().some(({ id }) => id === displayId))) {
      throw new Error('Choose an available display for Live Mix screen colors.')
    }
    const scale = mode === 'screen' ? samplingScale(samplingArea) : 1
    stop()
    lastError = ''
    active = { roomId, mode, displayId, screenPlacement, roomHeight, samplingScale: scale, captureMethod: ['frame', 'stream', 'frame60', 'stream60'].includes(captureMethod) ? captureMethod : 'thumbnail',
      concert: { seed: Math.floor(Math.random() * 2147483648), style: ['smooth', 'energetic'].includes(concertStyle) ? concertStyle : 'auto' },
      lifxFixtures, musicSignals: new Map(), musicScreen, musicScreenNext: 0, routedAudio,
      strength, minimum, tempo, theme, screenDefault, started: now(),
      audioAt: now() + (mode === 'instruments' ? 7000 : 0), audioSampleAt: now(), bands: [0, 0, 0],
      updating: 0, colors: new Map(), previewColors: new Map(), samples: new Map(), zoneSamples: new Map(), zoneOutputs: new Map(),
      pending: new Set(), failed: new Set(), eligible: [], poweredExpires: -Infinity }
    queue(active)
    return status()
  }

  function pushInstruments({ roomId, signals, source = 'instruments' } = {}) {
    if (active?.roomId !== roomId || !isMusicMode(source) || active?.mode !== source || !signals || typeof signals !== 'object') return false
    const timestamp = now()
    for (const channel of Object.keys(ROOM_MUSIC_CHANNELS)) {
      const signal = signals[channel]
      if (!signal || !Number.isFinite(signal.level) || signal.level < 0 || signal.level > 1) continue
      const note = Number.isInteger(signal.note) && signal.note >= 0 && signal.note < 12 ? signal.note : null
      active.musicSignals.set(channel, { at: timestamp, level: signal.level, note })
    }
    active.audioAt = timestamp
    return true
  }

  function setLightResponse({ roomId, id, channel, enabled, trigger, sensitivity } = {}) {
    if (active?.roomId !== roomId || !isMusicMode(active.mode) ||
        (typeof enabled !== 'boolean' && !Number.isFinite(trigger) && !Number.isFinite(sensitivity))) return false
    const fixture = active.lifxFixtures.find(light => light.id === id && light.musicChannel === channel)
    if (!fixture) return false
    if (typeof enabled === 'boolean') fixture.musicReverb = enabled
    if (Number.isFinite(sensitivity) && active.mode === 'stem-lights') fixture.musicGain = clamp(sensitivity, 25, 100) / 100
    if (Number.isFinite(trigger)) {
      fixture.musicTrigger = clamp(trigger, 0, 100) / 100
      fixture.gateOpen = false
      fixture.gatedTail = 0
      fixture.lastSignal = undefined
    }
    return true
  }

  function pushAudio({ roomId, bands } = {}) {
    if (active?.roomId !== roomId || !['audio', 'visualizer'].includes(active?.mode)) return false
    if (!Array.isArray(bands) || bands.length !== 3 || bands.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) {
      throw new Error('Invalid audio visualization levels.')
    }
    const timestamp = now()
    const elapsed = Math.max(0, timestamp - active.audioSampleAt)
    active.bands = active.bands.map((previous, index) => {
      const value = bands[index]
      const timeConstant = active.routedAudio
        ? (value > previous ? .012 : .075) : (value > previous ? .055 : .24)
      const response = 1 - Math.exp(-elapsed / (timeConstant * 1000))
      return previous + (value - previous) * response
    })
    active.audioSampleAt = timestamp
    active.audioAt = timestamp
    return true
  }

  function deferScreenCapture() {
    captureAfter = now() + OVERLAY_REVEAL_GRACE_MS
  }

  return { start, stop, status, preview, displays, pushAudio, pushInstruments, setLightResponse, deferScreenCapture, setSamplingArea }
}

module.exports = { createLifxRoomEngine, sampleZone, sceneColor, concertPalette }
