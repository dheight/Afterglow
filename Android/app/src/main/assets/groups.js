'use strict';

window.AfterglowGroups = (() => {
  const items = (layout, widget) => widget.groupId
    ? layout.widgets.filter((entry) => entry.groupId === widget.groupId)
    : [widget];

  function active(layout, widget) {
    const members = items(layout, widget);
    return members.find((entry) => entry.id === layout.groups?.[widget.groupId]?.activeId) || members[0];
  }

  function activate(layout, widget) {
    if (widget.groupId) {
      layout.groups ??= {};
      layout.groups[widget.groupId] = { activeId: widget.id };
    }
    return widget;
  }

  function detach(layout, widget) {
    const id = widget.groupId;
    if (!id) return widget;
    const remaining = items(layout, widget).filter((entry) => entry !== widget);
    delete widget.groupId;
    if (remaining.length > 1) {
      if (!remaining.some((entry) => entry.id === layout.groups?.[id]?.activeId)) activate(layout, remaining[0]);
    } else {
      if (remaining[0]) delete remaining[0].groupId;
      if (layout.groups) delete layout.groups[id];
    }
    return widget;
  }

  function merge(layout, source, target) {
    if (source === target || (source.groupId && source.groupId === target.groupId)) return source;
    const previousGroup = source.groupId;
    const moving = items(layout, source);
    const groupId = target.groupId || crypto.randomUUID();
    for (const entry of moving) entry.groupId = groupId;
    target.groupId = groupId;
    if (previousGroup && layout.groups) delete layout.groups[previousGroup];
    return activate(layout, source);
  }

  return { items, active, merge, detach, activate, remove: detach };
})();
