(function (root, factory) {
  const geometry = factory();
  if (typeof module === 'object' && module.exports) module.exports = geometry;
  else root.AfterglowRoomSampling = geometry;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  function screenPosition({ x, y, z, screenX, screenY }, placement) {
    if (Number.isFinite(screenX) && Number.isFinite(screenY)) {
      return { x: clamp(screenX, 0, 1), y: clamp(screenY, 0, 1) };
    }
    if (placement) {
      return { x: clamp((x - placement.left) / (placement.right - placement.left), 0, 1),
        y: clamp((placement.top - z) / (placement.top - placement.bottom), 0, 1) };
    }
    const horizontal = x * 2 - 1;
    const vertical = (1 - z * 2) * .75;
    const reach = Math.max(Math.abs(horizontal), Math.abs(vertical));
    const edge = Math.min(1 + y, 1 / Math.max(.35, reach));
    return { x: clamp(.5 + horizontal * edge / 2, 0, 1), y: clamp(.5 + vertical * edge / 2, 0, 1) };
  }

  function tallLampScreenPreset(fixture, placement) {
    const position = screenPosition(fixture, placement);
    return {
      screenX: position.x,
      // A floor lamp spans most of the TV's vertical edge, so sample its full
      // height at the same horizontal position instead of anchoring to its base.
      screenY: .5,
      sampleRegion: { shape: 'box', width: .32, height: 1 },
      screenProfile: 'govee-h6076-tall',
    };
  }

  function normalizeRegion(region) {
    if (!region || !['box', 'circle'].includes(region.shape) ||
        !Number.isFinite(region.width) || !Number.isFinite(region.height)) return undefined;
    const width = clamp(region.width, .02, 1);
    return { shape: region.shape, width, height: region.shape === 'circle' ? width * 16 / 9 : clamp(region.height, .02, 1) };
  }

  function samplingRegion(fixture, placement, scale = 1, verticalScale = scale) {
    const center = screenPosition(fixture, placement);
    const explicit = normalizeRegion(fixture.sampleRegion);
    const edge = Math.min(center.x, center.y, 1 - center.x, 1 - center.y) <= .1;
    // Keep the visible region at least two pixels wide on the 96×54 analysis grid.
    const width = Math.max(2 / 96, (explicit?.width ?? (edge ? .34 : .30)) * scale);
    const height = explicit?.shape === 'circle' ? width * 16 / 9
      : Math.max(2 / 54, (explicit?.height ?? (edge ? .34 : .30)) * verticalScale);
    const radiusX = width / 2, radiusY = height / 2;
    return { x: center.x, y: center.y, shape: explicit?.shape || 'box', explicit: Boolean(explicit),
      radiusX, radiusY,
      left: clamp(center.x - radiusX, 0, 1), right: clamp(center.x + radiusX, 0, 1),
      top: clamp(center.y - radiusY, 0, 1), bottom: clamp(center.y + radiusY, 0, 1) };
  }

  function samplingBands(fixture, placement, scale = 1, count = 14, first = 'bottom', verticalScale = scale) {
    if (!Number.isInteger(count) || count < 1 || count > 54) throw new Error('Screen sampling zone count must be between 1 and 54.');
    const base = samplingRegion(fixture, placement, scale, verticalScale);
    return Array.from({ length: count }, (_, packetIndex) => {
      const visualIndex = first === 'top' ? packetIndex : count - packetIndex - 1;
      const top = base.top + (base.bottom - base.top) * visualIndex / count;
      const bottom = base.top + (base.bottom - base.top) * (visualIndex + 1) / count;
      return { x: base.x, y: (top + bottom) / 2, shape: 'box', explicit: true,
        radiusX: base.radiusX, radiusY: Math.max(1e-6, (bottom - top) / 2),
        left: base.left, right: base.right, top, bottom, clipRegion: base, packetIndex, visualIndex };
    });
  }

  function samplingBandCount(region, frameHeight, requested = 14) {
    if (!region || !Number.isFinite(region.top) || !Number.isFinite(region.bottom) || region.bottom <= region.top ||
        !Number.isFinite(frameHeight) || frameHeight < 1 || !Number.isInteger(requested) || requested < 1 || requested > 54) {
      throw new Error('Screen sampling zone count must be between 1 and 54.');
    }
    const availableRows = Math.floor(Math.max(0, region.bottom - region.top) * frameHeight);
    return Math.max(1, Math.min(requested, 54, availableRows));
  }

  function contains(region, x, y) {
    if (x < region.left || x > region.right || y < region.top || y > region.bottom) return false;
    if (region.shape === 'circle' && ((x - region.x) / region.radiusX) ** 2 + ((y - region.y) / region.radiusY) ** 2 > 1) return false;
    return !region.clipRegion || contains(region.clipRegion, x, y);
  }

  function hitTestMarker(markers, x, y, width, height, radius = 14) {
    if (!Array.isArray(markers) || !Number.isFinite(x) || !Number.isFinite(y) ||
        !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 ||
        !Number.isFinite(radius) || radius < 0) return '';
    let nearest = '';
    let nearestDistance = radius ** 2;
    for (const marker of markers) {
      if (!marker || typeof marker.id !== 'string' || !Number.isFinite(marker.x) || !Number.isFinite(marker.y)) continue;
      const distance = ((marker.x - x) * width) ** 2 + ((marker.y - y) * height) ** 2;
      if (distance <= nearestDistance) {
        nearest = marker.id;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  return { screenPosition, tallLampScreenPreset, normalizeRegion, samplingRegion, samplingBands, samplingBandCount, contains, hitTestMarker };
});
