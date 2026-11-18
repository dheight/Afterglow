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

  function normalizeRegion(region) {
    if (!region || !['box', 'circle'].includes(region.shape) ||
        !Number.isFinite(region.width) || !Number.isFinite(region.height)) return undefined;
    const width = clamp(region.width, .02, 1);
    return { shape: region.shape, width, height: region.shape === 'circle' ? width * 16 / 9 : clamp(region.height, .02, 1) };
  }

  function samplingRegion(fixture, placement, scale = 1) {
    const center = screenPosition(fixture, placement);
    const explicit = normalizeRegion(fixture.sampleRegion);
    const edge = Math.min(center.x, center.y, 1 - center.x, 1 - center.y) <= .1;
    // Keep the visible region at least two pixels wide on the 96×54 analysis grid.
    const width = Math.max(2 / 96, (explicit?.width ?? (edge ? .34 : .30)) * scale);
    const height = explicit?.shape === 'circle' ? width * 16 / 9
      : Math.max(2 / 54, (explicit?.height ?? (edge ? .34 : .30)) * scale);
    const radiusX = width / 2, radiusY = height / 2;
    return { x: center.x, y: center.y, shape: explicit?.shape || 'box', explicit: Boolean(explicit),
      radiusX, radiusY,
      left: clamp(center.x - radiusX, 0, 1), right: clamp(center.x + radiusX, 0, 1),
      top: clamp(center.y - radiusY, 0, 1), bottom: clamp(center.y + radiusY, 0, 1) };
  }

  function contains(region, x, y) {
    if (x < region.left || x > region.right || y < region.top || y > region.bottom) return false;
    return region.shape !== 'circle' || ((x - region.x) / region.radiusX) ** 2 + ((y - region.y) / region.radiusY) ** 2 <= 1;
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

  return { screenPosition, normalizeRegion, samplingRegion, contains, hitTestMarker };
});
