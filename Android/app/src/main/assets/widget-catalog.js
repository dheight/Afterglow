'use strict';

(function exposeWidgetCatalog(root, factory) {
  const catalog = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = catalog;
  else root.AfterglowWidgetCatalog = catalog;
})(globalThis, () => Object.freeze({
  entryAction() {
    return 'add';
  },
  layoutTabAction(focus, selectedId, activeId) {
    return focus === 'overview' || selectedId !== activeId ? 'activate' : 'refit';
  },
  showEmptyLayoutPrompt(focus, widgetCount) {
    return focus !== 'overview' && widgetCount === 0;
  },
  roomStudioMountTarget(cards, activeLayoutId, popupOwner) {
    if (popupOwner?.live && popupOwner.host?.isConnected) return popupOwner.host;
    const healthy = (Array.isArray(cards) ? cards : []).filter((entry) => entry?.host?.isConnected);
    return healthy.find((entry) => entry.visible && entry.layoutId === activeLayoutId)?.host ?? healthy[0]?.host ?? null;
  },
  roomStudioNeedsRender(ready, childCount) {
    return ready !== true || childCount === 0;
  },
  roomStudioPopupOwnsContent(popup, content) {
    try { return Boolean(popup && !popup.closed && content && popup.document.body.contains(content)); }
    catch { return false; }
  },
  layoutLocalBounds(widgets, { minWidth = 960, minHeight = 640, minWidgetWidth = 112,
    minWidgetHeight = 72, paddingX = 32, paddingTop = 42, paddingBottom = 32 } = {}) {
    const entries = Array.isArray(widgets) ? widgets : [];
    const left = Math.min(0, ...entries.map((widget) => Number.isFinite(widget.x) ? widget.x : 0)) - paddingX;
    const top = Math.min(0, ...entries.map((widget) => Number.isFinite(widget.y) ? widget.y : 0)) - paddingTop;
    const right = Math.max(minWidth, ...entries.map((widget) => (Number.isFinite(widget.x) ? widget.x : 0) +
      Math.max(minWidgetWidth, Number.isFinite(widget.width) ? widget.width : minWidgetWidth) + paddingX));
    const bottom = Math.max(minHeight, ...entries.map((widget) => (Number.isFinite(widget.y) ? widget.y : 0) +
      Math.max(minWidgetHeight, Number.isFinite(widget.height) ? widget.height : minWidgetHeight) + paddingBottom));
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  },
  layoutRegionBounds(entry, options) {
    if (!entry) return undefined;
    const origin = entry.region ?? { x: 0, y: 0 };
    const local = this.layoutLocalBounds(entry.widgets, options);
    return { x: origin.x + local.left, y: origin.y + local.top, width: local.width, height: local.height,
      right: origin.x + local.right, bottom: origin.y + local.bottom };
  },
  withWidgetInstance(widgets, widget) {
    if (!Array.isArray(widgets) || !widget || typeof widget.id !== 'string' ||
        widgets.some((entry) => entry?.id === widget.id)) return undefined;
    return [...widgets, widget];
  },
  emptyLayoutBounds(bounds) {
    if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y) ||
        !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) return undefined;
    return { x: bounds.x, y: bounds.y, width: Math.max(1, bounds.width), height: Math.max(1, bounds.height) };
  },
  firstWidgetPosition(bounds, widget) {
    if (!bounds || !widget || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y) ||
        !Number.isFinite(bounds.right) || !Number.isFinite(bounds.bottom)) return undefined;
    const pad = 32;
    const x = widget.width + pad * 2 <= bounds.width
      ? bounds.x + pad
      : bounds.x + (bounds.width - widget.width) / 2;
    const y = widget.height + pad * 2 <= bounds.height
      ? bounds.y + pad
      : bounds.y + (bounds.height - widget.height) / 2;
    return { x, y };
  },
  overviewWidgetPosition(bounds, region, widget) {
    if (!bounds || !widget || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y) ||
        !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) return undefined;
    const originX = Number.isFinite(region?.x) ? region.x : 0;
    const originY = Number.isFinite(region?.y) ? region.y : 0;
    return {
      x: bounds.x + (bounds.width - widget.width) / 2 - originX,
      y: bounds.y + (bounds.height - widget.height) / 2 - originY,
    };
  },
  targetLayout(layouts, targetId) {
    if (!Array.isArray(layouts) || typeof targetId !== 'string') return undefined;
    return layouts.find((entry) => entry?.id === targetId);
  },
  uniqueLayoutIds(layouts, createId) {
    if (!Array.isArray(layouts) || typeof createId !== 'function') return [];
    const used = new Set();
    return layouts.map((entry) => {
      if (!entry || typeof entry.id !== 'string' || !used.has(entry.id)) {
        if (typeof entry?.id === 'string') used.add(entry.id);
        return entry;
      }
      let id;
      do { id = createId(); } while (typeof id !== 'string' || used.has(id));
      used.add(id);
      return { ...entry, id };
    });
  },
  uniqueWidgetIds(layouts, createId) {
    if (!Array.isArray(layouts) || typeof createId !== 'function') return [];
    const used = new Set();
    return layouts.map((layout) => ({
      ...layout,
      widgets: (Array.isArray(layout?.widgets) ? layout.widgets : []).map((widget) => {
        if (!widget || typeof widget.id !== 'string' || !used.has(widget.id)) {
          if (typeof widget?.id === 'string') used.add(widget.id);
          return widget;
        }
        let id;
        do { id = createId(); } while (typeof id !== 'string' || used.has(id));
        used.add(id);
        return { ...widget, id };
      }),
    }));
  },
  freshLayoutId(layouts, createId) {
    const used = new Set((Array.isArray(layouts) ? layouts : []).map((entry) => entry?.id).filter((id) => typeof id === 'string'));
    let id;
    do { id = createId(); } while (typeof id !== 'string' || used.has(id));
    return id;
  },
  additionSucceeded(beforeCount, afterCount, added) {
    return added === true && Number.isInteger(beforeCount) && Number.isInteger(afterCount) && afterCount === beforeCount + 1;
  },
  canvasWidgets(widgets, { overview = false, isEnabled = () => true, isPoppedOut = () => false,
    isActiveGroupMember = () => true } = {}) {
    return (Array.isArray(widgets) ? widgets : []).filter((widget) => {
      if (isPoppedOut(widget)) return false;
      if (!isEnabled(widget.type)) return false;
      if (overview) return true;
      return isActiveGroupMember(widget);
    });
  },
}));
