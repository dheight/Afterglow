'use strict';

window.AfterglowRpgWidget = (() => {
  const registry = {
    descend: { title: 'Afterglow: Descend', icon: '⚔', caption: 'A seeded, turn-based dungeon run', category: 'Adventure', width: 1280, height: 820, fullscreenOnAdd: true },
    'descend-3d': { title: 'Afterglow: Descend 3D', icon: '⚔', caption: 'A real-time dungeon encounter', category: 'Adventure', width: 940, height: 680 },
    'descend-world': { title: 'World exploration', icon: '🗺', caption: 'Shared live view of the current map', category: 'Adventure', width: 680, height: 500 },
    'descend-character': { title: 'Character', icon: '🧙', caption: 'Attributes, talents, health and mana', category: 'Adventure', width: 390, height: 430 },
    'descend-inventory': { title: 'Inventory', icon: '🎒', caption: 'Shared equipment and carried items', category: 'Adventure', width: 410, height: 460 },
    'descend-quests': { title: 'Quest journal', icon: '📜', caption: 'Objectives and recent discoveries', category: 'Adventure', width: 400, height: 360 },
    'descend-log': { title: 'Adventure log', icon: '✦', caption: 'Chronicle of this saved run', category: 'Adventure', width: 540, height: 320 },
  };
  const directions = { ArrowUp: [0, -1], w: [0, -1], ArrowRight: [1, 0], d: [1, 0], ArrowDown: [0, 1], s: [0, 1], ArrowLeft: [-1, 0], a: [-1, 0] };
  const abilityIcons = { strike: '⚔️', bolt: '⚡', fireball: '🔥', ward: '🛡️', heal: '🧪', dash: '💨', whirlwind: '🌀', frostNova: '❄️', venomDart: '☠️', piercingShot: '🏹', starfall: '🌠', moonshot: '🌙' };
  const itemIcons = { 'rusty-sword': '⚔️', 'iron-sword': '🗡️', emberblade: '🔥', dawnrender: '🌅', moonstring: '🏹', cinderbrand: '🔥', 'aeon-edge': '🌀', 'red-moon': '🌙', 'dawn-vow': '✨', concordance: '☄️', 'oak-buckler': '🛡️', 'iron-shield': '🛡️', 'leather-cap': '🪖', 'scout-hood': '🥷', 'bronze-helm': '⛑️', 'travel-coat': '🥋', 'chain-shirt': '🦺', 'mystic-robe': '🧥', 'patched-trousers': '👖', 'iron-greaves': '🥾', 'trail-boots': '🥾', 'swift-boots': '👢', 'copper-ring': '💍', 'frost-ring': '💍', 'sunstone-amulet': '📿', 'band-of-mending': '💍', 'king-signet': '👑', 'small-potion': '🧪', 'mana-potion': '🧪', 'greater-potion': '🧴' };
  const actorIcons = { merchant: '🧑‍🌾', healer: '✨', quest: '📜', 'town-gate': '🏠', 'forgotten-temple': '🏛️', 'whispering-grove': '🌳', 'missing-merchant': '🧑‍🌾' };
  const townLandmarkIcons = ['🔥', '🐴', '🏠', '🌳', '⛲', '🏘️'];
  const itemRevealStarted = new Map();
  const actorMark = (actor) => actorIcons[actor.id] ?? actor.glyph ?? '❔';
  const featureMark = (feature, index, isTown) => isTown ? townLandmarkIcons[index] ?? feature.glyph : feature.glyph;
  const regionPalettes = {
    marquet: { f: '#39402a', m: '#55453a', w: '#174c5c', g: '#514435', r: '#756044' },
    wildemount: { f: '#1d3429', m: '#39464b', w: '#13536a', g: '#293c36', r: '#675746' },
    issyldra: { f: '#28352d', m: '#48535a', w: '#244956', g: '#303932', r: '#5c594d' },
    'shattered-teeth': { f: '#302d25', m: '#4d4140', w: '#174b57', g: '#3b3029', r: '#654b3c' },
    taldorei: { f: '#173724', m: '#343c40', w: '#163c4a', g: '#263b2c', r: '#524638' },
    'whispering-wilds': { f: '#1b3024', m: '#343c40', w: '#163c4a', g: '#263b2c', r: '#524638' },
  };
  function logicalCanvasSize(canvas, rect) {
    const zoom = Number.parseFloat(getComputedStyle(canvas.closest('.widget-content') ?? canvas).zoom) || 1;
    return { width: canvas.clientWidth || rect.width / zoom, height: canvas.clientHeight || rect.height / zoom };
  }
  function mapViewTransform(map, width, height, zoom, playerX, playerY) {
    const cell = Math.min(width / map.width, height / map.height) * zoom;
    const focusX = zoom > 1 ? playerX + .5 : map.width / 2;
    const focusY = zoom > 1 ? playerY + .5 : map.height / 2;
    return { cell, ox: width / 2 - focusX * cell, oy: height / 2 - focusY * cell };
  }
  function interactionVisual(before, command, result, engine) {
    const active = engine.activeFloor(before), events = result.events ?? [];
    const spell = command.type === 'cast' ? command.abilityId : null;
    const damage = events.find((entry) => entry.type === 'damage' && entry.targetId !== 'player');
    if (damage) {
      const target = active.enemies?.find((entry) => entry.id === damage.targetId);
      if (target) {
        const rangedSpell = ['bolt', 'venomDart', 'piercingShot', 'moonshot'].includes(spell);
        return { x: target.x, y: target.y, kind: 'attack', spell, damage: damage.amount,
          ranged: rangedSpell ? [{ fromX: before.player.x, fromY: before.player.y, toX: target.x, toY: target.y, type: spell, player: true }] : [],
          message: `−${damage.amount} · ${target.name ?? window.AfterglowRpgContent.enemies[target.type]?.name ?? 'Enemy'}` };
      }
    }
    const incoming = events.find((entry) => entry.type === 'damage' && entry.targetId === 'player');
    const shooter = incoming && active.enemies?.find((entry) => entry.id === incoming.sourceId);
    if (shooter) return { x: before.player.x, y: before.player.y, kind: 'attack', message: `−${incoming.amount} · ${window.AfterglowRpgContent.enemies[shooter.type]?.name ?? 'Enemy'}`, ranged: [{ fromX: shooter.x, fromY: shooter.y, toX: before.player.x, toY: before.player.y, type: shooter.type, impact: true }] };
    const telegraph = events.find((entry) => entry.type === 'telegraph');
    const telegraphEnemy = telegraph && active.enemies?.find((entry) => entry.id === telegraph.entityId);
    if (telegraphEnemy) return { x: before.player.x, y: before.player.y, kind: 'telegraph', message: `${window.AfterglowRpgContent.enemies[telegraphEnemy.type]?.name ?? 'Enemy'} takes aim`, ranged: [{ fromX: telegraphEnemy.x, fromY: telegraphEnemy.y, toX: before.player.x, toY: before.player.y, type: telegraphEnemy.type, telegraph: true }] };
    const loot = events.find((entry) => entry.type === 'loot');
    if (loot) return { x: loot.x ?? before.player.x, y: loot.y ?? before.player.y, kind: 'loot', message: `Collected ${engine.content().items.find((item) => item.id === loot.itemId)?.name ?? 'item'}` };
    const detail = events.find((entry) => ['interaction', 'discovery', 'quest', 'recruit'].includes(entry.type));
    const panel = events.find((entry) => entry.type === 'panel');
    let point, message, kind = 'interact';
    if (detail?.x !== undefined) point = detail;
    if (detail?.locked) kind = 'locked';
    if (command.type === 'interact') {
      const actor = active.actors?.find((entry) => entry.id === command.target);
      const item = active.items?.find((entry) => entry.id === command.target);
      const featureMatch = typeof command.target === 'string' && /^feature:\d+$/.test(command.target) ? active.features?.[Number(command.target.split(':')[1])] : null;
      if (!point) point = actor ?? item ?? featureMatch ?? ((command.target === 'gate' || command.target === 'stairs') ? active.map.exit : null);
      if (detail?.message) message = detail.message;
      else if (panel?.panel === 'merchant') message = 'Mara opens her shop.';
      else if (panel?.panel === 'recovery') message = 'The shrine’s recovery options are ready.';
      else if (panel?.panel === 'quest') message = 'Quest board · main, side, and mythic weapon quests accepted.';
      else if (item) { const name = engine.content().items.find((entry) => entry.id === item.definitionId)?.name ?? 'item'; message = `Collecting ${name}.`; kind = 'loot'; }
      else message = actor ? `${actor.companionId || ['merchant', 'missing-merchant'].includes(actor.id) ? 'Friendly' : 'Interact'} · ${actor.name} · ${command.target === 'missing-merchant' ? 'Quest complete' : 'Interaction'}` : command.target === 'stairs' ? 'Descending…' : 'Setting out…';
    } else if (command.type === 'cast' || command.type === 'move') {
      const target = command.targetId ? active.enemies?.find((entry) => entry.id === command.targetId) : damage && active.enemies?.find((entry) => entry.id === damage.targetId);
      point ??= target;
      if (target) { message ??= `${window.AfterglowRpgContent.enemies[target.type]?.name ?? 'Enemy'} · attack`; kind = 'attack'; }
    }
    if (events.some((entry) => entry.type === 'transition' || entry.type === 'victory')) { point = { x: before.player.x, y: before.player.y }; message = events.some((entry) => entry.type === 'chapter') ? 'Campaign chapter complete' : events.some((entry) => entry.type === 'victory') ? 'Victory · the descent is cleared' : 'You travel onward'; kind = 'portal'; }
    if (!point) point = before.player;
    return message ? { x: point.x, y: point.y, kind, message } : null;
  }
  function movementActors(before, after, result, engine) {
    const ids = [...new Set((result.events ?? []).filter((event) => event.type === 'move').map((event) => event.entityId))];
    if (!ids.length || before.location !== after.location || before.activeFloor !== after.activeFloor) return [];
    const fromFloor = engine.activeFloor(before), toFloor = engine.activeFloor(after);
    return ids.flatMap((id) => {
      const companionId = id.startsWith('companion-') ? id.slice('companion-'.length) : null;
      const from = id === 'player' ? before.player : fromFloor.enemies?.find((enemy) => enemy.id === id) ?? (companionId ? before.campaign?.followerPositions?.[companionId] : null);
      const to = id === 'player' ? after.player : toFloor.enemies?.find((enemy) => enemy.id === id) ?? (companionId ? after.campaign?.followerPositions?.[companionId] : null);
      if (!from || !to || from.x === to.x && from.y === to.y) return [];
      return [{ id, type: id === 'player' ? 'player' : to.type, fromX: from.x, fromY: from.y, toX: to.x, toY: to.y, duration: 190 }];
    });
  }
  function withAnimationEvents(before, after, result, details, engine) {
    const actors = movementActors(before, after, result, engine);
    const fromFloor = engine.activeFloor(before);
    const deaths = (result.events ?? []).filter((event) => event.type === 'death' && event.entityId !== 'player')
      .flatMap((event) => { const enemy = fromFloor.enemies?.find((entry) => entry.id === event.entityId); return enemy ? [{ id: enemy.id, type: enemy.type, x: enemy.x, y: enemy.y }] : []; });
    if (!details && !actors.length && !deaths.length) return null;
    return { ...(details ?? { x: after.player.x, y: after.player.y, kind: 'move', message: '' }), actors, deaths, ...(deaths.length ? { duration: Math.max(details?.duration ?? 0, 1500) } : {}) };
  }
  function motionPosition(effect, id, x, y, now) {
    if (reducedMotion()) return { x, y };
    const motion = effect?.actors?.find((actor) => actor.id === id);
    if (!motion) return { x, y };
    const progress = Math.max(0, Math.min(1, (now - (effect.started ?? now)) / (motion.duration ?? 190)));
    const eased = progress * progress * (3 - 2 * progress);
    return { x: motion.fromX + (motion.toX - motion.fromX) * eased, y: motion.fromY + (motion.toY - motion.fromY) * eased, moving: progress < 1 };
  }
  function spritePhase(id) { let hash = 0; for (const char of String(id)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0; return (hash % 628) / 100; }
  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  function paintHeroSprite(ctx, x, y, cell, now, moving = false) {
    const time = reducedMotion() ? 0 : now, scale = cell / 32, bob = moving ? Math.sin(time * .028) * 1.2 : Math.sin(time * .0032) * 1.1;
    ctx.save(); ctx.translate(x, y + bob * scale); ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.beginPath(); ctx.ellipse(0, 10, 8, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = 1.8; ctx.strokeStyle = '#10202a';
    ctx.fillStyle = '#174668'; ctx.beginPath(); ctx.moveTo(-8, 2); ctx.quadraticCurveTo(-10, 9, -7, 10); ctx.lineTo(7, 10); ctx.quadraticCurveTo(10, 7, 7, 2); ctx.lineTo(5, -3); ctx.lineTo(-5, -3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#45a8df'; ctx.beginPath(); ctx.arc(0, -4, 8, Math.PI, 0); ctx.lineTo(7, 1); ctx.quadraticCurveTo(0, 5, -7, 1); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffcf91'; ctx.beginPath(); ctx.ellipse(0, -1, 5.2, 5.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#17212b'; ctx.fillRect(-2.4, -2, 1.2, 1.5); ctx.fillRect(1.2, -2, 1.2, 1.5);
    ctx.fillStyle = '#9fe5f7'; ctx.beginPath(); ctx.moveTo(-3, 3); ctx.lineTo(0, 6); ctx.lineTo(3, 3); ctx.fill();
    ctx.fillStyle = '#8b633e'; ctx.fillRect(-9, -4, 3, 10); ctx.fillStyle = '#d9a64a'; ctx.fillRect(-9, 3, 3, 2);
    ctx.restore();
  }
  function paintNpcSprite(ctx, actor, x, y, cell, now) {
    const time = reducedMotion() ? 0 : now, scale = cell / 32, bob = Math.sin(time * .0025 + spritePhase(actor.id)) * .7;
    ctx.save(); ctx.translate(x, y + bob * scale); ctx.scale(scale, scale); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = 1.6;
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.ellipse(0, 10, 8, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    if (actor.id === 'merchant') {
      // Mara: traveling merchant with a full apron, sleeves, boots and trade pack.
      ctx.fillStyle = '#59402b'; ctx.beginPath(); ctx.arc(0, -8, 7.2, Math.PI, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d9a06d'; ctx.strokeStyle = '#38291f'; ctx.beginPath(); ctx.ellipse(0, -6, 5.2, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#593a2a'; ctx.beginPath(); ctx.arc(-5, -9, 2.3, 0, Math.PI * 2); ctx.arc(5, -9, 2.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#253b30'; ctx.strokeStyle = '#17251f'; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-8, 8); ctx.lineTo(8, 8); ctx.lineTo(6, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#d9a06d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-5, 1); ctx.lineTo(-10, 6); ctx.moveTo(5, 1); ctx.lineTo(10, 6); ctx.stroke();
      ctx.fillStyle = '#b78345'; ctx.strokeStyle = '#54391f'; ctx.lineWidth = 1.2; ctx.fillRect(-5, 1, 10, 5); ctx.strokeRect(-5, 1, 10, 5);
      ctx.strokeStyle = '#36291f'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-4, 8); ctx.lineTo(-4, 11); ctx.moveTo(4, 8); ctx.lineTo(4, 11); ctx.stroke();
      ctx.fillStyle = '#9f6d3f'; ctx.fillRect(7, -3, 4, 8); ctx.strokeStyle = '#563b25'; ctx.strokeRect(7, -3, 4, 8);
    } else {
      // The missing trader is shown as a road-worn traveler with a hood and pack.
      ctx.fillStyle = '#573d2d'; ctx.strokeStyle = '#2c251f'; ctx.beginPath(); ctx.moveTo(-7, 1); ctx.lineTo(-8, 9); ctx.lineTo(8, 9); ctx.lineTo(7, 1); ctx.lineTo(0, -5); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d9a06d'; ctx.beginPath(); ctx.ellipse(0, -7, 4.5, 5.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#59402b'; ctx.beginPath(); ctx.moveTo(-6, -8); ctx.lineTo(0, -16); ctx.lineTo(6, -8); ctx.lineTo(5, -3); ctx.lineTo(-5, -3); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#a87b4e'; ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(4, 0); ctx.lineTo(6, 8); ctx.lineTo(-6, 8); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#d9a06d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-6, 2); ctx.lineTo(-10, 7); ctx.moveTo(6, 2); ctx.lineTo(10, 7); ctx.stroke();
      ctx.fillStyle = '#87613e'; ctx.strokeStyle = '#483320'; ctx.lineWidth = 1.2; ctx.fillRect(6, -2, 5, 7); ctx.strokeRect(6, -2, 5, 7);
      ctx.strokeStyle = '#33271e'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-4, 9); ctx.lineTo(-4, 11); ctx.moveTo(4, 9); ctx.lineTo(4, 11); ctx.stroke();
    }
    ctx.restore();
  }
  function paintCompanionSprite(ctx, actor, x, y, cell, now) {
    const definition = window.AfterglowRpgContent?.campaign?.companions?.find((entry) => entry.id === actor.companionId);
    if (!definition) return paintNpcSprite(ctx, actor, x, y, cell, now);
    const scale = cell / 32, t = reducedMotion() ? 0 : now, bob = Math.sin(t * .002 + spritePhase(actor.id)) * .8;
    const colors = { druid: '#4e9b73', ranger: '#b58a4f', gunslinger: '#8c715d', wizard: '#7466a6', monk: '#c57b54', 'wildfire druid': '#bd6848', fighter: '#738b96', cleric: '#77aaa6', sorcerer: '#795379' };
    ctx.save(); ctx.translate(x, y + bob * scale); ctx.scale(scale, scale); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.fillStyle = 'rgba(0,0,0,.48)'; ctx.beginPath(); ctx.ellipse(0, 10, 8, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = colors[definition.role] ?? '#627f91'; ctx.strokeStyle = '#18232a'; ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.moveTo(-6, -1); ctx.lineTo(-8, 8); ctx.lineTo(-5, 9); ctx.lineTo(-3, 5); ctx.lineTo(0, 8); ctx.lineTo(3, 5); ctx.lineTo(5, 9); ctx.lineTo(8, 8); ctx.lineTo(6, -1); ctx.quadraticCurveTo(0, -5, -6, -1); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#252a2b'; ctx.lineWidth = 2.8; ctx.beginPath(); ctx.moveTo(-3, 7); ctx.lineTo(-4, 11); ctx.moveTo(3, 7); ctx.lineTo(4, 11); ctx.stroke();
    ctx.fillStyle = '#e5b785'; ctx.strokeStyle = '#332922'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.ellipse(0, -7, 4.8, 5.8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = definition.id === 'keyleth' || definition.id === 'fearne' ? '#a65d38' : definition.id === 'caleb' ? '#754b34' : definition.id === 'percival' ? '#b4b9bc' : '#3a302c';
    ctx.beginPath(); ctx.arc(0, -9, 5, Math.PI, Math.PI * 2); ctx.lineTo(5, -4); ctx.lineTo(3, -5); ctx.lineTo(-5, -5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f4f0d8'; ctx.font = 'bold 10px "Segoe UI Emoji",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(definition.glyph, 8, -2);
    ctx.restore();
  }
  function paintDoorSprite(ctx, x, y, cell, stairs = false) {
    const scale = cell / 32; ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.lineWidth = 1.8; ctx.lineJoin = 'round';
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(0, 10, 11, 3, 0, 0, Math.PI * 2); ctx.fill();
    if (stairs) {
      ctx.fillStyle = '#52616a'; ctx.strokeStyle = '#26323a';
      for (let row = 0; row < 4; row += 1) { const w = 17 - row * 3, yy = 7 - row * 4; ctx.fillRect(-w / 2, yy, w, 4); ctx.strokeRect(-w / 2, yy, w, 4); }
      ctx.fillStyle = '#8dd9dc'; ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(-5, -7); ctx.lineTo(-2, -7); ctx.lineTo(-2, -2); ctx.lineTo(2, -2); ctx.lineTo(2, -7); ctx.lineTo(5, -7); ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = '#59636a'; ctx.strokeStyle = '#222d34'; ctx.beginPath(); ctx.moveTo(-11, 10); ctx.lineTo(-11, -6); ctx.quadraticCurveTo(-11, -16, 0, -16); ctx.quadraticCurveTo(11, -16, 11, -6); ctx.lineTo(11, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#312a24'; ctx.beginPath(); ctx.moveTo(-7, 10); ctx.lineTo(-7, -5); ctx.quadraticCurveTo(-7, -11, 0, -11); ctx.quadraticCurveTo(7, -11, 7, -5); ctx.lineTo(7, 10); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#b08a52'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.fillStyle = '#d8b66e'; ctx.beginPath(); ctx.arc(4, 0, 1.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  function paintTownDecoration(ctx, decoration, px, py, cell, now) {
    const scale = cell / 32, pulse = reducedMotion() ? 0 : Math.sin(now * .004 + decoration.x * 2 + decoration.y) * .5 + .5;
    ctx.save(); ctx.translate(px + cell / 2, py + cell / 2); ctx.scale(scale, scale); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const box = (x, y, w, h, fill, stroke = '#292d2d') => { ctx.fillStyle = fill; ctx.strokeStyle = stroke; ctx.lineWidth = 1.3; ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); };
    switch (decoration.kind) {
      case 'rug':
        box(-13, -9, 26, 18, '#713d37', '#c18a59'); ctx.strokeStyle = '#d8b477'; ctx.lineWidth = 1;
        ctx.strokeRect(-10, -6, 20, 12); ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(0, -4); ctx.lineTo(7, 0); ctx.lineTo(0, 4); ctx.closePath(); ctx.stroke(); break;
      case 'table':
        ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-12, -6, 24, 15); box(-11, -9, 22, 14, '#8b613d', '#493723');
        ctx.fillStyle = '#c6965d'; ctx.fillRect(-9, -7, 18, 2); ctx.fillStyle = '#493723'; ctx.fillRect(-9, 5, 2, 5); ctx.fillRect(7, 5, 2, 5); break;
      case 'tableMug':
        ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-12, -5, 24, 14); box(-11, -9, 22, 13, '#806044', '#493723');
        ctx.fillStyle = '#b88753'; ctx.fillRect(-9, -7, 18, 2); ctx.fillStyle = '#493723'; ctx.fillRect(-9, 4, 2, 5); ctx.fillRect(7, 4, 2, 5);
        ctx.fillStyle = '#e0cfad'; ctx.strokeStyle = '#584333'; ctx.lineWidth = 1; ctx.fillRect(3, -6, 5, 5); ctx.strokeRect(3, -6, 5, 5); ctx.beginPath(); ctx.arc(8, -4, 1.8, -Math.PI / 2, Math.PI / 2); ctx.stroke(); break;
      case 'mug':
        ctx.fillStyle = '#d8c6a3'; ctx.strokeStyle = '#584333'; ctx.lineWidth = 1.5; ctx.fillRect(-4, -4, 8, 8); ctx.strokeRect(-4, -4, 8, 8);
        ctx.beginPath(); ctx.arc(4, 0, 2.5, -Math.PI / 2, Math.PI / 2); ctx.stroke(); ctx.fillStyle = '#6c4530'; ctx.fillRect(-2, -2, 4, 2); break;
      case 'chandelier':
        ctx.fillStyle = 'rgba(247,190,94,.16)'; ctx.beginPath(); ctx.arc(0, 0, 14 + pulse, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#967442'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.moveTo(-11, 0); ctx.lineTo(11, 0); ctx.moveTo(0, -11); ctx.lineTo(0, 11); ctx.stroke();
        ctx.fillStyle = '#ffd47a'; for (const [x, y] of [[0, -8], [8, 0], [0, 8], [-8, 0]]) { ctx.beginPath(); ctx.arc(x, y, 2.3 + pulse * .5, 0, Math.PI * 2); ctx.fill(); } break;
      case 'hearth':
        box(-12, -8, 24, 17, '#596064', '#30383b'); ctx.fillStyle = '#24292a'; ctx.fillRect(-8, -5, 16, 12);
        ctx.save(); ctx.shadowColor = '#ff8a37'; ctx.shadowBlur = 8 + pulse * 4; ctx.fillStyle = '#ff7337'; ctx.beginPath(); ctx.moveTo(0, 7); ctx.quadraticCurveTo(-8, 1, -2, -7); ctx.quadraticCurveTo(0, -3, 2, -9); ctx.quadraticCurveTo(9, 2, 0, 7); ctx.fill(); ctx.restore(); break;
      case 'bed':
        box(-11, -12, 22, 24, '#684938', '#342b27'); ctx.fillStyle = '#d3c8b1'; ctx.fillRect(-8, -9, 16, 8); ctx.fillStyle = '#66808a'; ctx.fillRect(-8, 0, 16, 9); ctx.strokeStyle = '#a58b65'; ctx.strokeRect(-8, 0, 16, 9); break;
      case 'hay':
        ctx.fillStyle = '#b59650'; ctx.strokeStyle = '#5e4b2a'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.ellipse(0, 4, 12, 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); for (let i = -8; i <= 8; i += 5) { ctx.moveTo(i, 8); ctx.lineTo(i + 3, -3); } ctx.stroke(); break;
      case 'trough': box(-12, -5, 24, 11, '#795b3c', '#382e24'); ctx.fillStyle = '#9ccbd0'; ctx.fillRect(-9, -3, 18, 5); ctx.strokeStyle = '#c7e5d8'; ctx.beginPath(); ctx.moveTo(-7, -1); ctx.quadraticCurveTo(0, -3, 7, -1); ctx.stroke(); break;
      case 'stall':
        ctx.strokeStyle = '#876442'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-12, -12); ctx.lineTo(-12, 12); ctx.moveTo(12, -12); ctx.lineTo(12, 12); ctx.moveTo(-12, -3); ctx.lineTo(12, -3); ctx.moveTo(-12, 8); ctx.lineTo(12, 8); ctx.stroke(); break;
      case 'lantern':
        ctx.fillStyle = `rgba(255,175,73,${.18 + pulse * .12})`; ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
        box(-5, -7, 10, 14, '#795532', '#342b23'); ctx.fillStyle = '#ffd27b'; ctx.fillRect(-2, -4, 4, 8); break;
      case 'planter':
        box(-8, 1, 16, 10, '#88553b', '#493329'); ctx.fillStyle = '#508b55';
        for (const [x, y] of [[0, -8], [-6, -4], [6, -5], [-2, -2], [5, 1]]) { ctx.beginPath(); ctx.ellipse(x, y, 4, 6, x * .08, 0, Math.PI * 2); ctx.fill(); } break;
      case 'bench': box(-12, -5, 24, 7, '#89613e', '#453326'); ctx.fillStyle = '#46362a'; ctx.fillRect(-9, 2, 2, 7); ctx.fillRect(7, 2, 2, 7); break;
      case 'altar':
        box(-12, 1, 24, 8, '#727b7b', '#354246'); box(-9, -5, 18, 7, '#9ba39b', '#455253');
        ctx.fillStyle = '#9ce5e8'; ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(5, -7); ctx.lineTo(0, -2); ctx.lineTo(-5, -7); ctx.closePath(); ctx.fill(); break;
      case 'candle':
        ctx.fillStyle = '#e3d1a8'; ctx.fillRect(-3, -1, 6, 10); ctx.fillStyle = '#ffcc70'; ctx.beginPath(); ctx.moveTo(0, -3 - pulse); ctx.quadraticCurveTo(-5, -9, 0, -14); ctx.quadraticCurveTo(5, -8, 0, -3 - pulse); ctx.fill(); break;
      case 'chest': box(-10, -7, 20, 15, '#8a5833', '#332a23'); ctx.fillStyle = '#d2ad61'; ctx.fillRect(-10, -1, 20, 3); ctx.fillRect(-2, -2, 4, 5); break;
      case 'bookshelf':
        box(-12, -12, 24, 24, '#64452f', '#302822'); ctx.fillStyle = '#b68a58'; ctx.fillRect(-10, -2, 20, 2); ctx.fillRect(-10, 7, 20, 2);
        for (let row = 0; row < 3; row += 1) for (let col = 0; col < 4; col += 1) { ctx.fillStyle = ['#9a5841', '#c7a16a', '#667d82', '#79618a'][(row + col) % 4]; ctx.fillRect(-9 + col * 5, -10 + row * 9, 3, 7); } break;
      case 'weaponrack':
        box(-11, -10, 22, 20, '#684b34', '#332a23'); ctx.strokeStyle = '#d2bd91'; ctx.lineWidth = 2;
        for (const offset of [-6, 0, 6]) { ctx.beginPath(); ctx.moveTo(offset, 6); ctx.lineTo(offset, -7); ctx.moveTo(offset - 3, 2); ctx.lineTo(offset + 3, 2); ctx.stroke(); } break;
      case 'sarcophagus':
        ctx.fillStyle = 'rgba(0,0,0,.32)'; ctx.fillRect(-12, -5, 24, 14); box(-12, -9, 24, 17, '#717777', '#343d40');
        ctx.fillStyle = '#8a9090'; ctx.beginPath(); ctx.moveTo(-9, -9); ctx.lineTo(-6, -13); ctx.lineTo(6, -13); ctx.lineTo(9, -9); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#c5b16e'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, 5); ctx.moveTo(-4, -2); ctx.lineTo(4, -2); ctx.stroke(); break;
      case 'bones':
        ctx.strokeStyle = '#d2c6a7'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(-9, -6); ctx.lineTo(8, 5); ctx.moveTo(7, -7); ctx.lineTo(-8, 6); ctx.stroke();
        for (const [x, y] of [[-9, -6], [8, 5], [7, -7], [-8, 6]]) { ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fillStyle = '#d2c6a7'; ctx.fill(); } break;
      case 'crate':
        box(-11, -10, 22, 20, '#815b39', '#382d22'); ctx.strokeStyle = '#c2995e'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-9, -8); ctx.lineTo(9, 8); ctx.moveTo(9, -8); ctx.lineTo(-9, 8); ctx.stroke(); break;
      case 'throne':
        box(-9, -10, 18, 21, '#74483d', '#302627'); ctx.fillStyle = '#b88d52'; ctx.fillRect(-11, -12, 22, 4); ctx.fillRect(-11, 7, 22, 4); ctx.fillStyle = '#e3c675'; ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(3, -5); ctx.lineTo(0, -2); ctx.lineTo(-3, -5); ctx.closePath(); ctx.fill(); break;
      case 'brazier':
        ctx.fillStyle = 'rgba(255,124,55,.16)'; ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
        ctx.save(); ctx.shadowColor = '#ff7b3b'; ctx.shadowBlur = 9 + pulse * 5; ctx.fillStyle = '#ff893e'; ctx.beginPath(); ctx.moveTo(0, 8); ctx.quadraticCurveTo(-11, 1, -3, -8); ctx.quadraticCurveTo(0, -5, 2, -13); ctx.quadraticCurveTo(12, 1, 0, 8); ctx.fill(); ctx.restore();
        ctx.strokeStyle = '#9b7952'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-9, 9); ctx.lineTo(9, 9); ctx.moveTo(-6, 6); ctx.lineTo(-6, 11); ctx.moveTo(6, 6); ctx.lineTo(6, 11); ctx.stroke(); break;
      default: break;
    }
    ctx.restore();
  }
  function paintTownWindow(ctx, px, py, cell) {
    const pad = cell * .2; ctx.save(); ctx.fillStyle = '#27363a'; ctx.fillRect(px + pad, py + pad, cell - pad * 2, cell - pad * 2);
    ctx.fillStyle = 'rgba(114,191,199,.52)'; ctx.fillRect(px + pad + 2, py + pad + 2, (cell - pad * 2 - 5) / 2, cell - pad * 2 - 4);
    ctx.fillStyle = 'rgba(83,143,159,.48)'; ctx.fillRect(px + cell / 2, py + pad + 2, (cell - pad * 2 - 5) / 2, cell - pad * 2 - 4);
    ctx.strokeStyle = '#806b4f'; ctx.lineWidth = Math.max(1.5, cell * .06); ctx.strokeRect(px + pad, py + pad, cell - pad * 2, cell - pad * 2);
    ctx.beginPath(); ctx.moveTo(px + cell / 2, py + pad); ctx.lineTo(px + cell / 2, py + cell - pad); ctx.moveTo(px + pad, py + cell * .52); ctx.lineTo(px + cell - pad, py + cell * .52); ctx.stroke(); ctx.restore();
  }
  function paintTownDoorway(ctx, px, py, cell) {
    ctx.save(); ctx.strokeStyle = 'rgba(167,120,70,.9)'; ctx.lineWidth = Math.max(2, cell * .07); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px + cell * .24, py + cell * .8); ctx.lineTo(px + cell * .24, py + cell * .36);
    ctx.quadraticCurveTo(px + cell * .5, py + cell * .05, px + cell * .76, py + cell * .36);
    ctx.lineTo(px + cell * .76, py + cell * .8); ctx.stroke();
    ctx.strokeStyle = 'rgba(220,184,126,.65)'; ctx.lineWidth = Math.max(1, cell * .025); ctx.beginPath(); ctx.moveTo(px + cell * .27, py + cell * .8); ctx.lineTo(px + cell * .73, py + cell * .8); ctx.stroke(); ctx.restore();
  }
  function paintMarkerSprite(ctx, actor, x, y, cell, now) {
    if (actor.id === 'town-gate') { paintDoorSprite(ctx, x, y, cell); return; }
    if (actor.id === 'whispering-grove') { paintLandmarkSprite(ctx, '🌳', x, y, cell, now); return; }
    const scale = cell / 32; ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.lineJoin = 'round'; ctx.lineWidth = 1.7;
    if (actor.id === 'healer') {
      // A luminous shrine: stacked stone altar and floating healing crystal.
      ctx.fillStyle = 'rgba(67,211,226,.18)'; ctx.beginPath(); ctx.arc(0, -2, 15 + Math.sin((reducedMotion() ? 0 : now) * .004) * 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4b5c63'; ctx.strokeStyle = '#202c34'; ctx.fillRect(-11, 4, 22, 6); ctx.strokeRect(-11, 4, 22, 6); ctx.fillRect(-8, 0, 16, 5); ctx.strokeRect(-8, 0, 16, 5);
      ctx.fillStyle = '#6f9fa4'; ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(7, -7); ctx.lineTo(0, 1); ctx.lineTo(-7, -7); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d7fbff'; ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(2, -7); ctx.lineTo(0, -3); ctx.lineTo(-2, -7); ctx.closePath(); ctx.fill();
    } else if (actor.id === 'quest') {
      // A readable notice pinned to a timber signboard.
      ctx.fillStyle = '#5a402b'; ctx.strokeStyle = '#2b211b'; ctx.fillRect(-10, -14, 20, 24); ctx.strokeRect(-10, -14, 20, 24);
      ctx.fillStyle = '#e9d5ad'; ctx.strokeStyle = '#463729'; ctx.fillRect(-7, -12, 14, 18); ctx.strokeRect(-7, -12, 14, 18);
      ctx.fillStyle = '#916c42'; ctx.fillRect(-4, 8, 2, 4); ctx.fillRect(2, 8, 2, 4);
      ctx.strokeStyle = '#a9824e'; ctx.lineWidth = 1; for (let row = 0; row < 4; row += 1) { ctx.beginPath(); ctx.moveTo(-4, -8 + row * 3); ctx.lineTo(row === 2 ? 2 : 4, -8 + row * 3); ctx.stroke(); }
      ctx.fillStyle = '#d06f3e'; ctx.beginPath(); ctx.arc(0, -15, 2.3, 0, Math.PI * 2); ctx.fill();
    } else if (actor.id === 'forgotten-temple') {
      const region = actor.regionId, stone = region === 'marquet' ? '#b58a59' : region === 'shattered-teeth' ? '#574849' : region === 'issyldra' ? '#827e67' : '#747d7d';
      ctx.fillStyle = stone; ctx.strokeStyle = '#30393b'; ctx.fillRect(-12, -12, 6, 23); ctx.strokeRect(-12, -12, 6, 23); ctx.fillRect(6, -12, 6, 23); ctx.strokeRect(6, -12, 6, 23);
      ctx.beginPath(); ctx.moveTo(-13, -11); ctx.lineTo(-8, -17); ctx.lineTo(-3, -11); ctx.lineTo(2, -17); ctx.lineTo(8, -11); ctx.lineTo(13, -11); ctx.lineTo(13, -6); ctx.lineTo(-13, -6); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#15242a'; ctx.fillRect(-5, -5, 10, 16);
      if (region === 'wildemount') {
        ctx.save(); ctx.shadowColor = '#70d9ff'; ctx.shadowBlur = 10; ctx.fillStyle = '#81dfff'; ctx.beginPath(); ctx.ellipse(0, 0, 3, 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      } else if (region === 'issyldra') {
        ctx.save(); ctx.shadowColor = '#ffe69b'; ctx.shadowBlur = 12; ctx.fillStyle = '#ffe69b'; ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(4, -8); ctx.lineTo(0, -3); ctx.lineTo(-4, -8); ctx.closePath(); ctx.fill(); ctx.restore();
      } else if (region === 'shattered-teeth') {
        ctx.save(); ctx.shadowColor = '#ff713f'; ctx.shadowBlur = 9; ctx.strokeStyle = '#ff713f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-3, 7); ctx.lineTo(0, 2); ctx.lineTo(2, 5); ctx.lineTo(4, -1); ctx.stroke(); ctx.restore();
      } else {
        ctx.fillStyle = region === 'marquet' ? '#ffd27b' : '#d5b36c'; ctx.beginPath(); ctx.arc(0, -1, 2.4, 0, Math.PI * 2); ctx.fill();
      }
    } else if (actor.id === 'regional-landmark') {
      const glow = ({ taldorei: '#ff9c55', wildemount: '#75d9ff', marquet: '#ff6d5b', issyldra: '#ffe392', 'shattered-teeth': '#ff7148' })[actor.regionId] ?? '#9be0d0';
      ctx.fillStyle = '#3b4547'; ctx.strokeStyle = '#1c282d'; ctx.beginPath(); ctx.moveTo(-11, 9); ctx.lineTo(-8, -8); ctx.lineTo(-2, -15); ctx.lineTo(5, -12); ctx.lineTo(11, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#606b69'; ctx.fillRect(-13, 8, 26, 4); ctx.strokeRect(-13, 8, 26, 4);
      ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = 12; ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, -3, 3.2 + Math.sin((reducedMotion() ? 0 : now) * .004) * .5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.restore();
  }
  function paintLandmarkSprite(ctx, mark, x, y, cell, now) {
    const scale = cell / 32; ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (mark.includes('🔥')) {
      ctx.fillStyle = '#593c2d'; ctx.fillRect(-11, 6, 22, 4); ctx.fillRect(-8, 2, 16, 4);
      ctx.fillStyle = '#ff853c'; ctx.beginPath(); ctx.moveTo(-7, 5); ctx.quadraticCurveTo(-11, -2, -3, -10); ctx.quadraticCurveTo(-4, -3, 1, -8); ctx.quadraticCurveTo(9, -1, 6, 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd368'; ctx.beginPath(); ctx.moveTo(-3, 5); ctx.quadraticCurveTo(-4, 0, 1, -4); ctx.quadraticCurveTo(5, 1, 3, 5); ctx.closePath(); ctx.fill();
    } else if (mark.includes('🌳')) {
      ctx.fillStyle = '#65462e'; ctx.fillRect(-2.5, 3, 5, 9); ctx.fillStyle = '#2f7545'; ctx.strokeStyle = '#183b2b';
      for (let tier = 0; tier < 3; tier += 1) { const top = -15 + tier * 7, width = 8 + tier * 3; ctx.beginPath(); ctx.moveTo(0, top); ctx.lineTo(-width, top + 13); ctx.lineTo(width, top + 13); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    } else if (mark.includes('🐴')) {
      ctx.fillStyle = '#916642'; ctx.strokeStyle = '#392a21'; ctx.beginPath(); ctx.ellipse(-1, 1, 9, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.ellipse(8, -5, 4, 5, -.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(6, -9); ctx.lineTo(5, -14); ctx.lineTo(9, -10); ctx.moveTo(10, -9); ctx.lineTo(13, -13); ctx.lineTo(12, -7); ctx.stroke(); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-6, 4); ctx.lineTo(-7, 11); ctx.moveTo(2, 4); ctx.lineTo(2, 11); ctx.stroke();
    } else if (mark.includes('🏠') || mark.includes('🏘️')) {
      const count = mark.includes('🏘️') ? 3 : 1;
      for (let i = 0; i < count; i += 1) { const dx = count === 1 ? 0 : (i - 1) * 9, h = i === 1 || count === 1 ? 0 : 3;
        ctx.fillStyle = i === 1 ? '#c47b52' : '#d6c49a'; ctx.strokeStyle = '#45342c'; ctx.beginPath(); ctx.moveTo(dx - 7, -3 + h); ctx.lineTo(dx, -10 + h); ctx.lineTo(dx + 7, -3 + h); ctx.lineTo(dx + 6, 8); ctx.lineTo(dx - 6, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#4b3b31'; ctx.fillRect(dx - 2, 1, 4, 7); ctx.fillStyle = '#a9d5d8'; ctx.fillRect(dx + 2, -2 + h, 2, 3);
      }
    } else if (mark.includes('⛲')) {
      ctx.fillStyle = '#568d99'; ctx.strokeStyle = '#273e49'; ctx.beginPath(); ctx.ellipse(0, 6, 12, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#a1dce1'; ctx.fillRect(-2, -7, 4, 11); ctx.beginPath(); ctx.arc(0, -8, 3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#9ae6ed'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(-1, -4); ctx.quadraticCurveTo(-7, -1, -7, 3); ctx.moveTo(1, -4); ctx.quadraticCurveTo(7, -1, 7, 3); ctx.stroke();
    } else if (mark.includes('🌉')) {
      ctx.strokeStyle = '#9b7950'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-13, 4); ctx.quadraticCurveTo(0, -5, 13, 4); ctx.stroke();
      ctx.strokeStyle = '#d4bd88'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-13, 1); ctx.quadraticCurveTo(0, -8, 13, 1); ctx.moveTo(-8, -1); ctx.lineTo(-8, 6); ctx.moveTo(0, -4); ctx.lineTo(0, 3); ctx.moveTo(8, -1); ctx.lineTo(8, 6); ctx.stroke();
    } else if (mark.includes('🚪')) {
      ctx.fillStyle = '#564638'; ctx.strokeStyle = '#211c19'; ctx.beginPath(); ctx.moveTo(-9, 11); ctx.lineTo(-9, -4); ctx.quadraticCurveTo(-9, -13, 0, -13); ctx.quadraticCurveTo(9, -13, 9, -4); ctx.lineTo(9, 11); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#9a633a'; ctx.fillRect(-6, -4, 12, 15); ctx.strokeStyle = '#412d20'; ctx.strokeRect(-6, -4, 12, 15); ctx.fillStyle = '#e1bd76'; ctx.beginPath(); ctx.arc(3, 3, 1, 0, Math.PI * 2); ctx.fill();
    } else if (mark.includes('▥')) {
      ctx.fillStyle = '#3e4a50'; ctx.strokeStyle = '#202a30'; ctx.fillRect(-12, -11, 24, 22); ctx.strokeRect(-12, -11, 24, 22);
      ctx.strokeStyle = '#a5b3b5'; ctx.lineWidth = 2; for (let bar = -7; bar <= 7; bar += 5) { ctx.beginPath(); ctx.moveTo(bar, -9); ctx.lineTo(bar, 9); ctx.stroke(); }
      ctx.strokeStyle = '#d2b66e'; ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(11, 0); ctx.stroke();
    } else if (mark.includes('💧')) {
      ctx.fillStyle = 'rgba(73,184,211,.25)'; ctx.beginPath(); ctx.ellipse(0, 5, 12, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#78d7ed'; ctx.strokeStyle = '#214858'; ctx.beginPath(); ctx.moveTo(0, -13); ctx.bezierCurveTo(-3, -7, -8, -2, -7, 3); ctx.arc(0, 3, 7, Math.PI, 0, true); ctx.bezierCurveTo(8, -3, 3, -8, 0, -13); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ddfaff'; ctx.beginPath(); ctx.ellipse(-2, 0, 1.4, 3, -.3, 0, Math.PI * 2); ctx.fill();
    } else if (mark.includes('🕯️')) {
      ctx.fillStyle = '#b6a274'; ctx.strokeStyle = '#544733'; ctx.fillRect(-5, -4, 10, 13); ctx.strokeRect(-5, -4, 10, 13);
      ctx.fillStyle = '#ffb64e'; ctx.beginPath(); ctx.moveTo(0, -16); ctx.quadraticCurveTo(7, -8, 0, -5); ctx.quadraticCurveTo(-5, -9, 0, -16); ctx.fill();
      ctx.fillStyle = '#fff0a8'; ctx.beginPath(); ctx.ellipse(0, -9, 1.5, 3.5, 0, 0, Math.PI * 2); ctx.fill();
    } else if (mark.includes('🪦')) {
      ctx.fillStyle = '#778084'; ctx.strokeStyle = '#31393d'; ctx.beginPath(); ctx.moveTo(-9, 10); ctx.lineTo(-9, -4); ctx.quadraticCurveTo(-9, -13, 0, -13); ctx.quadraticCurveTo(9, -13, 9, -4); ctx.lineTo(9, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#d2c28f'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, 5); ctx.moveTo(-4, -4); ctx.lineTo(4, -4); ctx.stroke();
    }
    ctx.restore();
  }
  function paintEnemySprite(ctx, type, x, y, cell, now, intent = 'idle', moving = false, id = type) {
    const time = reducedMotion() ? 0 : now, scale = cell / 32, phase = spritePhase(id), breathe = Math.sin(time * .0028 + phase), bob = moving ? Math.sin(time * .025 + phase) * 1.4 : breathe * 1.2;
    ctx.save(); ctx.translate(x, y + bob * scale); ctx.scale(scale, scale); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.ellipse(0, 10, 9, 3, 0, 0, Math.PI * 2); ctx.fill();
    if (type === 'archer') {
      ctx.lineWidth = 1.7; ctx.strokeStyle = '#251b15';
      ctx.fillStyle = '#59402b'; ctx.beginPath(); ctx.moveTo(-7, -2); ctx.lineTo(-8, 9); ctx.lineTo(6, 9); ctx.lineTo(7, -2); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#9a693c'; ctx.beginPath(); ctx.moveTo(-7, -1); ctx.lineTo(0, -5); ctx.lineTo(7, -1); ctx.lineTo(6, 7); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d59a68'; ctx.beginPath(); ctx.arc(0, -8, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#5b3929'; ctx.beginPath(); ctx.moveTo(-6, -9); ctx.quadraticCurveTo(-2, -17, 4, -13); ctx.lineTo(7, -8); ctx.lineTo(-5, -7); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#dfc18b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(8, -9); ctx.quadraticCurveTo(17, -1, 8, 7); ctx.stroke();
      ctx.strokeStyle = '#f0ddb0'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(8, -9); ctx.lineTo(8, 7); ctx.stroke();
      ctx.strokeStyle = '#4b3323'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-6, -5); ctx.lineTo(-10, -12); ctx.lineTo(-5, -14); ctx.stroke();
      ctx.strokeStyle = '#e5c97f'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(7, -1); ctx.lineTo(13, -1); ctx.moveTo(11, -3); ctx.lineTo(13, -1); ctx.lineTo(11, 1); ctx.stroke();
    } else if (type === 'mage') {
      ctx.lineWidth = 1.7; ctx.strokeStyle = '#1a1630'; ctx.fillStyle = '#4e4c89'; ctx.beginPath(); ctx.moveTo(-8, -1); ctx.lineTo(-5, 9); ctx.lineTo(5, 9); ctx.lineTo(8, -1); ctx.lineTo(0, -6); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#c6a8ed'; ctx.beginPath(); ctx.arc(0, -8, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#322d57'; ctx.beginPath(); ctx.moveTo(-6, -8); ctx.lineTo(0, -18); ctx.lineTo(6, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#947bca'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(8, 8); ctx.lineTo(10, -14); ctx.stroke();
      ctx.shadowColor = '#a4d8ff'; ctx.shadowBlur = 8 + 3 * breathe; ctx.fillStyle = '#b5eaff'; ctx.beginPath(); ctx.arc(10, -15, 2.2, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    } else if (type === 'wolf') {
      ctx.lineWidth = 1.8; ctx.strokeStyle = '#202830'; ctx.fillStyle = '#738694';
      ctx.beginPath(); ctx.ellipse(-1, 0, 10, 6, -.12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(8, -4, 5.5, 4.5, .2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#8da0aa'; ctx.beginPath(); ctx.moveTo(6, -7); ctx.lineTo(5, -13); ctx.lineTo(10, -9); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d3a45c'; ctx.beginPath(); ctx.arc(10, -4, 1, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#556773'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-6, 4); ctx.lineTo(-7, 9); ctx.moveTo(1, 4); ctx.lineTo(2, 9); ctx.moveTo(7, 2); ctx.lineTo(6, 8); ctx.moveTo(-9, -1); ctx.quadraticCurveTo(-14, -6, -12, -9); ctx.stroke();
    } else if (type === 'slime') {
      ctx.lineWidth = 1.7; ctx.strokeStyle = '#164c3b'; ctx.fillStyle = '#35b980';
      ctx.beginPath(); ctx.moveTo(-11, 8); ctx.quadraticCurveTo(-14, 2, -8, -4 + breathe); ctx.quadraticCurveTo(-4, -12 + breathe, 1, -7); ctx.quadraticCurveTo(10, -12 - breathe, 12, -3); ctx.quadraticCurveTo(15, 5, 9, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f4e9c7'; ctx.beginPath(); ctx.arc(-3, -1, 1.7, 0, Math.PI * 2); ctx.arc(5, -1, 1.7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#14241d'; ctx.beginPath(); ctx.arc(-3, -1, .8, 0, Math.PI * 2); ctx.arc(5, -1, .8, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'skeleton') {
      ctx.lineWidth = 1.7; ctx.strokeStyle = '#343b42'; ctx.fillStyle = '#ded8c7';
      ctx.beginPath(); ctx.arc(0, -8, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#26313a'; ctx.beginPath(); ctx.arc(-2, -8, 1.5, 0, Math.PI * 2); ctx.arc(2, -8, 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ded8c7'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, 8); ctx.moveTo(-6, 1); ctx.lineTo(6, 1); ctx.moveTo(-5, 1); ctx.lineTo(-8, 5); ctx.moveTo(5, 1); ctx.lineTo(8, 5); ctx.moveTo(0, 8); ctx.lineTo(-4, 12); ctx.moveTo(0, 8); ctx.lineTo(4, 12); ctx.stroke();
    } else if (type === 'guardian' || type === 'boss') {
      ctx.lineWidth = 2; ctx.strokeStyle = type === 'boss' ? '#351b25' : '#222c31'; ctx.fillStyle = type === 'boss' ? '#8f3747' : '#718087';
      ctx.fillRect(-9, -9, 18, 19); ctx.strokeRect(-9, -9, 18, 19);
      ctx.fillStyle = type === 'boss' ? '#d3a557' : '#aab9bb'; ctx.fillRect(-6, -13, 12, 7); ctx.strokeRect(-6, -13, 12, 7);
      ctx.strokeStyle = type === 'boss' ? '#e5c56f' : '#aab9bb'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-6, -14); ctx.lineTo(-7, -19); ctx.lineTo(-2, -15); ctx.lineTo(0, -20); ctx.lineTo(3, -15); ctx.lineTo(7, -18); ctx.lineTo(6, -13); ctx.stroke();
      ctx.fillStyle = type === 'boss' ? '#ffe7a3' : '#d2bd7d'; ctx.fillRect(-4, -11, 2, 1.5); ctx.fillRect(2, -11, 2, 1.5);
      if (type === 'guardian') { ctx.strokeStyle = '#4d5b61'; ctx.beginPath(); ctx.moveTo(-4, -4); ctx.lineTo(0, 0); ctx.lineTo(-2, 5); ctx.moveTo(5, -5); ctx.lineTo(2, -1); ctx.stroke(); }
    } else {
      ctx.lineWidth = 1.7; ctx.strokeStyle = '#29323a'; ctx.fillStyle = '#92999c'; ctx.fillRect(-8, -8, 16, 18); ctx.strokeRect(-8, -8, 16, 18);
    }
    if (intent === 'windup' || intent === 'telegraph') {
      const pulse = .5 + .5 * Math.sin(time * .018 + phase); ctx.strokeStyle = `rgba(255,105,91,${.5 + pulse * .5})`; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(0, -2, 13 + pulse * 2, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }
  function paintFactionBadge(ctx, x, y, cell, hostile = false) {
    // A quiet ground marker keeps allegiance legible without hovering over faces.
    const radius = Math.max(2.5, Math.min(5, cell * .095)), cy = y + cell * .36;
    ctx.save(); ctx.globalAlpha = .78; ctx.fillStyle = hostile ? 'rgba(169,63,72,.38)' : 'rgba(40,123,93,.34)';
    ctx.strokeStyle = hostile ? '#ff9b91' : '#a8e6c2'; ctx.lineWidth = Math.max(1, cell * .025);
    ctx.beginPath(); ctx.ellipse(x, cy, radius * 1.4, radius * .72, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  function paintActionEffects(ctx, effect, cell, ox, oy, now) {
    if (!effect) return;
    const elapsed = now - (effect.started ?? now), duration = effect.duration ?? 900;
    if (elapsed < 0 || elapsed > Math.max(duration, 240)) return;
    const progress = Math.max(0, Math.min(1, elapsed / duration));
    const spell = effect.spell;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const attack of effect.ranged ?? []) {
      const ax = ox + (attack.fromX + .5) * cell, ay = oy + (attack.fromY + .5) * cell;
      const bx = ox + (attack.toX + .5) * cell, by = oy + (attack.toY + .5) * cell;
      if (attack.telegraph) {
        ctx.strokeStyle = `rgba(255,103,82,${.3 + .35 * (.5 + .5 * Math.sin(now * .014))})`; ctx.lineWidth = Math.max(2, cell * .07); ctx.setLineDash([cell * .25, cell * .2]);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
      } else {
        const travel = Math.min(1, elapsed / 220), px = ax + (bx - ax) * travel, py = ay + (by - ay) * travel;
        const isArrow = ['archer', 'piercingShot', 'moonshot'].includes(attack.type);
        ctx.strokeStyle = isArrow ? '#f2c77b' : attack.type === 'bolt' ? '#ff9a48' : attack.type === 'venomDart' ? '#8be879' : '#a9a4ff'; ctx.lineWidth = Math.max(2, cell * .09); ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = cell * .3;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(px, py); ctx.stroke();
        if (isArrow) { ctx.beginPath(); ctx.moveTo(px - cell * .16, py - cell * .16); ctx.lineTo(px + cell * .16, py + cell * .16); ctx.moveTo(px + cell * .16, py - cell * .16); ctx.lineTo(px - cell * .16, py + cell * .16); ctx.stroke(); }
        else { ctx.fillStyle = '#d5c9ff'; ctx.beginPath(); ctx.arc(px, py, Math.max(2, cell * .12), 0, Math.PI * 2); ctx.fill(); }
      }
    }
    if (elapsed <= duration && ['attack', 'loot', 'portal', 'telegraph', 'locked'].includes(effect.kind)) {
      const cx = ox + (effect.x + .5) * cell, cy = oy + (effect.y + .5) * cell;
      const spell = effect.spell, color = effect.kind === 'locked' ? '#ff6464' : spell === 'fireball' || spell === 'bolt' ? '#ff9a48' : spell === 'frostNova' ? '#8de5ff' : spell === 'venomDart' ? '#8ce274' : spell === 'starfall' ? '#c7a3ff' : effect.kind === 'loot' ? '#8ee6be' : effect.kind === 'portal' ? '#c6a9ff' : '#ff9276';
      const count = spell === 'fireball' || spell === 'frostNova' || spell === 'starfall' ? 16 : 10;
      if (effect.kind !== 'locked') for (let index = 0; index < count; index += 1) {
        const angle = index / count * Math.PI * 2 + (spell === 'frostNova' ? .2 : 0), radius = cell * (.25 + progress * (spell === 'fireball' ? 1.5 : .95));
        const fade = Math.max(0, 1 - progress * 1.12), pulse = .65 + .35 * Math.sin(now * .025 + index * 2.1);
        ctx.globalAlpha = fade * pulse; ctx.fillStyle = spell === 'fireball' ? (index % 2 ? '#ffd46b' : '#ff633e') : color;
        const px = cx + Math.cos(angle) * radius, py = cy + Math.sin(angle) * radius;
        if (spell === 'frostNova') {
          ctx.save(); ctx.translate(px, py); ctx.rotate(angle); ctx.fillRect(-cell * .08, -cell * .08, cell * .16, cell * .16); ctx.restore();
        } else if (spell === 'starfall' || spell === 'bolt') {
          ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, cell * .07); ctx.beginPath(); ctx.moveTo(cx + Math.cos(angle) * cell * .1, cy + Math.sin(angle) * cell * .1); ctx.lineTo(px, py); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.arc(px, py, Math.max(1.5, cell * (spell === 'venomDart' ? .1 : .07) * pulse), 0, Math.PI * 2); ctx.fill();
        }
      }
      if (effect.kind === 'locked') {
        ctx.globalAlpha = Math.max(.35, 1 - progress * .45); ctx.strokeStyle = '#ffd0ca'; ctx.fillStyle = '#ff6464'; ctx.lineWidth = Math.max(2, cell * .06);
        ctx.beginPath(); ctx.arc(cx, cy + cell * .1, cell * .16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy - cell * .02, cell * .09, Math.PI, 0); ctx.stroke();
        ctx.fillStyle = '#4a1115'; ctx.fillRect(cx - cell * .025, cy + cell * .06, cell * .05, cell * .1);
      }
    }
    if (effect.damage && effect.kind === 'attack' && elapsed <= 800) {
      const cx = ox + (effect.x + .5) * cell, cy = oy + (effect.y + .5) * cell - cell * (.4 + Math.min(1, elapsed / 800) * .7);
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - elapsed / 800); ctx.font = `bold ${Math.max(12, cell * .48)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,13,18,.9)'; ctx.strokeText(`−${effect.damage}`, cx, cy); ctx.fillStyle = spell === 'fireball' || spell === 'bolt' ? '#ffc17a' : spell === 'frostNova' ? '#a6ecff' : '#fff1ce'; ctx.fillText(`−${effect.damage}`, cx, cy); ctx.restore();
    }
    ctx.restore();
  }
  function paintLighting(ctx, width, height, cell, ox, oy, session, active, playerX = session.player.x, playerY = session.player.y, effect, now = performance.now()) {
    const glow = (x, y, radius, color, strength = .4) => {
      const cx = ox + (x + .5) * cell, cy = oy + (y + .5) * cell, gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      gradient.addColorStop(0, `${color}${Math.round(strength * 255).toString(16).padStart(2, '0')}`);
      gradient.addColorStop(.35, `${color}${Math.round(strength * .42 * 255).toString(16).padStart(2, '0')}`);
      gradient.addColorStop(1, `${color}00`);
      ctx.fillStyle = gradient; ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    };
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    glow(playerX, playerY, cell * 5.2, '#42a8e8', .5);
    for (let index = 0; index < (active.features ?? []).length; index += 1) {
      const feature = active.features[index], icon = featureMark(feature, index, session.location === 'town');
      if (icon.includes('🔥')) glow(feature.x, feature.y, cell * 4.8, '#ff982e', .52 + .12 * (.5 + .5 * Math.sin(now * .019 + index * 3)));
      else if (icon.includes('✨') || icon.includes('⛲')) glow(feature.x, feature.y, cell * 3.2, '#52c6ee', .34);
    }
    if (effect && effect.kind !== 'move' && now - effect.started < effect.duration) {
      const pulse = .5 + .5 * Math.sin((now - effect.started) / effect.duration * Math.PI * 5);
      const color = effect.kind === 'locked' || effect.kind === 'telegraph' ? '#ff625d' : effect.spell === 'fireball' || effect.spell === 'bolt' ? '#ff9a48' : effect.spell === 'frostNova' ? '#74dfff' : effect.spell === 'venomDart' ? '#8be879' : effect.spell === 'starfall' ? '#c39bff' : effect.kind === 'attack' ? '#ff725f' : effect.kind === 'loot' ? '#7ce1ba' : effect.kind === 'portal' ? '#b9a3ff' : '#ffe08c';
      glow(effect.x, effect.y, cell * (2.5 + pulse * 1.4), color, .48 * (1 - (now - effect.started) / effect.duration));
    }
    ctx.restore();
    const vignette = ctx.createRadialGradient(width * .5, height * .48, Math.min(width, height) * .22, width * .5, height * .48, Math.max(width, height) * .68);
    vignette.addColorStop(0, 'rgba(4,8,14,0)'); vignette.addColorStop(1, 'rgba(3,7,13,.4)');
    ctx.fillStyle = vignette; ctx.fillRect(0, 0, width, height);
  }
  function worldWeather(session) {
    const cycle = Math.floor(session.turn / 20) % 8;
    const weather = [
      { kind: 'clear', intensity: 0 }, { kind: 'mist', intensity: 1 },
      { kind: 'rain', intensity: 1 }, { kind: 'rain', intensity: 2 },
      { kind: 'rain', intensity: 3 }, { kind: 'mist', intensity: 2 },
      { kind: 'rain', intensity: 1 }, { kind: 'clear', intensity: 0 },
    ][cycle];
    if (weather.kind === 'rain' && session.world?.regionId === 'marquet') weather.kind = 'dust';
    else if (weather.kind === 'rain' && session.world?.regionId === 'shattered-teeth') weather.kind = 'ash';
    else if (weather.kind === 'rain' && session.world?.regionId === 'issyldra') weather.kind = 'snow';
    return { ...weather, label: weather.intensity ? `${weather.kind[0].toUpperCase()}${weather.kind.slice(1)} · ${['', 'Light', 'Medium', 'Heavy'][weather.intensity]}` : 'Clear' };
  }
  function paintWorldWeather(ctx, width, height, session, now) {
    if (session.location !== 'world') return;
    const weather = worldWeather(session);
    if (!weather.intensity) return;
    const level = weather.intensity, phase = now * (weather.kind === 'rain' ? .00022 : .000035);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, width, height); ctx.clip();
    if (weather.kind === 'mist') {
      ctx.globalCompositeOperation = 'screen';
      for (let layer = 0; layer < level + 1; layer += 1) {
        const depth = layer / (level + 1), drift = phase * (1 + depth * 2), y = height * (.18 + depth * .64) + Math.sin(drift * 3 + layer) * height * .06;
        const x = ((drift * width * .7 + layer * width * .47) % (width * 1.8)) - width * .4;
        const radius = width * (.25 + depth * .2), haze = ctx.createRadialGradient(x, y, 0, x, y, radius);
        haze.addColorStop(0, `rgba(186,211,216,${.035 + level * .018})`); haze.addColorStop(1, 'rgba(186,211,216,0)');
        ctx.fillStyle = haze; ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
    } else {
      const count = level * 30;
      const rain = weather.kind === 'rain', falling = weather.kind === 'snow';
      const drifting = weather.kind === 'dust' || weather.kind === 'ash';
      for (let layer = 0; layer < 3; layer++) {
        const depth = layer / 2, speed = .45 + depth * 1.7;
        const length = 5 + depth * 13 + level * 2, alpha = .1 + depth * .14 + level * .025;
        const radius = falling ? .8 + depth * 2.2 + level * .25 : .6 + depth * 1.6;
        ctx.beginPath();
        for (let i = layer; i < count; i += 3) {
          const seedX = (i * 127.1 + 19.7) % 997, seedY = (i * 311.7 + 71.3) % 991;
          const x = (seedX / 997 * (width + 100) + now * speed * (drifting ? .11 : .055)) % (width + 100) - 45;
          const y = (seedY / 991 * (height + 120) + now * speed * (falling ? .075 : drifting ? .035 : .26)) % (height + 120) - 55;
          if (rain) {
            ctx.moveTo(x, y);
            ctx.lineTo(x - length * .28, y + length);
          } else {
            ctx.moveTo(x + radius, y);
            ctx.arc(x, y, radius, 0, Math.PI * 2);
          }
        }
        if (rain) {
          ctx.strokeStyle = `rgba(${depth > .5 ? '201,226,237' : '142,187,206'},${alpha})`;
          ctx.lineWidth = .6 + depth * 1.1 + level * .12;
          ctx.stroke();
        } else {
          const color = falling ? '219,239,249' : weather.kind === 'ash' ? '242,139,81' : '227,195,132';
          ctx.fillStyle = `rgba(${color},${alpha + (falling ? .12 : 0)})`;
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }
  function drawAdventureMap(ctx, width, height, session, active, visible, playerX = session.player.x, playerY = session.player.y, effect, zoom = 1) {
    const map = active.map, { cell, ox, oy } = mapViewTransform(active.map, width, height, zoom, playerX, playerY);
    const town = session.location === 'town', world = session.location === 'world';
    const discovered = new Set(active.discovered ?? []), frameNow = performance.now();
    const townWindowKeys = new Set((active.windows ?? []).map(({ x, y }) => `${x},${y}`));
    const townDoorKeys = new Set((active.doors ?? []).map(({ x, y }) => `${x},${y}`));
    ctx.fillStyle = '#080e13'; ctx.fillRect(0, 0, width, height);
    for (let y = 0; y < map.height; y += 1) for (let x = 0; x < map.width; x += 1) {
      const key = `${x},${y}`; if (!discovered.has(key)) continue;
      const tile = map.cells[y][x], now = visible.has(key), variation = (x * 13 + y * 7) % 3;
      const room = tile === '.' ? active.rooms?.find((entry) => x >= entry.x && x < entry.x + entry.w && y >= entry.y && y < entry.y + entry.h) : null;
      let color;
      if (!now) color = tile === '#' ? '#11191f' : '#18211f';
      else if (world) {
        const terrain = active.terrain?.[y]?.[x], region = active.regionId;
        color = regionPalettes[region]?.[terrain] ?? '#263b2c';
      }
      else if (town && tile === '>') color = '#52614e';
      else if (town && tile === '#') color = ['#354047', '#3a454b', '#323e45'][variation];
      else if (town && y === 8) color = ['#46514c', '#4b5650', '#424e49'][variation];
      else if (room) color = room.palette[variation];
      else if (town) color = ['#252f2d', '#293431', '#222c2a'][variation];
      else if (tile === '#') color = ['#29343c', '#303c44', '#26323a'][variation];
      else color = ['#17232a', '#1b2830', '#202c31'][variation];
      const px = ox + x * cell, py = oy + y * cell;
      ctx.fillStyle = color; ctx.fillRect(px, py, cell, cell);
      ctx.strokeStyle = tile === '#' ? 'rgba(181,202,211,.23)' : 'rgba(166,194,198,.12)'; ctx.lineWidth = Math.max(1, cell * .025);
      ctx.strokeRect(px + .5, py + .5, Math.max(0, cell - 1), Math.max(0, cell - 1));
      if (tile === '#') {
        ctx.strokeStyle = 'rgba(224,235,239,.18)'; ctx.beginPath(); ctx.moveTo(px + 2, py + 2); ctx.lineTo(px + cell - 2, py + 2); ctx.moveTo(px + 2, py + 2); ctx.lineTo(px + 2, py + cell - 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(2,6,10,.32)'; ctx.beginPath(); ctx.moveTo(px + cell - 1, py + 2); ctx.lineTo(px + cell - 1, py + cell - 1); ctx.lineTo(px + 2, py + cell - 1); ctx.stroke();
        const seam = now && active.features?.find((feature) => feature.secretDoor && !feature.opened && feature.x === x && feature.y === y);
        if (seam) {
          ctx.strokeStyle = 'rgba(231,193,120,.58)'; ctx.lineWidth = Math.max(1, cell * .045); ctx.beginPath();
          ctx.moveTo(px + cell * .52, py + cell * .16); ctx.lineTo(px + cell * .48, py + cell * .43); ctx.lineTo(px + cell * .55, py + cell * .68); ctx.lineTo(px + cell * .49, py + cell * .86); ctx.stroke();
        }
        if (town && now && townWindowKeys.has(key)) paintTownWindow(ctx, px, py, cell);
      } else if (now && cell >= 12 && !world) {
        ctx.fillStyle = 'rgba(217,225,199,.24)'; ctx.beginPath(); ctx.arc(px + cell * .28, py + cell * .32, Math.max(1, cell * .035), 0, Math.PI * 2); ctx.fill();
      }
      if (world && tile === '#') {
        const terrain = active.terrain?.[y]?.[x];
        if (terrain === 'f') {
          const mark = active.regionId === 'marquet' ? '🌵' : active.regionId === 'shattered-teeth' ? '🌋' : active.regionId === 'wildemount' ? '🌲' : '🌳';
          paintLandmarkSprite(ctx, mark, px + cell / 2, py + cell / 2, cell, frameNow);
        }
        else if (terrain === 'm') {
          ctx.fillStyle = '#626d72'; ctx.strokeStyle = '#283239'; ctx.lineWidth = Math.max(1, cell * .045);
          ctx.beginPath(); ctx.moveTo(px + cell * .12, py + cell * .88); ctx.lineTo(px + cell * .5, py + cell * .12); ctx.lineTo(px + cell * .88, py + cell * .88); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#d8e3df'; ctx.beginPath(); ctx.moveTo(px + cell * .5, py + cell * .12); ctx.lineTo(px + cell * .38, py + cell * .46); ctx.lineTo(px + cell * .54, py + cell * .4); ctx.lineTo(px + cell * .68, py + cell * .55); ctx.closePath(); ctx.fill();
        } else if (terrain === 'w') {
          ctx.strokeStyle = 'rgba(137,220,237,.62)'; ctx.lineWidth = Math.max(1, cell * .06);
          for (let wave = 0; wave < 2; wave += 1) { const yy = py + cell * (.38 + wave * .3); ctx.beginPath(); ctx.moveTo(px + cell * .14, yy); ctx.quadraticCurveTo(px + cell * .3, yy - cell * .12, px + cell * .47, yy); ctx.quadraticCurveTo(px + cell * .66, yy + cell * .12, px + cell * .86, yy); ctx.stroke(); }
        }
      }
      if (now && world && cell >= 14 && active.terrain?.[y]?.[x] === 'w' && !reducedMotion()) {
        const ripple = (frameNow * .012 + x * 7 + y * 11) % 1;
        ctx.strokeStyle = `rgba(137,220,237,${.28 * (1 - ripple)})`; ctx.lineWidth = Math.max(1, cell * .025);
        ctx.beginPath(); ctx.ellipse(px + cell * .5, py + cell * .58, cell * (.12 + ripple * .3), cell * (.06 + ripple * .12), 0, 0, Math.PI * 2); ctx.stroke();
      }
      if (now && tile === '>') paintDoorSprite(ctx, px + cell / 2, py + cell / 2, cell, session.location === 'dungeon');
      if (town && now && townDoorKeys.has(key)) paintTownDoorway(ctx, px, py, cell);
    }
    if (!world) for (const decoration of active.decorations ?? []) {
      if (visible.has(`${decoration.x},${decoration.y}`)) paintTownDecoration(ctx, decoration, ox + decoration.x * cell, oy + decoration.y * cell, cell, frameNow);
    }
    const now = frameNow;
    paintLighting(ctx, width, height, cell, ox, oy, session, active, playerX, playerY, effect, now);
    const glyph = (x, y, mark, requireVisibility = true) => {
      if (requireVisibility && !visible.has(`${x},${y}`)) return;
      const cx = ox + (x + .5) * cell, cy = oy + (y + .5) * cell;
      ctx.font = `${cell * .82}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = Math.max(2, cell * .12); ctx.fillText(mark, cx, cy); ctx.shadowBlur = 0;
    };
    for (const [index, feature] of (active.features ?? []).entries()) {
      if (feature.secretDoor) continue;
      if (feature.shortcutGate && feature.opened) continue;
      const mark = featureMark(feature, index, town);
      if (mark === '📜') glyph(feature.x, feature.y, mark);
      else if (mark) paintLandmarkSprite(ctx, mark, ox + (feature.x + .5) * cell, oy + (feature.y + .5) * cell, cell, now);
    }
    for (const item of active.items ?? []) {
      if (item.hidden || !visible.has(`${item.x},${item.y}`)) continue;
      const revealKey = `${session.seed}:${active.id}:${item.id}`;
      let revealStart = itemRevealStarted.get(revealKey);
      if (revealStart === undefined) {
        revealStart = frameNow; itemRevealStarted.set(revealKey, revealStart);
        if (itemRevealStarted.size > 512) itemRevealStarted.delete(itemRevealStarted.keys().next().value);
      }
      const reveal = Math.max(0, Math.min(1, (frameNow - revealStart) / 320));
      const sightRadius = world ? 18 : town ? 32 : 8;
      const distance = Math.hypot(item.x - playerX, item.y - playerY);
      const edge = Math.max(.22, Math.min(1, (sightRadius - distance + 1.25) / 2.5));
      ctx.save(); ctx.globalAlpha = reveal * edge;
      glyph(item.x, item.y, item.definitionId?.includes('potion') ? '🧪' : '🎁');
      ctx.restore();
    }
    for (const enemy of active.enemies ?? []) {
      if (!visible.has(`${enemy.x},${enemy.y}`)) continue;
      const position = motionPosition(effect, enemy.id, enemy.x, enemy.y, now);
      const x = ox + (position.x + .5) * cell, y = oy + (position.y + .5) * cell;
      paintEnemySprite(ctx, enemy.type, x, y, cell, now, enemy.intent, position.moving, enemy.id); paintFactionBadge(ctx, x, y, cell, true);
    }
    for (const actor of active.actors ?? []) {
      if (actor.companionId && (session.campaign?.recruited ?? []).includes(actor.companionId)) continue;
      if (!visible.has(`${actor.x},${actor.y}`)) continue;
      if (actor.id === 'town-gate' && active.map.cells[actor.y]?.[actor.x] === '>') continue;
      const x = ox + (actor.x + .5) * cell, y = oy + (actor.y + .5) * cell;
      if (actor.companionId && !(session.campaign?.recruited ?? []).includes(actor.companionId)) { paintCompanionSprite(ctx, actor, x, y, cell, now); paintFactionBadge(ctx, x, y, cell); }
      else if (actor.id === 'merchant' || actor.id === 'missing-merchant') { paintNpcSprite(ctx, actor, x, y, cell, now); paintFactionBadge(ctx, x, y, cell); }
      else if (['healer', 'quest', 'town-gate', 'forgotten-temple', 'whispering-grove', 'regional-landmark'].includes(actor.id)) paintMarkerSprite(ctx, actor, ox + (actor.x + .5) * cell, oy + (actor.y + .5) * cell, cell, now);
      else glyph(actor.x, actor.y, actorMark(actor));
    }
    const party = (session.campaign?.party ?? []).map((id) => ({ member: window.AfterglowRpgContent?.campaign?.companions?.find((entry) => entry.id === id), position: session.campaign?.followerPositions?.[id] })).filter((entry) => entry.member && entry.position?.map === `${session.location}:${active.id}`);
    for (const { member, position } of party) {
      const moving = motionPosition(effect, `companion-${member.id}`, position.x, position.y, now);
      const x = ox + (moving.x + .5) * cell, y = oy + (moving.y + .5) * cell;
      paintCompanionSprite(ctx, { id: `companion-${member.id}`, companionId: member.id }, x, y, cell, now); paintFactionBadge(ctx, x, y, cell);
    }
    paintHeroSprite(ctx, ox + (playerX + .5) * cell, oy + (playerY + .5) * cell, cell, now,
      Boolean(effect?.actors?.some((actor) => actor.id === 'player' && now - effect.started < (actor.duration ?? 190))));
    if (effect?.deaths?.length) for (const death of effect.deaths) {
      const elapsed = now - effect.started, fade = Math.max(0, 1 - elapsed / 1450), cx = ox + (death.x + .5) * cell, cy = oy + (death.y + .5) * cell;
      if (fade <= 0) continue;
      ctx.save(); ctx.globalAlpha = fade; paintEnemySprite(ctx, death.type, cx, cy - elapsed / 1450 * cell * .35, cell, now, 'idle', false, death.id); ctx.fillStyle = death.type === 'slime' ? '#74edb8' : death.type === 'mage' ? '#b4a8ff' : '#ffd28a';
      for (let bit = 0; bit < 12; bit += 1) { const angle = bit * 2.399, distance = cell * (.15 + elapsed / 1450 * 1.05); ctx.beginPath(); ctx.arc(cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance, Math.max(1.2, cell * (.045 + (bit % 3) * .012)), 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    paintActionEffects(ctx, effect, cell, ox, oy, now);
    if (effect && effect.kind !== 'move' && now - effect.started < effect.duration) {
      const progress = Math.max(0, Math.min(1, (now - effect.started) / effect.duration)), cx = ox + (effect.x + .5) * cell, cy = oy + (effect.y + .5) * cell;
      const radius = cell * (.55 + progress * .75), color = effect.kind === 'locked' || effect.kind === 'telegraph' ? '#ff625d' : effect.spell === 'fireball' || effect.spell === 'bolt' ? '#ffad61' : effect.spell === 'frostNova' ? '#8de5ff' : effect.spell === 'venomDart' ? '#8ce274' : effect.spell === 'starfall' ? '#c7a3ff' : effect.kind === 'attack' ? '#ff7968' : effect.kind === 'loot' ? '#80e4ba' : effect.kind === 'portal' ? '#c0a9ff' : '#ffe18f';
      ctx.save(); ctx.globalAlpha = 1 - progress; ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, cell * .07); ctx.shadowColor = color; ctx.shadowBlur = cell * .55;
      ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.stroke();
      if (effect.kind === 'attack') { ctx.lineWidth = Math.max(2, cell * .12); ctx.beginPath(); ctx.moveTo(cx - cell * .35, cy - cell * .42); ctx.lineTo(cx + cell * .35, cy + cell * .42); ctx.moveTo(cx + cell * .35, cy - cell * .42); ctx.lineTo(cx - cell * .35, cy + cell * .42); ctx.stroke(); }
      ctx.restore();
    }
    paintWorldWeather(ctx, width, height, session, now);
    if (zoom !== 1) {
      ctx.save(); ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(11,17,22,.82)'; ctx.fillRect(width - 62, 7, 54, 22);
      ctx.fillStyle = '#dce8eb'; ctx.fillText(`${Math.round(zoom * 100)}%`, width - 16, 12); ctx.restore();
    }
    return { cell, ox, oy };
  }
  function paintAdventureCanvas(canvas, session, active, visible, effect, zoom, playerX = session.player.x, playerY = session.player.y) {
    const rect = canvas.getBoundingClientRect(); if (!rect.width || !rect.height) return;
    const logical = logicalCanvasSize(canvas, rect), ratio = window.devicePixelRatio || 1;
    const width = Math.round(logical.width * ratio), height = Math.round(logical.height * ratio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext('2d'); ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawAdventureMap(ctx, logical.width, logical.height, session, active, visible, playerX, playerY, effect, zoom);
  }
  const ACTIVE_SAVE_KEY = 'afterglow-rpg-active-save';
  const ACTIVE_3D_SAVE_KEY = 'afterglow-rpg-active-3d-save';
  function activeSave(projected) {
    try { return localStorage.getItem(projected ? ACTIVE_3D_SAVE_KEY : ACTIVE_SAVE_KEY); } catch { return null; }
  }
  function movementCheckpoint(store, isBusy, redraw, report) {
    let timer, pending = false, saving = null;
    function cancel() { clearTimeout(timer); timer = undefined; pending = false; }
    async function flush() {
      if (saving) await saving.catch(() => {});
      if (!pending) return;
      if (isBusy()) { schedule(); return; }
      cancel();
      saving = store();
      try { await saving; redraw(); }
      catch (error) { pending = true; report(error); }
      finally { saving = null; }
    }
    function schedule() {
      pending = true;
      clearTimeout(timer);
      timer = setTimeout(() => { void flush(); }, 550);
    }
    async function merge() {
      if (saving) await saving.catch(() => {});
      cancel();
    }
    return { schedule, flush, merge };
  }


  function bindCampaignCamera(canvas, motion, repaint) {
    const control = button('Third person');
    control.type = 'button';
    control.title = 'Toggle third-person camera (V). Right-drag to orbit.';
    control.setAttribute('aria-pressed', String(Boolean(motion.thirdPerson)));
    const toggle = () => {
      motion.thirdPerson = !motion.thirdPerson;
      control.setAttribute('aria-pressed', String(motion.thirdPerson));
      canvas.focus({ preventScroll: true });
      repaint();
    };
    control.addEventListener('pointerdown', event => event.preventDefault());
    control.addEventListener('click', toggle);
    canvas.addEventListener('keydown', event => {
      if (event.code !== 'KeyV' || event.ctrlKey || event.altKey || event.metaKey) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) toggle();
    });
    let orbit;
    canvas.addEventListener('pointerdown', event => {
      if (!motion.thirdPerson || event.button !== 2) return;
      event.preventDefault();
      orbit = { id: event.pointerId, x: event.clientX };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', event => {
      if (!orbit || orbit.id !== event.pointerId || !(event.buttons & 2)) return;
      motion.cameraYaw = ((motion.cameraYaw ?? 0) - (event.clientX - orbit.x) * .008) % (Math.PI * 2);
      orbit.x = event.clientX;
      repaint();
    });
    canvas.addEventListener('lostpointercapture', () => { orbit = null; });
    canvas.addEventListener('contextmenu', event => { if (motion.thirdPerson) event.preventDefault(); });
    return control;
  }

  function followProjectedCamera(motion, x, z, time) {
    const camera = motion.camera;
    if (time === undefined) return;
    const dt = motion.cameraTime === undefined ? 1 / 60 : Math.min(.05, (time - motion.cameraTime) / 1000);
    motion.cameraTime = time;
    const follow = 1 - Math.exp(-Math.max(dt, 0) * 10);
    camera.x += (x + .5 - camera.x) * follow;
    camera.z += (z + .5 - camera.z) * follow;
  }
  function idleFrameDue(motion, time, zoom) {
    if (motion.idleZoom === zoom && motion.idleCamera === motion.thirdPerson && motion.idleYaw === motion.cameraYaw &&
      time - motion.idleFrame < 1000 / 30) return false;
    motion.idleCamera = motion.thirdPerson;
    motion.idleYaw = motion.cameraYaw;
    motion.idleZoom = zoom;
    motion.idleFrame = time;
    return true;
  }
  function projectedAtmosphere(session, active) {
    if (reducedMotion()) return false;
    if (session.location === 'world') {
      const weather = worldWeather(session);
      return weather.intensity > 0 && weather.kind !== 'mist';
    }
    return active.actors?.some(actor => actor.id === 'healer' &&
      Math.hypot(actor.x - session.player.x, actor.y - session.player.y) < 4.5);
  }
  function paintProjectedWorld(ctx, width, height, session, active, x, z, zoom, motion) {
    motion.reducedEffects = reducedMotion();
    const aim = window.AfterglowDescend3D.paintCampaign(ctx, width, height, session, active, x, z, zoom, motion);
    if (!motion.reveal && session.location === 'world' && projectedAtmosphere(session, active)) {
      paintWorldWeather(ctx, width, height, session, performance.now());
    }
    return aim;
  }
  const projectedSaveKey = (id) => `afterglow-descend-3d-save:${id}`;
  function readProjectedSave(id) {
    const entry = JSON.parse(localStorage.getItem(projectedSaveKey(id)) ?? 'null');
    return { save: entry, revision: entry?.revision ?? 0 };
  }
  function writeProjectedSave(save, revision) {
    if (readProjectedSave(save.id).revision !== revision) return { ok: false };
    localStorage.setItem(projectedSaveKey(save.id), JSON.stringify({ ...save, revision: revision + 1 }));
    return { ok: true, revision: revision + 1 };
  }

  function announceSave(id, projected = false) {
    const key = projected ? ACTIVE_3D_SAVE_KEY : ACTIVE_SAVE_KEY;
    if (projected && activeSave(true) === id) return;
    try { localStorage.setItem(key, id); } catch { /* The save IPC remains authoritative if browser storage is unavailable. */ }
    window.dispatchEvent(new CustomEvent(key, { detail: id }));
  }
  function publishSession(id, revision, session) {
    window.dispatchEvent(new CustomEvent('afterglow-rpg-session', { detail: { id, revision, session: structuredClone(session) } }));
  }

  function renderQuestJournal(body, session, engine, node, button) {
    const content = engine.content(), active = [], available = [], completed = [];
    const add = (bucket, title, description, reward = '', current = false) => {
      const card = node('article', `descend-quest-card ${current ? 'campaign-current' : ''}`);
      card.append(node('strong', '', `${current ? 'NOW · ' : ''}${title}`));
      card.append(node('p', '', description));
      if (reward) card.append(node('small', '', `Reward · ${reward}`));
      bucket.push(card);
    };
    const chapter = content.campaign.chapters.find((entry) => entry.id === session.campaign.chapterId);
    if (chapter) {
      const stage = Math.max(0, Math.min(chapter.stages.length - 1, (session.campaign.stage ?? 1) - 1));
      add(active, chapter.title, `Step ${stage + 1}/${chapter.stages.length} · ${chapter.stages[stage]}`, `${chapter.rewardGold} gold · ${chapter.rewardXp} XP · ${chapter.boss}`, true);
    }
    if (session.quest.active && !session.quest.completed) {
      const index = Math.max(0, Math.min(content.quest.stages.length - 1, (session.quest.stage ?? 1) - 1));
      add(active, content.quest.name, `Step ${index + 1}/${content.quest.stages.length} · ${content.quest.stages[index]}`, `${content.quest.rewardGold} gold · ${content.quest.rewardXp} XP · ${content.items.find((item) => item.id === content.quest.rewardItem)?.name}`, active.length === 0);
    }
    const details = {
      'temple-site': { title: 'The Forgotten Temple', description: 'Find the entrance east of the river.', reward: '20 gold · 35 XP' },
      'missing-merchant': { title: content.sideQuest.name, description: 'Find the merchant in the northern woods.', reward: '45 gold · 60 XP' },
      'storm-song': { title: content.weaponQuest.name, description: content.weaponQuest.description, reward: `100 gold · 180 XP · ${content.items.find((item) => item.id === content.weaponQuest.rewardItem)?.name}` },
    };
    for (const quest of session.sideQuests ?? []) {
      const detail = details[quest.id]; if (!detail) continue;
      const progress = quest.id === 'storm-song' ? ` · ${quest.progress ?? 0}/${content.weaponQuest.required} ranged foes` : '';
      const description = `${detail.description}${quest.active && !quest.completed ? progress : ''}`;
      const acceptance = quest.id === 'storm-song'
        ? 'Accept at the Wayfarer’s Rest quest board; the board will direct you to the regional envoy.'
        : 'Accept from the quest board in Wayfarer’s Rest.';
      add(quest.completed ? completed : quest.active ? active : available, detail.title,
        quest.completed ? 'Complete · reward granted automatically.' : quest.active ? description : `${description} · ${acceptance}`, detail.reward,
        Boolean(quest.active && !quest.completed && active.length === 0));
    }
    if (session.quest.completed) add(completed, content.quest.name, 'Complete · the Hollow King has fallen.', `${content.quest.rewardGold} gold · ${content.quest.rewardXp} XP · ${content.items.find((item) => item.id === content.quest.rewardItem)?.name}`);
    for (const entry of content.campaign.chapters) {
      if (session.campaign.completed.includes(entry.id)) add(completed, entry.title, `Complete · ${entry.boss} defeated.`, `${entry.rewardGold} gold · ${entry.rewardXp} XP · ${content.items.find((item) => item.id === entry.rewardItem)?.name}`);
      else if (!chapter && !session.campaign.chapterId && !session.campaign.completed.includes(entry.id) && content.campaign.chapters.findIndex((candidate) => candidate.id === entry.id) === session.campaign.completed.length) {
        available.push(node('article', 'descend-quest-card', undefined));
        const card = available.at(-1); card.append(node('strong', '', `Next · ${entry.title}`), node('p', '', entry.premise), node('small', '', `Accept at the Wayfarer’s Rest quest board; then speak with the regional envoy in ${content.campaign.regions.find((region) => region.id === entry.region)?.name}. · ${entry.rewardGold} gold · ${entry.rewardXp} XP`));
      }
    }
    const activeHeading = node('h4', '', 'Active & current');
    body.append(activeHeading);
    if (!active.length) body.append(node('p', 'descend-quest-empty', 'No active quests. Check the board in Wayfarer’s Rest for the next lead.'));
    for (const card of active) body.append(card);
    if (available.length) {
      body.append(node('h4', '', 'Available · acceptance location shown on each quest'));
      for (const card of available) body.append(card);
    }
    const archive = node('details', 'descend-completed-quests');
    archive.append(node('summary', '', `Completed · ${completed.length}`));
    for (const card of completed) archive.append(card);
    if (!completed.length) archive.append(node('p', '', 'Completed quests will be recorded here.'));
    body.append(archive);
    const note = node('small', 'descend-build-hint', `Campaign · ${content.campaign.title} · ${session.campaign.completed.length}/${content.campaign.chapters.length} chapters complete${session.campaign.ending ? ` · Ending: ${content.campaign.endings.find((ending) => ending.id === session.campaign.ending)?.title}` : ''}`);
    body.append(note);
  }

  function nearbyPartyCompanion(session, active, x = session.player.x, y = session.player.y, exact = false) {
    const mapId = `${session.location}:${active.id}`;
    return (session.campaign?.party ?? []).map((id) => {
      const member = window.AfterglowRpgContent?.campaign?.companions?.find((entry) => entry.id === id);
      const position = session.campaign?.followerPositions?.[id];
      return member && position?.map === mapId ? { member, position, distance: Math.abs(position.x - x) + Math.abs(position.y - y) } : null;
    }).filter((entry) => entry && (exact ? entry.distance === 0 : entry.distance <= 1))
      .sort((a, b) => a.distance - b.distance)[0] ?? null;
  }

  function renderLinkedView(content, widget, context) {
    const { node, button, save, api } = context, engine = window.AfterglowRpgEngine;
    const root = node('section', `descend-linked descend-view-${widget.type}`);
    const header = node('div', 'descend-linked-header');
    const title = node('strong', '', widget.title || registry[widget.type].title);
    const runLabel = node('span', 'descend-run-label');
    const message = node('div', 'descend-linked-message', 'Loading shared run…');
    const body = node('div', 'descend-linked-body');
    const actionHotbar = node('div', 'descend-linked-hotbar');
    actionHotbar.addEventListener('pointerdown', event => {
      if (event.button === 0 && event.target.closest('[data-linked-ability]')) event.preventDefault();
    });
    header.append(title, runLabel); root.append(header, message, body, actionHotbar); content.append(root);
    const data = widget.extra ??= {};
    const projected = data.projected === true;
    if (projected) root.classList.add('descend-compact-rpg');
    const projectedMap = projected && widget.type === 'descend-world';
    const activeSaveEvent = projected ? ACTIVE_3D_SAVE_KEY : ACTIVE_SAVE_KEY;
    let saveId = activeSave(projected) || (projected ? context.getProjectedSaveId?.() : null) || data.saveId || null;
    if (projected && saveId) data.saveId = saveId;
    let revision = 0, session = null, busy = false, disposed = false, walkToken = 0, mapCanvas, interactionPanel, regionBar, panelMode = null, sprintHeld = false, slowMode = false, controlUsed = false, characterTab = 'character', mapZoom = 1, lastMoveStep = 0;
    let visualEffect = null, feedbackText = '', feedbackTimer, effectFrame, mapVisible = null;
    const held = new Map();
    const motion = { fx: 0, fz: -1, stride: 0 };
    let freePosition, lastFrame, aimProjected;
    const checkpoint = movementCheckpoint(storeLinked, () => busy, draw, error => { message.textContent = error.message; });
    function position(active) {
      const { x, y } = session.player;
      if (freePosition?.floor !== active || Math.round(freePosition.x) !== x || Math.round(freePosition.z) !== y) {
        if (freePosition?.floor !== active) motion.camera = { x: x + .5, z: y + .5 };
        freePosition = { x, z: y, floor: active };
      }
      return freePosition;
    }
    function paintLinkedMap(active, visible, playerPosition, frameTime) {
      if (!projectedMap) {
        paintAdventureCanvas(mapCanvas, session, active, visible, visualEffect, mapZoom, playerPosition.x, playerPosition.y);
        return;
      }
      const rect = mapCanvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const { width, height } = logicalCanvasSize(mapCanvas, rect);
      const ratio = mapCanvas.ownerDocument.defaultView.devicePixelRatio || 1;
      const pixelWidth = Math.round(width * ratio), pixelHeight = Math.round(height * ratio);
      if (mapCanvas.width !== pixelWidth) mapCanvas.width = pixelWidth;
      if (mapCanvas.height !== pixelHeight) mapCanvas.height = pixelHeight;
      const ctx = mapCanvas.getContext('2d');
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const player = position(active);
      followProjectedCamera(motion, player.x, player.z, frameTime);
      aimProjected = paintProjectedWorld(ctx, width, height, session, active, player.x, player.z, mapZoom, motion);
    }
    function walkLinkedMap(active, time) {
      const dt = lastFrame === undefined ? 0 : Math.min((time - lastFrame) / 1000, .033);
      lastFrame = time;
      if (busy || motion.action || motion.reveal || mapCanvas.ownerDocument.activeElement !== mapCanvas || !held.size) return;
      let x = 0, z = 0;
      for (const [dx, dz] of held.values()) { x += dx; z += dz; }
      x = Math.sign(x); z = Math.sign(z);
      const length = Math.hypot(x, z);
      if (!length) return;
      const speed = (sprintHeld ? 3.85 : 2.85) + .25 * (engine.movementSpeed(session) - 1);
      const previous = position(active);
      const next = window.AfterglowDescend3D.driveCampaign(active, previous, motion, x, z, speed, dt);
      const dx = Math.round(next.x) - session.player.x, dz = Math.round(next.z) - session.player.y;
      if (dx && dz) next.z = session.player.y + Math.sign(dz) * .499;
      const step = Math.hypot(next.x - previous.x, next.z - previous.z);
      if (step) {
        motion.fx = (next.x - previous.x) / step;
        motion.fz = (next.z - previous.z) / step;
        motion.stride += 9 * step;
        motion.lastStride = performance.now();
      }
      freePosition = { ...next, floor: active };
      if (dx || dz) {
        const { x, y } = session.player;
        void commit({ type: 'move', dx, dy: dx ? 0 : dz, pathStep: true }, true);
        if (session.player.x === x && session.player.y === y && engine.activeFloor(session).id === active.id) {
          freePosition = { ...previous, floor: engine.activeFloor(session) };
        }
      }
    }
    function showVisual(details, broadcast = true) {
      if (!details) return;
      visualEffect = { ...details, started: performance.now(), duration: details.duration ?? 900 };
      feedbackText = details.message ?? '';
      clearTimeout(feedbackTimer);
      feedbackTimer = setTimeout(() => { feedbackText = ''; visualEffect = null; draw(); }, 4200);
      if (broadcast) window.dispatchEvent(new CustomEvent('afterglow-rpg-visual', { detail: { id: saveId, origin: widget.id, effect: visualEffect } }));
      draw();
    }
    function onVisual(event) { if (event.detail?.id === saveId && event.detail.origin !== widget.id) showVisual(event.detail.effect, false); }
    function requestMapFrame() {
      effectFrame ??= requestAnimationFrame((time) => { effectFrame = undefined; animateMap(time); });
    }
    function animateMap(time = performance.now()) {
      if (disposed || document.hidden || !mapCanvas?.isConnected || !session || widget.type !== 'descend-world') return;
      const active = engine.activeFloor(session), playerPosition = motionPosition(visualEffect, 'player', session.player.x, session.player.y, performance.now());
      let effectsActive = false;
      if (projectedMap) {
        const engine3D = window.AfterglowDescend3D;
        effectsActive = engine3D.animateEffects(motion, time);
        engine3D.tickStrike(motion, time, active, () => {
          const target = engine3D.strikeTarget(active, session.player, position(active), motion);
          if (target) attackNearby(target.id);
        });
        walkLinkedMap(active, time);
      }
      const moving = projectedMap && (effectsActive || motion.followersMoving || projectedAtmosphere(session, active) || held.size || motion.action ||
        motion.camera && Math.hypot(motion.camera.x - freePosition.x - .5, motion.camera.z - freePosition.z - .5) > .02);
      if (!projectedMap || moving || idleFrameDue(motion, time, mapZoom))
        paintLinkedMap(engine.activeFloor(session), mapVisible ?? engine.visibleCells(session), playerPosition, time);
      if ((moving || !reducedMotion()) && root.getClientRects().length) effectFrame ??= requestAnimationFrame((time) => { effectFrame = undefined; animateMap(time); });
      else lastFrame = undefined;
    }
    function onVisibilityChange() {
      if (document.hidden) { held.clear(); sprintHeld = false; lastFrame = undefined; motion.action = null; if (effectFrame !== undefined) cancelAnimationFrame(effectFrame); effectFrame = undefined; }
      else draw();
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    function interactionNearby() {
      if (!session || busy) return;
      const active = engine.activeFloor(session), { x, y } = session.player;
      const adjacent = (entry) => Math.abs(entry.x - x) + Math.abs(entry.y - y) <= 1;
      const actor = (active.actors ?? []).filter(adjacent).sort((a, b) => Math.abs(a.x - x) + Math.abs(a.y - y) - Math.abs(b.x - x) - Math.abs(b.y - y))[0];
      if (actor?.id === 'merchant' && session.location === 'town') {
        panelMode = 'merchant'; showVisual({ x: actor.x, y: actor.y, kind: 'interact', message: 'Mara opens her shop.' }); return;
      }
      if (actor) { void commit({ type: 'interact', target: actor.id }); return; }
      const companion = nearbyPartyCompanion(session, active);
      if (companion) { void commit({ type: 'companion-talk', companionId: companion.member.id }); return; }
      const item = (active.items ?? []).find(adjacent);
      if (item) { void commit({ type: 'interact', target: item.id }); return; }
      const featureIndex = (active.features ?? []).map((feature, index) => ({ feature, index, distance: Math.abs(feature.x - x) + Math.abs(feature.y - y) }))
        .filter(({ feature, distance }) => distance <= 1 && !(feature.opened && (feature.secretDoor || feature.shortcutGate)))
        .sort((a, b) => Number(Boolean(b.feature.secretDoor || b.feature.shortcutGate)) - Number(Boolean(a.feature.secretDoor || a.feature.shortcutGate)) || a.distance - b.distance)[0]?.index;
      if (featureIndex !== undefined) { void commit({ type: 'interact', target: `feature:${featureIndex}` }); return; }
      if ((session.location === 'town' || session.location === 'dungeon') && adjacent(active.map.exit)) {
        void commit({ type: 'interact', target: session.location === 'town' ? 'gate' : 'stairs' }); return;
      }
      showVisual({ x, y, kind: 'interact', message: 'Nothing nearby to interact with.' });
    }
    function attackNearby(targetId) {
      const active = engine.activeFloor(session), p = session.player;
      const enemy = targetId ? active.enemies.find((entry) => entry.id === targetId) : active.enemies
        .filter((entry) => Math.abs(entry.x - p.x) + Math.abs(entry.y - p.y) <= 1)
        .sort((a, b) => Math.abs(a.x - p.x) + Math.abs(a.y - p.y) - Math.abs(b.x - p.x) - Math.abs(b.y - p.y))[0];
      if (!enemy) { showVisual({ x: p.x, y: p.y, kind: 'attack', message: 'No enemy is close enough to strike.' }); return; }
      if (Math.abs(enemy.x - p.x) + Math.abs(enemy.y - p.y) > 1) { showVisual({ x: enemy.x, y: enemy.y, kind: 'attack', message: `Approach ${engine.content().enemies[enemy.type].name} to strike.` }); return; }
      void commit({ type: 'cast', abilityId: 'strike', targetId: enemy.id });
    }
    function beginLinkedStrike(aim) {
      if (busy || motion.action || session.location === 'town') return;
      window.AfterglowDescend3D.startStrike(motion, engine.activeFloor(session), aim);
      effectFrame ??= requestAnimationFrame((time) => { effectFrame = undefined; animateMap(time); });
    }
    const onSprintKeyup = (event) => {
      if (projectedMap) {
        held.delete(event.code || event.key);
        if (!held.size) motion.vx = motion.vz = 0;
      }
      if (event.key === 'Shift') sprintHeld = false;
      if (event.key === 'Control') {
        if (!projectedMap && !controlUsed && root.contains(document.activeElement)) { slowMode = !slowMode; draw(); }
        controlUsed = false;
      }
    };
    window.addEventListener('keyup', onSprintKeyup);
    window.addEventListener('afterglow-rpg-visual', onVisual);
    const resizeObserver = new ResizeObserver(() => draw());
    resizeObserver.observe(root);
    const removalObserver = new MutationObserver(() => {
      if (!root.isConnected) {
        disposed = true; walkToken += 1; removalObserver.disconnect(); resizeObserver.disconnect();
        if (projectedMap) void checkpoint.flush();
        window.removeEventListener('afterglow-rpg-session', onSession);
        window.removeEventListener(activeSaveEvent, onActiveSave);
        window.removeEventListener('afterglow-widget-zoom', onWidgetZoom);
        window.removeEventListener('keyup', onSprintKeyup);
        window.removeEventListener('afterglow-rpg-visual', onVisual); clearTimeout(feedbackTimer);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        if (effectFrame !== undefined) cancelAnimationFrame(effectFrame);
      }
    });
    removalObserver.observe(content, { childList: true });

    function draw() {
      if (disposed) return;
      if (!session) { body.replaceChildren(); return; }
      if (projected) engine.useOpenTerrain(session);
      if (widget.type !== 'descend-world') body.replaceChildren();
      runLabel.textContent = session ? `Run · ${session.seed}` : 'Run';
      const weatherLine = session.location === 'world' ? ` · ${worldWeather(session).label}` : '';
      message.textContent = `${session.location === 'town' ? 'Wayfarer’s Rest' : session.location === 'world' ? `${session.world?.regionName ?? 'Whispering Wilds'} · Day ${Math.floor(session.turn / 80) + 1}` : `${session.campaign.chapterId ? engine.content().campaign.chapters.find((chapter) => chapter.id === session.campaign.chapterId)?.title + ' · ' : ''}Floor ${session.activeFloor + 1} · Turn ${session.turn}`}${weatherLine} · Seed ${session.seed}${projected ? '' : ` · One-tile ${slowMode ? 'ON' : 'OFF'} (tap Ctrl)`}`;
      const p = session.player;
      if (widget.type === 'descend-world') {
        if (!mapCanvas || !mapCanvas.isConnected) {
          mapCanvas = node('canvas', 'descend-linked-map'); mapCanvas.tabIndex = 0;
          if (projectedMap) mapCanvas.classList.add('descend-linked-map-3d');
          interactionPanel = node('section', 'descend-linked-interaction'); regionBar = node('div', 'descend-linked-regions');
          body.style.position = 'relative';
          interactionPanel.style.cssText = 'position:absolute;z-index:2;left:10px;right:10px;bottom:10px;max-height:45%;overflow:auto;padding:12px;border:1px solid #64818a;border-radius:10px;color:var(--text);background:rgba(20,30,39,.96);box-shadow:0 8px 28px rgba(0,0,0,.48)';
          mapCanvas.style.flex = '1 1 0'; mapCanvas.style.minHeight = '0'; regionBar.style.cssText = 'display:flex;flex-wrap:wrap;gap:5px;flex:none';
          mapCanvas.setAttribute('aria-label', 'Shared RPG map. Scroll to zoom the map; Ctrl+scroll to zoom the widget. Click a tile to walk. Use arrow keys or WASD to move; tap Control to toggle one-tile mode or hold it for one slow move, Shift to sprint; Q uses skill 1, E uses skill 2, and F interacts. Inspect landmarks and look for hairline cracks in dungeon walls.'); body.replaceChildren(regionBar, mapCanvas);
          if (projectedMap) mapCanvas.setAttribute('aria-label', '3D adventure world. Hold WASD or arrows to move, Shift to sprint, left click or J for Strike (skill 1), Q for skill 2, E for skill 3, and F to interact.');
          mapCanvas.addEventListener('wheel', (event) => {
            if (event.ctrlKey) { controlUsed = true; return; }
            if (event.deltaY === 0) return;
            event.preventDefault();
            mapZoom = Math.max(.6, Math.min(3, mapZoom * Math.exp(-event.deltaY * .001)));
            if (projectedMap) effectFrame ??= requestAnimationFrame((time) => { effectFrame = undefined; animateMap(time); });
            else { mapZoom = Math.round(mapZoom * 100) / 100; draw(); }
          }, { passive: false });
          body.append(interactionPanel);
          if (projectedMap) regionBar.append(bindCampaignCamera(mapCanvas, motion, requestMapFrame));
          mapCanvas.addEventListener('pointerdown', () => mapCanvas.focus());
          mapCanvas.addEventListener('blur', () => { held.clear(); sprintHeld = false; lastFrame = undefined; });
          mapCanvas.addEventListener('keydown', (event) => {
            if (projectedMap && motion.reveal) {
              event.preventDefault(); event.stopPropagation();
              if (event.key === 'Escape') { motion.reveal = null; draw(); }
              return;
            }
            if (event.key === 'Shift') { sprintHeld = true; return; }
            if (event.key === 'Control') { if (!event.repeat) controlUsed = false; return; }
            const direction = directions[event.key] ?? directions[event.key.toLowerCase()];
            if (direction) {
              event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
              if (projectedMap) {
                held.set(event.code || event.key, direction);
                effectFrame ??= requestAnimationFrame((time) => { effectFrame = undefined; animateMap(time); });
                return;
              }
              if (event.ctrlKey) controlUsed = true;
              const now = performance.now(), sprintHeldNow = event.shiftKey || sprintHeld, slow = event.ctrlKey || (slowMode && !sprintHeldNow), sprint = !event.ctrlKey && sprintHeldNow, interval = 120;
              if (!event.repeat || now - lastMoveStep >= interval) {
                lastMoveStep = now; walkToken += 1; void commit({ type: 'move', dx: direction[0], dy: direction[1], sprint, slow });
              }
              return;
            }
            if (event.repeat) return;
            const key = event.key.toLowerCase();
            if (key === 'q' || key === 'e') {
              event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
              const slot = (key === 'q' ? 0 : 1) + Number(projectedMap);
              const ability = engine.unlockedAbilities(session)[slot];
              if (ability) useAbility(ability.id);
              return;
            }
            if (key === 'f' || event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); interactionNearby(); return; }
            if (projectedMap && key === 'j') {
              event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
              beginLinkedStrike();
            }
          }, true);
        }
        const floor = engine.activeFloor(session), visibleNow = mapVisible = engine.visibleCells(session);
        const unlockedRegionIds = engine.unlockedRegions(session), shownRegionIds = [...regionBar.querySelectorAll('[data-region-id]')].map((entry) => entry.dataset.regionId);
        if (unlockedRegionIds.join('|') !== shownRegionIds.join('|')) {
          regionBar.querySelectorAll('[data-region-id]').forEach(travel => travel.remove());
          for (const regionId of unlockedRegionIds) {
            const region = engine.content().campaign.regions.find((entry) => entry.id === regionId);
            const travel = button(region?.name ?? 'Whispering Wilds'); travel.type = 'button'; travel.dataset.regionId = regionId;
            travel.title = region?.subtitle ?? 'Wayfarer’s Rest'; regionBar.append(travel);
          }
        }
        for (const travel of regionBar.querySelectorAll('[data-region-id]')) {
          const selected = session.location === 'world' && session.world.regionId === travel.dataset.regionId;
          travel.disabled = selected;
          travel.setAttribute('aria-current', selected ? 'location' : 'false');
        }
        const playerPosition = motionPosition(visualEffect, 'player', session.player.x, session.player.y, performance.now());
        paintLinkedMap(floor, visibleNow, playerPosition);
        if (!document.hidden && root.getClientRects().length &&
          (projectedMap ? motion.reveal || motion.cues?.length || motion.actorSteps?.size || motion.followersMoving || !reducedMotion() : !reducedMotion())) {
          effectFrame ??= requestAnimationFrame((time) => { effectFrame = undefined; animateMap(time); });
        }
        actionHotbar.replaceChildren();
        for (const ability of engine.unlockedAbilities(session)) {
          const action = button('');
          action.append(node('span', 'descend-hotbar-icon'), node('span', 'descend-hotbar-name'), node('small', 'descend-hotbar-cost'));
          action.type = 'button'; action.dataset.linkedAbility = ability.id;
          const icon = action.querySelector('.descend-hotbar-icon'), name = action.querySelector('.descend-hotbar-name'), cost = action.querySelector('.descend-hotbar-cost');
          icon.textContent = abilityIcons[ability.id] ?? '✨'; name.textContent = ability.name; cost.textContent = `${ability.mana} MP`;
          action.disabled = session.location === 'town' || p.mana < ability.mana || (p.cooldowns[ability.id] ?? 0) > 0 || ability.heal && p.hp === p.maxHp;
          action.title = `${ability.name} · ${ability.description ?? ability.type ?? 'Ability'} · ${ability.mana} MP`;
          actionHotbar.append(action);
        }
        interactionPanel.replaceChildren();
        interactionPanel.hidden = true;
        if (['companion', 'companion-invite', 'companion-chat'].includes(panelMode)) {
          const companion = engine.content().campaign.companions.find((entry) => entry.id === data.companionDialogId);
          if (companion) {
            const close = button('Close'); close.type = 'button'; close.dataset.closeInteraction = 'true';
            interactionPanel.append(close, node('strong', '', `${companion.name} · ${companion.role}`), node('p', '', `Friendly · ${companion.name} is not hostile.`), node('p', '', `“${companion.dialogue}”`));
            if (panelMode === 'companion-chat') {
              const bond = session.campaign.bondCompleted.includes(companion.id) ? 'Personal quest complete.' : `Personal quest · ${companion.personalQuest} · Bond ${session.campaign.bonds[companion.id] ?? 0}/${engine.content().campaign.bondGoal}.`;
              interactionPanel.append(node('p', '', bond));
            } else if (panelMode === 'companion') {
              interactionPanel.append(node('p', '', `${companion.name} has a personal matter to discuss before making any promises.`));
              const talk = button(`Ask about ${companion.personalQuest}`); talk.type = 'button'; talk.dataset.companionTalk = 'true'; talk.disabled = busy; interactionPanel.append(talk);
            } else {
              interactionPanel.append(node('p', '', `They told you about “${companion.personalQuest}” and are ready to discuss joining.`));
              const invite = button(session.campaign.party.length < engine.content().campaign.partyLimit ? 'Invite to party' : 'Invite to company · waits at camp'); invite.type = 'button'; invite.dataset.recruit = 'true'; invite.disabled = busy; interactionPanel.append(invite);
            }
            interactionPanel.hidden = false;
          }
        } else if (panelMode === 'merchant' && session.location === 'town') {
          const heading = node('strong', '', `${engine.content().merchant.name} · Mara’s shop`);
          const close = button('Close'); close.type = 'button'; close.dataset.closeInteraction = 'true';
          interactionPanel.append(heading, node('p', '', '“Need supplies for the descent? Take a look.”'));
          const stock = node('div', 'descend-linked-merchant-stock');
          for (const itemId of engine.content().merchant.stock) {
            const item = engine.content().items.find((entry) => entry.id === itemId);
            const buy = button(`Buy ${item.name} · ${item.value}g`); buy.type = 'button'; buy.dataset.command = 'buy'; buy.dataset.itemId = item.id;
            buy.disabled = busy || session.player.gold < item.value || session.player.inventory.length >= 24; stock.append(buy);
          }
          for (const owned of session.player.inventory) {
            const item = engine.content().items.find((entry) => entry.id === owned.definitionId); if (!item) continue;
            const sell = button(`Sell ${item.name} · ${Math.max(1, Math.floor(item.value / 2))}g`); sell.type = 'button'; sell.dataset.command = 'sell'; sell.dataset.itemId = owned.id;
            sell.disabled = busy; stock.append(sell);
          }
          interactionPanel.prepend(close); interactionPanel.append(stock);
          interactionPanel.hidden = false;
        } else if (panelMode === 'recovery' && session.location === 'town') {
          const close = button('Close'); close.type = 'button'; close.dataset.closeInteraction = 'true';
          interactionPanel.append(close, node('strong', '', 'Wayfarer shrine'), node('p', '', 'The shrine can restore your health and recover your lost pack.'));
          const recover = button(p.recoverable?.length ? 'Recover pack · 10g' : 'Restore · 10g'); recover.type = 'button'; recover.dataset.command = 'recover';
          recover.disabled = busy || p.gold < 10 || p.hp === p.maxHp && p.mana === p.maxMana && !p.recoverable?.length;
          interactionPanel.append(recover); interactionPanel.hidden = false;
        } else if (panelMode === 'campaign-briefing' && session.location === 'town') {
          const chapter = engine.content().campaign.chapters.find((entry) => entry.id === data.pendingChapterId);
          if (chapter) {
            const regionName = engine.content().campaign.regions.find((entry) => entry.id === chapter.region)?.name ?? chapter.region;
            interactionPanel.append(node('strong', '', `Campaign briefing: ${chapter.title}`), node('p', '', `Travel to ${regionName} and enter its marked site.`));
            const yes = button('Yes · begin chapter'), no = button('No · later'); yes.type = no.type = 'button'; yes.dataset.campaignResponse = 'yes'; no.dataset.campaignResponse = 'no'; interactionPanel.append(yes, no); interactionPanel.hidden = false;
          }
        } else if (panelMode === 'quest' && session.location === 'town') {
          const close = button('Close'); close.type = 'button'; close.dataset.closeInteraction = 'true';
          interactionPanel.append(close, node('strong', '', engine.content().quest.name), node('p', '', `Accepted · defeat the Hollow King on floor three to earn ${engine.content().items.find((item) => item.id === engine.content().quest.rewardItem)?.name}.`));
          interactionPanel.append(node('p', '', `${engine.content().sideQuest.name} · find the missing merchant in the northern woods.`));
          interactionPanel.append(node('p', '', `${engine.content().weaponQuest.name} · defeat ${engine.content().weaponQuest.required} archers or mages for ${engine.content().items.find((item) => item.id === engine.content().weaponQuest.rewardItem)?.name}.`));
          const chapter = engine.content().campaign.chapters.find((entry) => entry.id === session.campaign.chapterId);
          if (session.quest.completed) interactionPanel.append(node('p', '', chapter ? `${engine.content().campaign.title} · ${chapter.title}. ${chapter.premise}` : `${session.campaign.completed.length}/${engine.content().campaign.chapters.length} campaign chapters complete. The next chapter is ready at this board.`));
          interactionPanel.hidden = false;
        } else if (feedbackText) {
          interactionPanel.append(node('strong', '', feedbackText)); interactionPanel.hidden = false;
        }
        const nearbyEnemy = (floor.enemies ?? []).filter((enemy) => Math.abs(enemy.x - p.x) + Math.abs(enemy.y - p.y) <= 1)
          .sort((a, b) => Math.abs(a.x - p.x) + Math.abs(a.y - p.y) - Math.abs(b.x - p.x) - Math.abs(b.y - p.y))[0];
        if (nearbyEnemy) {
          const attack = button(`⚔ Attack ${engine.content().enemies[nearbyEnemy.type].name} · F`);
          attack.type = 'button'; attack.dataset.attackTarget = nearbyEnemy.id; attack.disabled = busy;
          interactionPanel.append(attack); interactionPanel.hidden = false;
        }
        return;
      }
      if (widget.type === 'descend-character') {
        const portrait = projected ? node('canvas', 'descend-mini-portrait') : node('div', 'descend-portrait', '🧙‍♂️');
        if (projected) { portrait.width = 120; portrait.height = 90; window.AfterglowDescend3D.paintPortrait(portrait, p.character, p.equipment); }
        const name = p.character?.name ?? 'Wayfarer';
        const job = engine.content().characterClasses[p.character?.classId]?.name;
        const heading = node('h3', '', projected ? `${name}${job ? ` · ${job}` : ''} · Lv ${p.level}` :
          `Level ${p.level}/${engine.maxPlayerLevel} · Wayfarer`);
        const tabHead = node('div', 'descend-character-tabhead'), tabs = node('div', 'descend-character-tabs');
        for (const [id, label] of [['character', 'Character'], ['talents', 'Talent paths']]) {
          const tab = button(label); tab.type = 'button'; tab.dataset.characterTab = id; tab.setAttribute('role', 'tab');
          tab.setAttribute('aria-selected', String(characterTab === id)); if (characterTab === id) tab.classList.add('active'); tabs.append(tab);
        }
        tabHead.append(heading, tabs); body.append(tabHead);
        if (characterTab === 'character') {
          const meters = node('div', 'descend-meters');
          meters.append(node('div', 'descend-meter-label', `❤️ ${p.hp}/${p.maxHp}`), node('progress', 'descend-health', ''), node('div', 'descend-meter-label', `💧 ${p.mana}/${p.maxMana}`), node('progress', 'descend-mana', ''));
          meters.querySelector('.descend-health').max = p.maxHp; meters.querySelector('.descend-health').value = p.hp;
          meters.querySelector('.descend-mana').max = p.maxMana; meters.querySelector('.descend-mana').value = p.mana;
          const nextLevelXp = engine.xpToNextLevel(p.level);
          const xp = node('div', 'descend-xp', `${p.level >= engine.maxPlayerLevel ? '✦ MAX LEVEL' : `✦ ${p.xp} / ${nextLevelXp} XP`} · ${p.attributePoints} attribute · ${p.perkPoints} talent · ${p.masteryPoints ?? 0} mastery · Speed ${engine.movementSpeed(session)} tiles · Ctrl = 1 · Shift +1`);
          const attributes = node('div', 'descend-attribute-grid');
          for (const [key, label] of [['str', 'Strength'], ['dex', 'Dexterity'], ['int', 'Intelligence'], ['vit', 'Vitality']]) {
            const cell = node('div', 'descend-attribute'); cell.append(node('span', '', label), node('strong', '', String(engine.attribute(session, key))));
            const add = button('+'); add.type = 'button'; add.dataset.attribute = key; add.disabled = busy || p.attributePoints < 1; cell.append(add); attributes.append(cell);
          }
          const party = node('section', 'descend-party-roster');
          party.append(node('strong', '', `Company · ${session.campaign.party.length}/${engine.content().campaign.partyLimit} active`));
          if (!session.campaign.recruited.length) party.append(node('small', '', 'Meet travelers in the regions and invite them to join.'));
          for (const id of session.campaign.recruited) {
            const companion = engine.content().campaign.companions.find((entry) => entry.id === id); if (!companion) continue;
            const row = node('div', 'descend-party-member');
            const bonds = session.campaign.bondCompleted.includes(id) ? `${companion.personalQuest} · complete` : `${companion.personalQuest} · ${session.campaign.bonds[id] ?? 0}/${engine.content().campaign.bondGoal}`;
            row.append(node('span', 'descend-party-icon', companion.glyph), node('span', '', `${companion.name} · ${companion.role} · ${bonds}`));
            const active = session.campaign.party.includes(id), action = button(active ? 'At camp' : 'Add to party');
            action.type = 'button'; action.dataset.partyId = id; action.disabled = busy || active || session.campaign.party.length >= engine.content().campaign.partyLimit;
            if (active) { action.textContent = 'Remove'; action.disabled = busy; }
            row.append(action); party.append(row);
          }
          body.append(portrait, meters, xp, attributes, party);
        } else {
          const talents = node('div', 'descend-linked-talent-list');
          if (p.level >= 10 && !p.specialization) {
            talents.append(node('strong', '', 'Choose a specialization · permanent path'));
            for (const [id, spec] of Object.entries(engine.specializations)) {
              const row = node('div', 'descend-linked-talent'), choose = button(`Choose ${spec.name}`);
              choose.type = 'button'; choose.dataset.specialization = id; choose.disabled = busy;
              row.append(choose, node('small', '', spec.description)); talents.append(row);
            }
          } else if (p.specialization) {
            talents.append(node('strong', '', `${engine.specializations[p.specialization]?.name} · ${p.masteryPoints ?? 0} mastery point(s)`));
            for (const mastery of engine.masteryPaths[p.specialization] ?? []) {
              const rank = engine.masteryRank(session, mastery.id), row = node('div', 'descend-linked-talent'), upgrade = button(`${mastery.name} ${rank}/3 · ${engine.masteryAvailable(session, mastery.id) ? 'Upgrade' : 'Mastery'}`);
              upgrade.type = 'button'; upgrade.dataset.mastery = mastery.id; upgrade.disabled = busy || !engine.masteryAvailable(session, mastery.id);
              row.append(upgrade, node('small', '', mastery.description)); talents.append(row);
            }
          }
          for (const skill of engine.content().talentTree) {
            const state = engine.skillStatus(session, skill), row = node('div', 'descend-linked-talent');
            const learn = button(`${state === 'learned' ? '✓' : state === 'available' ? 'Learn' : '·'} ${skill.name}`);
            learn.type = 'button'; learn.dataset.skill = skill.id; learn.disabled = busy || state !== 'available';
            row.append(learn, node('small', '', `${skill.branch} · ${skill.description}`)); talents.append(row);
          }
          body.append(talents);
        }
        return;
      }
      if (widget.type === 'descend-inventory') {
        const packHeading = node('div', 'descend-pack-heading');
        packHeading.append(node('span', '', `Pack ${p.inventory.length}/24`), node('strong', 'descend-gold-display', `🪙 ${p.gold} gold`));
        body.append(packHeading);
        const equipment = node('div', 'descend-equipment-grid');
        for (const slot of ['weapon', 'offhand', 'head', 'body', 'legs', 'boots', 'ring1', 'ring2', 'amulet']) {
          const item = engine.content().items.find((entry) => entry.id === p.equipment[slot]);
          const cell = node('div', 'descend-equipment-slot'); cell.append(node('small', '', slot.replace(/[0-9]/g, '')));
          if (item) {
            const icon = node('span', 'descend-equipped-icon', itemIcons[item.id] ?? '✨'); icon.setAttribute('aria-hidden', 'true');
            const name = node('strong', '', item.name), stats = Object.entries(item).filter(([key, value]) => ['attack', 'defense', 'str', 'dex', 'int', 'vit', 'speed', 'fire', 'ice', 'hp', 'manaMax'].includes(key) && value)
              .map(([key, value]) => `${key === 'speed' ? 'movement speed' : key} +${value}`).join(' · ');
            cell.append(icon, name); cell.title = `${item.name}${stats ? ` · ${stats}` : ''}`;
          } else cell.append(node('strong', '', 'Empty'));
          equipment.append(cell);
        }
        const bag = node('div', 'descend-linked-bag');
        for (const item of p.inventory) {
          const definition = engine.content().items.find((entry) => entry.id === item.definitionId); if (!definition) continue;
          const card = node('div', 'descend-item-card');
          const name = node('strong', '', `${definition.name}${item.quantity > 1 ? ` ×${item.quantity}` : ''}`);
          const statText = Object.entries(definition).filter(([key, value]) => ['attack', 'defense', 'str', 'dex', 'int', 'vit', 'speed', 'heal', 'mana', 'fire', 'ice'].includes(key) && value)
            .map(([key, value]) => `${key} +${value}`).join(' · ') || definition.rarity || definition.slot;
          const action = button(definition.slot === 'consumable' ? 'Use' : 'Equip'); action.type = 'button'; action.dataset.item = item.id;
          action.dataset.command = definition.slot === 'consumable' ? 'use' : 'equip'; action.disabled = busy;
          card.append(node('span', 'descend-item-icon', itemIcons[definition.id] ?? '✨'), name, node('small', '', `${definition.rarity ?? 'common'} · ${statText}`), action); bag.append(card);
        }
        body.append(equipment, bag); return;
      }
      if (widget.type === 'descend-quests') {
        renderQuestJournal(body, session, engine, node, button);
        return;
      }
      if (widget.type === 'descend-log') {
        const list = node('ol', 'descend-chronicle');
        for (const line of session.log.slice(0, 24)) list.append(node('li', '', line));
        body.append(node('div', 'descend-chronicle-heading', `Turn ${session.turn} · Seed ${session.seed}`), list); return;
      }
    }

    async function load(id) {
      if (disposed || !id) return;
      if (!api?.getRpgSave && !projected) { message.textContent = 'Add Afterglow: Descend to create a shared save first.'; return; }
      try {
        const result = api?.getRpgSave ? await api.getRpgSave(id) : readProjectedSave(id);
        if (disposed || projected && (id !== data.saveId || session && result.revision < revision)) return;
        if (!result?.save) { message.textContent = 'That saved run is no longer available.'; session = null; draw(); return; }
        saveId = id; data.saveId = id; revision = result.revision; session = result.save.session; session.campaign ??= { chapterId: null, stage: 0, completed: [], regionId: 'whispering-wilds', recruited: [], party: [], bonds: {}, bondCompleted: [], ending: null }; session.campaign.stage ??= 0; session.campaign.bonds ??= {}; session.campaign.bondCompleted ??= []; session.campaign.ending ??= null;
        if (!projected) announceSave(id);
        draw();
      } catch (error) { message.textContent = `Could not load shared run · ${error.message}`; }
    }
    async function storeLinked() {
      const entry = { id: saveId, label: `${projected ? 'Descend 3D' : 'Descent'} · ${session.seed}`, session: structuredClone(session) };
      const stored = api?.putRpgSave ? await api.putRpgSave(entry, revision) : writeProjectedSave(entry, revision);
      if (!stored?.ok) throw new Error('This run changed elsewhere. Reload its view and try again.');
      revision = stored.revision;
      if (!projected) save();
      publishSession(saveId, revision, entry.session);
    }
    async function commit(command, continuous = false) {
      if (busy || motion.reveal || !session || !saveId || !api?.putRpgSave && !projected) return false;
      const before = structuredClone(session), beforePanel = panelMode, beforeDialog = data.companionDialogId, result = engine.act(session, command);
      if (projectedMap) {
        window.AfterglowDescend3D.cueCampaign(motion, command, result, before, engine, reducedMotion());
        if (motion.reveal) { held.clear(); mapCanvas.focus({ preventScroll: true }); }
      }
      if (continuous && result.valid && !result.events.some(event => ['transition', 'death', 'victory', 'panel'].includes(event.type))) {
        if (result.events.some(event => event.type !== 'move')) showVisual(withAnimationEvents(before, session, result, interactionVisual(before, command, result, engine), engine));
        checkpoint.schedule();
        return result;
      }
      showVisual(withAnimationEvents(before, session, result, interactionVisual(before, command, result, engine), engine));
      const panelEvent = result.events.find((event) => event.type === 'panel');
      if (panelEvent) { panelMode = panelEvent.panel; data.companionDialogId = panelEvent.companionId ?? null; data.pendingChapterId = panelEvent.chapterId ?? data.pendingChapterId; }
      if (!result.valid) { session = before; draw(); return false; }
      busy = true; draw();
      try {
        if (projectedMap) await checkpoint.merge();
        await storeLinked(); draw(); return result;
      } catch (error) { session = before; panelMode = beforePanel; data.companionDialogId = beforeDialog; message.textContent = error.message; draw(); return false; }
      finally { busy = false; draw(); }
    }
    function useAbility(abilityId) {
      const ability = engine.content().abilities.find((entry) => entry.id === abilityId);
      if (!ability || !engine.unlockedAbilities(session).some((entry) => entry.id === abilityId)) return;
      if (ability.move) {
        const exit = engine.activeFloor(session).map.exit, dx = Math.sign(exit.x - session.player.x), dy = dx ? 0 : Math.sign(exit.y - session.player.y);
        void commit({ type: 'cast', abilityId, dx, dy }); return;
      }
      const targets = engine.activeFloor(session).enemies.filter((enemy) => Math.abs(enemy.x - session.player.x) + Math.abs(enemy.y - session.player.y) <= ability.range)
        .sort((a, b) => Math.abs(a.x - session.player.x) + Math.abs(a.y - session.player.y) - Math.abs(b.x - session.player.x) - Math.abs(b.y - session.player.y));
      if (ability.damage && !targets.length) { showVisual({ x: session.player.x, y: session.player.y, kind: 'attack', message: `No enemy in range for ${ability.name}.` }); return; }
      void commit({ type: 'cast', abilityId, targetId: targets[0]?.id });
    }
    function onSession(event) {
      if (projected && session && event.detail?.revision <= revision) return;
      if (!disposed && event.detail?.id === saveId) { session = structuredClone(event.detail.session); session.campaign ??= { chapterId: null, stage: 0, completed: [], regionId: 'whispering-wilds', recruited: [], party: [], bonds: {}, bondCompleted: [], ending: null }; session.campaign.stage ??= 0; session.campaign.bonds ??= {}; session.campaign.bondCompleted ??= []; session.campaign.ending ??= null; revision = event.detail.revision; draw(); }
    }
    function onActiveSave(event) {
      const id = event.detail;
      if (!id || id === saveId) return;
      walkToken += 1;
      if (!projected) { void load(id); return; }
      held.clear();
      void checkpoint.flush().then(async () => {
        if (disposed || activeSave(true) && activeSave(true) !== id) return;
        await checkpoint.merge();
        saveId = data.saveId = id;
        session = null; revision = 0; panelMode = null; freePosition = null;
        draw();
        await load(id);
      });
    }
    function onWidgetZoom(event) { if (event.detail?.widgetId === widget.id) requestAnimationFrame(draw); }
    window.addEventListener('afterglow-rpg-session', onSession);
    window.addEventListener(activeSaveEvent, onActiveSave);
    window.addEventListener('afterglow-widget-zoom', onWidgetZoom);
    root.addEventListener('click', (event) => {
      if (event.target.closest('[data-close-interaction]')) { panelMode = null; feedbackText = ''; draw(); mapCanvas?.focus({ preventScroll: true }); return; }
      const campaignResponse = event.target.closest('[data-campaign-response]')?.dataset.campaignResponse;
      if (campaignResponse === 'no') { panelMode = 'quest'; data.pendingChapterId = null; draw(); return; }
      if (campaignResponse === 'yes' && data.pendingChapterId) { const chapterId = data.pendingChapterId; panelMode = null; data.pendingChapterId = null; void commit({ type: 'campaign-start', chapterId }); return; }
      if (event.target.closest('[data-recruit]')) { const companionId = data.companionDialogId; panelMode = null; data.companionDialogId = null; if (companionId) void commit({ type: 'recruit', companionId }); return; }
      if (event.target.closest('[data-companion-talk]')) { const companionId = data.companionDialogId; if (companionId) void commit({ type: 'companion-talk', companionId }); return; }
      const targetId = event.target.closest('[data-attack-target]')?.dataset.attackTarget;
      if (targetId) { attackNearby(targetId); mapCanvas.focus(); }
      const abilityId = event.target.closest('[data-linked-ability]')?.dataset.linkedAbility;
      if (abilityId) {
        mapCanvas.focus({ preventScroll: true });
        if (projectedMap && abilityId === 'strike') beginLinkedStrike();
        else useAbility(abilityId);
      }
    });
    root.addEventListener('click', (event) => {
      const attribute = event.target.closest('[data-attribute]')?.dataset.attribute;
      if (attribute) { void commit({ type: 'allocate', attribute }); return; }
      const characterView = event.target.closest('[data-character-tab]')?.dataset.characterTab;
      if (characterView) { characterTab = characterView; draw(); return; }
      const skill = event.target.closest('[data-skill]')?.dataset.skill;
      if (skill) { void commit({ type: 'learn', skillId: skill }); return; }
      const specialization = event.target.closest('[data-specialization]')?.dataset.specialization;
      if (specialization) { void commit({ type: 'specialize', specialization }); return; }
      const mastery = event.target.closest('[data-mastery]')?.dataset.mastery;
      if (mastery) { void commit({ type: 'mastery', masteryId: mastery }); return; }
      const partyId = event.target.closest('[data-party-id]')?.dataset.partyId;
      if (partyId) { void commit({ type: 'party', companionId: partyId, join: !session.campaign.party.includes(partyId) }); return; }
      const regionId = event.target.closest('[data-region-id]')?.dataset.regionId;
      if (regionId) { void commit({ type: 'interact', target: `region:${regionId}` }); return; }
      const endingId = event.target.closest('[data-ending]')?.dataset.ending;
      if (endingId) { void commit({ type: 'interact', target: `ending:${endingId}` }); return; }
      if (event.target.closest('[data-close-interaction]')) { panelMode = null; draw(); mapCanvas?.focus({ preventScroll: true }); return; }
      const action = event.target.closest('[data-command]');
      if (action) void commit({ type: action.dataset.command, itemId: action.dataset.item ?? action.dataset.itemId });
    });
    if (widget.type === 'descend-world') {
      root.addEventListener('click', (event) => {
        if (event.target !== mapCanvas || !session || busy) return;
        const rect = mapCanvas.getBoundingClientRect(), active = engine.activeFloor(session), logical = logicalCanvasSize(mapCanvas, rect);
        const pointX = (event.clientX - rect.left) * logical.width / rect.width, pointY = (event.clientY - rect.top) * logical.height / rect.height;
        if (projectedMap) {
          mapCanvas.focus({ preventScroll: true });
          beginLinkedStrike(aimProjected?.(pointX, pointY));
          return;
        }
        const { cell, ox, oy } = mapViewTransform(active.map, logical.width, logical.height, mapZoom, session.player.x, session.player.y);
        const x = Math.floor((pointX - ox) / cell), y = Math.floor((pointY - oy) / cell);
        const partyMember = nearbyPartyCompanion(session, active, x, y, true);
        if (partyMember) { mapCanvas.focus(); void commit({ type: 'companion-talk', companionId: partyMember.member.id }); return; }
        const actor = active.actors?.find((entry) => entry.x === x && entry.y === y);
        if (actor) {
          mapCanvas.focus(); const distance = Math.abs(actor.x - session.player.x) + Math.abs(actor.y - session.player.y);
          if (distance <= 1) void commit({ type: 'interact', target: actor.id });
          else {
            const options = [[actor.x - 1, actor.y], [actor.x + 1, actor.y], [actor.x, actor.y - 1], [actor.x, actor.y + 1]]
              .map(([tx, ty]) => engine.pathTo(session, tx, ty)).filter((path) => path.length).sort((a, b) => a.length - b.length);
            if (options.length) { const [next] = options[0]; void commit({ type: 'move', dx: next[0] - session.player.x, dy: next[1] - session.player.y, pathStep: true }); }
          }
          return;
        }
        const featureIndex = (active.features ?? []).findIndex((feature) => feature.x === x && feature.y === y);
        if (featureIndex >= 0) {
          const feature = active.features[featureIndex]; mapCanvas.focus();
          if (Math.abs(feature.x - session.player.x) + Math.abs(feature.y - session.player.y) <= 1) void commit({ type: 'interact', target: `feature:${featureIndex}` });
          else if (['🚪', '🏠', '🏘️'].includes(feature.glyph)) showVisual({ x, y, kind: 'locked', message: 'Locked. The door will not open.' });
          return;
        }
        const enemy = active.enemies?.find((entry) => entry.x === x && entry.y === y);
        if (enemy) {
          mapCanvas.focus();
          if (Math.abs(enemy.x - session.player.x) + Math.abs(enemy.y - session.player.y) <= 1) { attackNearby(enemy.id); return; }
          const options = [[enemy.x - 1, enemy.y], [enemy.x + 1, enemy.y], [enemy.x, enemy.y - 1], [enemy.x, enemy.y + 1]]
            .map(([tx, ty]) => engine.pathTo(session, tx, ty)).filter((path) => path.length).sort((a, b) => a.length - b.length);
          if (options.length) { const [next] = options[0]; void commit({ type: 'move', dx: next[0] - session.player.x, dy: next[1] - session.player.y, pathStep: true }); }
          else showVisual({ x: enemy.x, y: enemy.y, kind: 'attack', message: 'No clear approach to that enemy.' });
          return;
        }
        const path = engine.pathTo(session, x, y, active.map.width * active.map.height);
        if (path.length === 1) void commit({ type: 'move', dx: x - session.player.x, dy: y - session.player.y, pathStep: true });
        else if (path.length) { const [next] = path; void commit({ type: 'move', dx: next[0] - session.player.x, dy: next[1] - session.player.y, pathStep: true }); }
      });
    }
    void (async () => {
      try {
        if (saveId) await load(saveId);
        else message.textContent = 'Add Afterglow: Descend to create a shared save first.';
      } catch (error) { message.textContent = `Could not list saved runs · ${error.message}`; }
    })();
  }

  const openProjectedCampaigns = new WeakSet();
  function render(content, widget, context) {
    if (widget.type !== 'descend-3d') return renderAdventure(content, widget, context);
    function showArena() {
      openProjectedCampaigns.delete(widget);
      content.replaceChildren();
      window.AfterglowDescend3D.render(content, widget, context, showCampaign);
    }
    function showCampaign() {
      openProjectedCampaigns.add(widget);
      content.replaceChildren();
      renderAdventure(content, widget, context, showArena);
    }
    if (openProjectedCampaigns.has(widget)) showCampaign();
    else showArena();
  }

  function renderAdventure(content, widget, context, openArena) {
    const projected = Boolean(openArena);
    const { node, button, save } = context;
    if (widget.type !== 'descend' && !projected) { renderLinkedView(content, widget, context); return; }
    const root = node('section', 'descend');
    if (projected) root.classList.add('descend-projected', 'descend-compact-rpg');
    const title = node('div', 'descend-title', projected ? '⚔️ AFTERGLOW — DESCEND 3D' : '⚔️ AFTERGLOW — DESCEND');
    const toolbar = node('div', 'descend-toolbar');
    const status = node('div', 'descend-status');
    const reloadRun = button('Reload'); reloadRun.type = 'button'; reloadRun.hidden = true; reloadRun.title = 'Load the latest saved turn for this run.';
    const restart = button('Restart seed'); restart.type = 'button'; restart.dataset.restartRun = 'true';
    const newRun = button('New run'); newRun.type = 'button'; newRun.dataset.newRun = 'true';
    const adventure = button('Adventure layout'); adventure.type = 'button'; adventure.dataset.adventureLayout = 'true';
    adventure.title = 'Create a synchronized map, character, inventory, quest, and log layout for this save.';
    adventure.hidden = !projected && typeof context.createAdventureLayout !== 'function';
    if (projected) {
      adventure.textContent = 'Action arena';
      adventure.title = 'Play the real-time Warden encounter';
      delete adventure.dataset.adventureLayout;
    }
    const townActions = node('div', 'descend-town-actions');
    toolbar.append(status, townActions, reloadRun, restart, newRun, adventure);
    if (projected && context.createAdventureLayout) {
      const linkedLayout = button('Adventure layout');
      linkedLayout.type = 'button';
      linkedLayout.dataset.adventureLayout = 'true';
      linkedLayout.addEventListener('click', () => void runToolbarTask(linkedLayout, async () => {
        if (data.campaign3dSaveId !== saveId) await persist();
        await checkpoint.flush();
        if (!disposed) context.createAdventureLayout(saveId, { projected: true });
      }, 'Could not open Adventure 3D'));
      toolbar.append(linkedLayout);
    }
    const mapWrap = node('div', 'descend-map-wrap');
    const canvas = node('canvas', 'descend-map'); canvas.tabIndex = 0;
    if (projected) canvas.addEventListener('pointerdown', () => canvas.focus({ preventScroll: true }));
    canvas.setAttribute('aria-label', projected ? '3D adventure map. WASD or arrows move, Shift sprints, left click or J uses Strike (skill 1), Q uses skill 2, E uses skill 3, and F interacts.' : 'Adventure map. Scroll to zoom the map; Ctrl+scroll to zoom the widget. Click tiles to walk; click a character to approach and interact. Focus the map or game widget and use WASD or arrow keys to move; tap Control to toggle one-tile mode or hold it for one slow move, Shift to sprint. Press F beside a character to talk.');
    canvas.addEventListener('wheel', (event) => {
      if (event.ctrlKey) { controlUsed = true; return; }
      if (event.deltaY === 0) return;
      event.preventDefault();
      mapZoom = Math.max(.6, Math.min(3, mapZoom * Math.exp(-event.deltaY * .001)));
      if (projected) animationFrame ??= requestAnimationFrame((time) => { animationFrame = undefined; animateCanvas(time); });
      else { mapZoom = Math.round(mapZoom * 100) / 100; draw(); }
    }, { passive: false });
    const interactionFeedback = node('div', 'descend-interaction-feedback'); interactionFeedback.hidden = true; interactionFeedback.setAttribute('role', 'status');
    mapWrap.append(canvas, interactionFeedback);
    const vitals = node('div', 'descend-vitals');
    const meter = (name, icon, className) => {
      const box = node('div', `descend-vital ${className}`), label = node('div', 'descend-vital-label');
      label.append(node('span', '', icon), node('strong', '', name), node('span', 'descend-vital-value'));
      const progress = node('progress', '', ''); progress.max = 100; box.append(label, progress); vitals.append(box); return { box, progress, value: label.querySelector('.descend-vital-value') };
    };
    const hpMeter = meter('Health', '❤️', 'descend-health-meter'), manaMeter = meter('Mana', '💧', 'descend-mana-meter'), xpMeter = meter('Level', '✨', 'descend-level-meter');
    const pageTabs = node('nav', 'descend-page-tabs'); pageTabs.setAttribute('aria-label', 'Game screens');
    for (const [id, label] of [['map', 'Map'], ['character', 'Character'], ['inventory', 'Inventory'], ['quests', 'Quests'], ['journal', 'Journal']]) {
      const tab = button(label); tab.type = 'button'; tab.dataset.descendTab = id; tab.setAttribute('role', 'tab'); pageTabs.append(tab);
    }
    pageTabs.addEventListener('click', (event) => {
      const tab = event.target.closest('[data-descend-tab]');
      if (!tab) return;
      event.preventDefault(); event.stopPropagation();
      activeDescendTab = tab.dataset.descendTab; widget.extra.activeDescendTab = activeDescendTab; draw();
    });
    const details = node('div', 'descend-details');
    const controlHint = node('div', 'descend-control-hint', projected ?
      'WASD / arrows move · Shift sprints · Click or J strikes (skill 1) · Q skill 2 · E skill 3 · F interacts · V changes camera · Right-drag to orbit · Scroll to zoom' :
      '🖱️ Scroll over the map to zoom · Click tiles to walk · ⌨️ WASD / arrows move · Tap Ctrl to toggle one-tile mode · Shift + move to sprint · Q skill 1 · E skill 2 · F interact · 1–9 select abilities · Search dungeon walls for hairline cracks and side routes');
    const playerReadout = node('div', 'descend-player');
    const build = node('div', 'descend-build');
    const hotbar = node('div', 'descend-hotbar');
    hotbar.addEventListener('pointerdown', event => {
      if (event.button === 0 && event.target.closest('[data-ability]')) event.preventDefault();
    });
    const inventory = node('div', 'descend-inventory');
    const questView = node('div', 'descend-quest-view');
    const townPanel = node('section', 'descend-town-panel');
    const log = node('ol', 'descend-log');
    details.append(controlHint, build, inventory, questView, log, townPanel);
    const gameStage = node('div', 'descend-game-stage');
    const touch = window.AfterglowTouch;
    const actions = projected ? [...touch.movement, ['Strike', 'j', 'KeyJ'],
      ['Skill 2', 'q', 'KeyQ'], ['Skill 3', 'e', 'KeyE'], ['Sprint', 'Shift', 'ShiftLeft'], ['Camera', 'v', 'KeyV']] : [];
    const touchPanel = touch.controls(canvas, node, button, [...actions, ['Interact', 'f', 'KeyF']]);
    for (const [label, delta] of [['Zoom −', 180], ['Zoom +', -180]]) {
      const zoom = button(label);
      zoom.type = 'button';
      zoom.addEventListener('click', () => canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: delta, cancelable: true })));
      touchPanel.append(zoom);
    }
    gameStage.append(mapWrap, touchPanel, hotbar, playerReadout);
    const sidePanel = node('aside', 'descend-side-panel');
    sidePanel.append(pageTabs, details);
    root.append(title, toolbar, vitals, gameStage, sidePanel); content.append(root);

    const data = widget.extra ??= {};
    let creator;
    const engine = window.AfterglowRpgEngine;
    const activeSaveEvent = projected ? ACTIVE_3D_SAVE_KEY : ACTIVE_SAVE_KEY;
    let saveId = activeSave(projected) || (projected ? data.campaign3dSaveId || context.getProjectedSaveId?.() : data.saveId) || crypto.randomUUID();
    let revision = 0;
    let townPanelMode = null;
    let activeDescendTab = widget.extra?.activeDescendTab ?? 'map';
    const storedSession = projected ? data.campaign3dSession : data.session;
    let session = storedSession?.schemaVersion === 1 && Array.isArray(storedSession.floors) ? storedSession :
      engine.createSession((projected ? data.campaign3dSeed : data.seed) ?? crypto.getRandomValues(new Uint32Array(1))[0]);
    session.campaign ??= { chapterId: null, stage: 0, completed: [], regionId: 'whispering-wilds', recruited: [], party: [], bonds: {}, bondCompleted: [], ending: null };
    session.campaign.stage ??= 0; session.campaign.completed ??= []; session.campaign.regionId ??= 'whispering-wilds'; session.campaign.recruited ??= []; session.campaign.party ??= [];
    session.campaign.bonds ??= {}; session.campaign.bondCompleted ??= []; session.campaign.ending ??= null;
    let visible = engine.visibleCells(session);
    let busy = true, disposed = false, pathToken = 0, animationFrame, gamepadFrame, lastGamepadAction = 0, lastMoveStep = 0, sprintHeld = false, slowMode = false, controlUsed = false, mapZoom = 1;
    let visualEffect = null, feedbackTimer, aimProjected;
    const heldMovement = new Map();
    let freePosition, lastWalkFrame;
    const motion = { fx: 0, fz: -1, stride: 0 };
    if (projected) toolbar.append(bindCampaignCamera(canvas, motion, requestCampaignFrame));
    const checkpoint = movementCheckpoint(persist, () => busy, draw, error => { status.textContent = `Save failed · ${error.message}`; });
    function showVisual(details, broadcast = true) {
      if (!details) return;
      visualEffect = { ...details, started: performance.now(), duration: details.duration ?? 900 };
      interactionFeedback.textContent = details.message ?? ''; interactionFeedback.hidden = !details.message;
      clearTimeout(feedbackTimer);
      feedbackTimer = setTimeout(() => { interactionFeedback.hidden = true; visualEffect = null; draw(); }, 4200);
      if (broadcast && !projected) window.dispatchEvent(new CustomEvent('afterglow-rpg-visual', { detail: { id: saveId, origin: widget.id, effect: visualEffect } }));
      draw();
    }
    const onVisual = (event) => { if (event.detail?.id === saveId && event.detail.origin !== widget.id) showVisual(event.detail.effect, false); };
    window.addEventListener('afterglow-rpg-visual', onVisual);
    const onSprintKeyup = (event) => {
      if (projected) {
        heldMovement.delete(event.code || event.key);
        if (!heldMovement.size) motion.vx = motion.vz = 0;
      }
      if (event.key === 'Shift') sprintHeld = false;
      if (event.key === 'Control') {
        if (projected || document.activeElement?.closest?.('.descend-3d-map, .descend-projected')) return;
        const focusedRpg = document.activeElement?.closest?.('.descend, .descend-linked');
        const visibleGame = [...document.querySelectorAll('.descend')].find((game) => game.getClientRects().length);
        const ownsRpgKeys = !focusedRpg || root.contains(document.activeElement) || root === visibleGame;
        if (!controlUsed && ownsRpgKeys && (root.contains(document.activeElement) || root.matches(':hover') || focusedRpg && root === visibleGame)) { slowMode = !slowMode; draw(); }
        controlUsed = false;
      }
    };
    window.addEventListener('keyup', onSprintKeyup);
    let pathTimer, resolvePathDelay, animation;
    const observer = new ResizeObserver(() => draw());

    function floor() { return engine.activeFloor(session); }
    function projectedPosition() {
      const { x, y } = session.player;
      const active = floor();
      if (!freePosition || freePosition.floor !== active || Math.round(freePosition.x) !== x || Math.round(freePosition.z) !== y) {
        if (freePosition?.floor !== active) motion.camera = { x: x + .5, z: y + .5 };
        freePosition = { x, z: y, floor: active };
      }
      return freePosition;
    }
    function walkProjected(time) {
      const dt = lastWalkFrame === undefined ? 0 : Math.min((time - lastWalkFrame) / 1000, .033);
      lastWalkFrame = time;
      if (busy || motion.action || motion.reveal || !heldMovement.size || canvas.ownerDocument.activeElement !== canvas) return;
      let x = 0, z = 0;
      for (const [dx, dz] of heldMovement.values()) { x += dx; z += dz; }
      x = Math.sign(x); z = Math.sign(z);
      const length = Math.hypot(x, z);
      if (!length) return;
      const speed = (sprintHeld ? 3.85 : 2.85) + .25 * (engine.movementSpeed(session) - 1);
      const previous = projectedPosition();
      const next = window.AfterglowDescend3D.driveCampaign(floor(), previous, motion, x, z, speed, dt);
      const dx = Math.round(next.x) - session.player.x, dz = Math.round(next.z) - session.player.y;
      if (dx && dz) next.z = session.player.y + Math.sign(dz) * .499;
      const step = Math.hypot(next.x - previous.x, next.z - previous.z);
      if (step) {
        motion.fx = (next.x - previous.x) / step;
        motion.fz = (next.z - previous.z) / step;
        motion.stride += 9 * step;
        motion.lastStride = performance.now();
      }
      freePosition = { ...next, floor: previous.floor };
      if (dx || dz) {
        const { x, y } = session.player;
        void commit({ type: 'move', dx, dy: dx ? 0 : dz, pathStep: true }, true);
        const active = floor();
        if (session.player.x === x && session.player.y === y && active.id === previous.floor.id) freePosition = { ...previous, floor: active };
      }
    }
    function sizeGameStage() {
      const width = gameStage.clientWidth;
      const height = gameStage.clientHeight - hotbar.offsetHeight - playerReadout.offsetHeight - 10;
      if (width <= 0 || height <= 0) return;
      const mapHeight = Math.min(height, width * 9 / 16);
      mapWrap.style.width = `${mapHeight * 16 / 9}px`;
      mapWrap.style.height = `${mapHeight}px`;
    }
    function requestCampaignFrame() {
      animationFrame ??= requestAnimationFrame((time) => { animationFrame = undefined; animateCanvas(time); });
    }
    function animateCanvas(time = performance.now()) {
      if (disposed || document.hidden || !canvas.isConnected) return;
      let playerX = session.player.x, playerY = session.player.y;
      if (animation && animation.floorId === floor().id) {
        const amount = Math.min(1, (performance.now() - animation.started) / animation.duration);
        playerX = animation.from.x + (animation.to.x - animation.from.x) * amount;
        playerY = animation.from.y + (animation.to.y - animation.from.y) * amount;
        if (amount >= 1) animation = null;
      }
      let effectsActive = false;
      if (projected) {
        effectsActive = window.AfterglowDescend3D.animateEffects(motion, time);
        window.AfterglowDescend3D.tickStrike(motion, time, floor(), resolveProjectedStrike);
        walkProjected(time);
        if (heldMovement.size || !animation) {
          const position = projectedPosition();
          playerX = position.x; playerY = position.z;
        }
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const logical = logicalCanvasSize(canvas, rect), ratio = window.devicePixelRatio || 1;
        const ctx = canvas.getContext('2d');
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        motion.camera ??= { x: playerX + .5, z: playerY + .5 };
        followProjectedCamera(motion, playerX, playerY, time);
        if (heldMovement.size || animation || motion.action || effectsActive || motion.followersMoving || projectedAtmosphere(session, floor()) ||
          Math.hypot(motion.camera.x - playerX - .5, motion.camera.z - playerY - .5) > .02 || idleFrameDue(motion, time, mapZoom)) {
          aimProjected = paintProjectedWorld(ctx, logical.width, logical.height, session, floor(), playerX, playerY, mapZoom, motion);
        }
      } else paintAdventureCanvas(canvas, session, floor(), visible, visualEffect, mapZoom, playerX, playerY);
      const cameraMoving = projected && Math.hypot(motion.camera.x - playerX - .5, motion.camera.z - playerY - .5) > .02;
      if (root.getClientRects().length && (projected ? heldMovement.size || animation || cameraMoving || motion.action ||
        effectsActive || motion.followersMoving || !reducedMotion() : !reducedMotion())) {
        animationFrame ??= requestAnimationFrame((time) => { animationFrame = undefined; animateCanvas(time); });
      } else lastWalkFrame = undefined;
    }
    function cancelPath() { pathToken += 1; clearTimeout(pathTimer); pathTimer = undefined; resolvePathDelay?.(); resolvePathDelay = undefined; }
    function waitForPathStep() {
      return new Promise((resolve) => {
        resolvePathDelay = resolve;
        pathTimer = setTimeout(() => { pathTimer = undefined; resolvePathDelay = undefined; resolve(); }, 105);
      });
    }
    function onActiveSave(event) {
      const id = event.detail;
      if (!id || id === saveId || busy || !projected && !context.api?.getRpgSave) return;
      cancelPath(); busy = true; draw();
      const read = async () => {
        if (projected) await checkpoint.merge();
        return context.api?.getRpgSave ? context.api.getRpgSave(id) : readProjectedSave(id);
      };
      void read().then((loaded) => {
        if (!loaded?.save || disposed) return;
        saveId = loaded.save.id; revision = loaded.revision; session = loaded.save.session; session.campaign ??= { chapterId: null, stage: 0, completed: [], regionId: 'whispering-wilds', recruited: [], party: [], bonds: {}, bondCompleted: [], ending: null }; session.campaign.stage ??= 0; session.campaign.bonds ??= {}; session.campaign.bondCompleted ??= []; session.campaign.ending ??= null;
        if (projected) { data.campaign3dSaveId = saveId; freePosition = null; }
        else data.saveId = saveId;
        townPanelMode = session.lastRunResult === 'dead' && session.location === 'town' ? 'recovery' : null;
        visible = engine.visibleCells(session); publishSession(saveId, revision, session);
      }).catch((error) => { status.textContent = `Could not load shared run · ${error.message}`; })
        .finally(() => { busy = false; draw(); });
    }
    function onSharedSession(event) {
      if (busy || disposed || event.detail?.id !== saveId || (projected ? event.detail.revision <= revision : event.detail.revision < revision)) return;
      revision = event.detail.revision; session = structuredClone(event.detail.session); session.campaign ??= { chapterId: null, stage: 0, completed: [], regionId: 'whispering-wilds', recruited: [], party: [], bonds: {}, bondCompleted: [], ending: null }; session.campaign.stage ??= 0; session.campaign.bonds ??= {}; session.campaign.bondCompleted ??= []; session.campaign.ending ??= null;
      if (!projected) data.saveId = saveId;
      visible = engine.visibleCells(session); draw();
    }
    function onWidgetZoom(event) { if (event.detail?.widgetId === widget.id) requestAnimationFrame(draw); }
    function draw() {
      if (disposed || !canvas.isConnected) { observer.disconnect(); return; }
      if (document.hidden) { animation = null; return; }
      if (projected) engine.useOpenTerrain(session);
      sizeGameStage();
      const mapRect = canvas.getBoundingClientRect();
      if (!mapRect.width || !mapRect.height) return;
      const ratio = window.devicePixelRatio || 1;
      const logical = logicalCanvasSize(canvas, mapRect);
      const pixelWidth = Math.round(logical.width * ratio), pixelHeight = Math.round(logical.height * ratio);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      const ctx = canvas.getContext('2d'); ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const active = floor();
      let playerX = session.player.x, playerY = session.player.y;
      if (animation && animation.floorId === active.id && !document.hidden) {
        const amount = Math.min(1, (performance.now() - animation.started) / animation.duration);
        playerX = animation.from.x + (animation.to.x - animation.from.x) * amount;
        playerY = animation.from.y + (animation.to.y - animation.from.y) * amount;
        if (amount >= 1) animation = null;
      } else animation = null;
      if (projected) {
        if (!animation || heldMovement.size) {
          const position = projectedPosition();
          playerX = position.x; playerY = position.z;
        }
        aimProjected = paintProjectedWorld(ctx, logical.width, logical.height, session, active, playerX, playerY, mapZoom, motion);
      }
      else drawAdventureMap(ctx, logical.width, logical.height, session, active, visible, playerX, playerY, visualEffect, mapZoom);
      const p = session.player;
      hpMeter.progress.max = p.maxHp; hpMeter.progress.value = p.hp; hpMeter.value.textContent = `${p.hp}/${p.maxHp}`;
      manaMeter.progress.max = p.maxMana || 1; manaMeter.progress.value = p.mana; manaMeter.value.textContent = `${p.mana}/${p.maxMana}`;
        const nextLevelXp = engine.xpToNextLevel(p.level);
        xpMeter.progress.max = p.level >= engine.maxPlayerLevel ? 1 : nextLevelXp; xpMeter.progress.value = p.level >= engine.maxPlayerLevel ? 1 : p.xp; xpMeter.value.textContent = p.level >= engine.maxPlayerLevel ? `Level ${p.level} · MAX` : `Level ${p.level} · ${p.xp}/${nextLevelXp} XP`;
      const worldStatus = `${session.world?.regionName ?? 'Whispering Wilds'} · Day ${Math.floor(session.turn / 80) + 1} · ${worldWeather(session).label}`;
      status.textContent = `${session.location === 'town' ? `Wayfarer’s Rest${session.lastRunResult === 'won' ? ' · Quest complete' : session.lastRunResult === 'dead' ? ' · Recover your pack' : ''}` : session.location === 'world' ? worldStatus : `Floor ${session.activeFloor + 1}/${session.floors.length} · Turn ${session.turn}`} · Seed ${session.seed}`;
      playerReadout.replaceChildren(
        node('strong', 'descend-gold-display', `🪙 ${p.gold} gold`),
        node('span', 'descend-player-stats', `💪 STR ${engine.attribute(session, 'str')}   🏹 DEX ${engine.attribute(session, 'dex')}   🔮 INT ${engine.attribute(session, 'int')}   🛡️ VIT ${engine.attribute(session, 'vit')}${projected ? '' : `   ·   💨 SPD ${engine.movementSpeed(session)} tiles · One-tile ${slowMode ? 'ON' : 'OFF'} · tap Ctrl`}`),
      );
      build.replaceChildren(); questView.replaceChildren(); renderQuestJournal(questView, session, engine, node, button);
      if (projected && activeDescendTab === 'character') {
        const profile = node('div', 'descend-profile-line');
        const portrait = node('canvas', 'descend-mini-portrait'); portrait.width = 120; portrait.height = 90;
        window.AfterglowDescend3D.paintPortrait(portrait, p.character, p.equipment);
        profile.append(portrait, node('strong', '', `${p.character?.name ?? 'Wayfarer'} · ${engine.content().characterClasses[p.character?.classId]?.name ?? 'Adventurer'} · Lv ${p.level}`));
        build.append(profile);
      }
      if (p.attributePoints || p.perkPoints || p.skills?.length || p.masteryPoints || p.level >= 10 && !p.specialization) {
        if (p.attributePoints) {
          build.append(node('strong', '', `${p.attributePoints} attribute points`));
          const attributes = node('div', 'descend-bag');
          for (const key of ['str', 'dex', 'int', 'vit']) { const control = button(`+ ${key.toUpperCase()}`); control.type = 'button'; control.dataset.attribute = key; attributes.append(control); }
          build.append(attributes);
        }
        if (p.perkPoints || p.skills?.length) {
          if (p.perkPoints) build.append(node('strong', '', `${p.perkPoints} talent point(s) · choose a skill or passive`));
          const tree = node('div', 'descend-skill-tree');
          for (const skill of engine.content().talentTree) {
            const state = engine.skillStatus(session, skill), ability = engine.content().abilities.find((entry) => entry.id === skill.ability);
            const row = node('div', 'descend-skill');
            const control = button(`${state === 'learned' ? 'Learned' : state === 'available' ? 'Learn' : state} · ${skill.name}`);
            control.type = 'button'; control.dataset.skill = skill.id; control.disabled = busy || state !== 'available';
            const details = ability ? `${skill.branch} · ${skill.description} (${ability.mana} MP, ${ability.cooldown} turn cooldown)` : `${skill.branch} · Passive · ${skill.description}`;
            row.append(control, node('small', '', details)); tree.append(row);
          }
          build.append(tree);
          if (p.perkPoints) {
            build.append(node('small', 'descend-build-hint', 'Talent points are earned on level-up. Spend each on one skill or passive perk.'));
            const perks = node('div', 'descend-bag');
            for (const key of ['power', 'focus', 'bulwark', 'precision']) { const control = button(key); control.type = 'button'; control.dataset.perk = key; perks.append(control); }
            build.append(perks);
          }
        }
        if (p.level >= 10 && !p.specialization) {
          build.append(node('strong', '', 'Choose your level 10 specialization · this path is permanent'));
          const choices = node('div', 'descend-skill-tree');
          for (const [id, spec] of Object.entries(engine.specializations)) {
            const row = node('div', 'descend-skill'), control = button(`Choose ${spec.name}`);
            control.type = 'button'; control.dataset.specialization = id; control.disabled = busy;
            row.append(control, node('small', '', spec.description)); choices.append(row);
          }
          build.append(choices);
        } else if (p.specialization) {
          build.append(node('strong', '', `${engine.specializations[p.specialization]?.name} mastery · ${p.masteryPoints ?? 0} points available`));
          const masteries = node('div', 'descend-skill-tree');
          for (const mastery of engine.masteryPaths[p.specialization] ?? []) {
            const rank = engine.masteryRank(session, mastery.id), row = node('div', 'descend-skill'), control = button(`${mastery.name} · Rank ${rank}/3 · ${engine.masteryAvailable(session, mastery.id) ? 'Upgrade' : 'Mastery'}`);
            control.type = 'button'; control.dataset.mastery = mastery.id; control.disabled = busy || !engine.masteryAvailable(session, mastery.id);
            row.append(control, node('small', '', mastery.description)); masteries.append(row);
          }
          build.append(masteries);
        }
      }
      townActions.replaceChildren(); townPanel.replaceChildren();
      if (session.location === 'town') {
        for (const [target, title] of [['gate', '🚪 Enter descent'], ['merchant', '🧑‍🌾 Mara · shop'], ['healer', '✨ Shrine'], ['quest', '📜 Quest board']]) {
          const control = button(title); control.type = 'button'; control.dataset.service = target; control.disabled = busy;
          if (target === 'merchant') control.title = 'Approach Mara to speak with her, browse her stock, and trade.';
          townActions.append(control);
        }
      } else if (session.location === 'world') {
        const site = floor().actors.find((actor) => actor.id === 'forgotten-temple');
        const landmark = floor().actors.find((actor) => actor.id === 'regional-landmark');
        const locations = [['town-gate', '🏠 Wayfarer’s Rest'], ['campaign-guide', '🧭 Regional envoy'], ['forgotten-temple', `🏛️ ${site?.name ?? 'Campaign site'}`], ...(landmark ? [['regional-landmark', `✦ ${landmark.name}`]] : []), ['whispering-grove', '🌳 Whispering Grove'], ['missing-merchant', '🧑‍🌾 Missing Merchant']];
        for (const [target, title] of locations) {
          const control = button(title); control.type = 'button'; control.dataset.worldSite = target; control.disabled = busy || target === 'missing-merchant' && !session.sideQuests?.find((quest) => quest.id === target)?.active; townActions.append(control);
        }
      }
      if (projected || session.location === 'town' || session.location === 'world') {
        for (const region of engine.content().campaign.regions.filter((entry) => engine.unlockedRegions(session).includes(entry.id))) {
          const travel = button(`✦ ${region.name}`); travel.type = 'button'; travel.dataset.regionId = region.id;
          travel.disabled = busy || session.location === 'world' && session.world?.regionId === region.id; travel.title = region.subtitle; townActions.append(travel);
        }
      }
      if (townPanelMode && (session.location === 'town' || ['companion', 'companion-invite', 'companion-chat'].includes(townPanelMode))) {
        const dialogCompanion = ['companion', 'companion-invite', 'companion-chat'].includes(townPanelMode) ? engine.content().campaign.companions.find((entry) => entry.id === widget.extra?.companionDialogId) : null;
        const briefingChapter = townPanelMode === 'campaign-briefing' ? engine.content().campaign.chapters.find((entry) => entry.id === widget.extra?.pendingChapterId) : null;
        const heading = node('strong', '', dialogCompanion ? `${dialogCompanion.name} · ${dialogCompanion.role}` : briefingChapter ? `Campaign briefing: ${briefingChapter.title}` : townPanelMode === 'merchant' ? engine.content().merchant.name : townPanelMode === 'recovery' ? 'Wayfarer shrine' : engine.content().quest.name);
        const close = button('Close'); close.type = 'button'; close.dataset.closePanel = 'true';
        const panelHead = node('div', 'descend-panel-head'); panelHead.append(heading, close); townPanel.append(panelHead);
        if (dialogCompanion && townPanelMode === 'companion-chat') {
          const bond = session.campaign.bondCompleted.includes(dialogCompanion.id) ? 'Personal quest complete.' : `Personal quest · ${dialogCompanion.personalQuest} · Bond ${session.campaign.bonds[dialogCompanion.id] ?? 0}/${engine.content().campaign.bondGoal}.`;
          townPanel.append(node('p', 'descend-panel-copy', `Friendly · ${dialogCompanion.name} · ${dialogCompanion.role}.`), node('p', 'descend-panel-copy', `“${dialogCompanion.dialogue}”`), node('p', 'descend-panel-copy', bond));
        } else if (dialogCompanion && townPanelMode === 'companion') {
          townPanel.append(node('p', 'descend-panel-copy', `Friendly · ${dialogCompanion.name} · ${dialogCompanion.role}.`));
          townPanel.append(node('p', 'descend-panel-copy', `“${dialogCompanion.dialogue}”`));
          townPanel.append(node('p', 'descend-panel-copy', `${dialogCompanion.name} has a personal matter to discuss before making any promises.`));
          const talk = button(`Ask about ${dialogCompanion.personalQuest}`); talk.type = 'button'; talk.dataset.companionTalk = 'true'; talk.disabled = busy; townPanel.append(talk);
        } else if (dialogCompanion) {
          townPanel.append(node('p', 'descend-panel-copy', `Friendly · ${dialogCompanion.name} · ${dialogCompanion.role}.`));
          townPanel.append(node('p', 'descend-panel-copy', `“${dialogCompanion.dialogue}”`));
          townPanel.append(node('p', 'descend-panel-copy', `They have told you about “${dialogCompanion.personalQuest}” and are ready to discuss joining.`));
          const invite = button(session.campaign.party.length < engine.content().campaign.partyLimit ? 'Invite to party' : 'Invite to company · waits at camp');
          invite.type = 'button'; invite.dataset.recruit = 'true'; invite.disabled = busy; townPanel.append(invite);
        } else if (briefingChapter) {
          const regionName = engine.content().campaign.regions.find((entry) => entry.id === briefingChapter.region)?.name ?? briefingChapter.region;
          townPanel.append(node('p', 'descend-panel-copy', `Travel to ${regionName} and enter its marked site.`));
          const yes = button('Yes · begin chapter'), no = button('No · later'); yes.type = no.type = 'button'; yes.dataset.campaignResponse = 'yes'; no.dataset.campaignResponse = 'no'; townPanel.append(yes, no);
        } else if (townPanelMode === 'merchant') {
          const stock = node('div', 'descend-bag');
          for (const itemId of engine.content().merchant.stock) {
            const item = engine.content().items.find((entry) => entry.id === itemId), control = button(`Buy ${item.name} · ${item.value}g`);
            control.type = 'button'; control.dataset.economyAction = 'buy'; control.dataset.itemId = item.id;
            control.disabled = busy || p.gold < item.value || p.inventory.length >= 24; stock.append(control);
          }
          for (const recipeId of ['iron-sword', 'greater-potion', 'emberblade']) {
            const item = engine.content().items.find((entry) => entry.id === recipeId), cost = recipeId === 'iron-sword' ? 15 : recipeId === 'greater-potion' ? 10 : 20;
            const ingredient = recipeId === 'iron-sword' ? 'rusty-sword' : recipeId === 'greater-potion' ? 'small-potion ×2' : 'iron-sword';
            const control = button(`Craft ${item.name} · ${ingredient} + ${cost}g`); control.type = 'button'; control.dataset.economyAction = 'craft'; control.dataset.itemId = recipeId;
            control.disabled = busy || p.gold < cost; stock.append(control);
          }
          for (const item of p.inventory) {
            const definition = engine.content().items.find((entry) => entry.id === item.definitionId); if (!definition) continue;
            const control = button(`Sell ${definition.name} · ${Math.max(1, Math.floor(definition.value / 2))}g`);
            control.type = 'button'; control.dataset.economyAction = 'sell'; control.dataset.itemId = item.id; control.disabled = busy; stock.append(control);
          }
          townPanel.append(stock);
        } else if (townPanelMode === 'recovery') {
          townPanel.append(node('p', 'descend-panel-copy', `Recover ${p.recoverable.length} item(s); healing costs 10 gold.`));
          const control = button(p.hp < p.maxHp || p.mana < p.maxMana ? 'Recover pack and restore · 10g' : 'Recover pack · free');
          control.type = 'button'; control.dataset.economyAction = 'recover'; control.disabled = busy || p.gold < (p.hp < p.maxHp || p.mana < p.maxMana ? 10 : 0); townPanel.append(control);
        } else {
          const questStage = session.quest.stage ?? (session.quest.completed ? engine.content().quest.stages.length : session.quest.active ? 1 : 0);
          townPanel.append(node('p', 'descend-panel-copy', session.quest.completed ? 'Complete · 80 gold, 100 XP, and Dawnrender granted automatically.' : session.quest.active ? `Main quest · Step ${questStage}/${engine.content().quest.stages.length}: ${engine.content().quest.stages[Math.max(0, questStage - 1)]}. Reward: 80 gold, 100 XP, and Dawnrender.` : 'Begin the five step descent to the Hollow King. Reward: 80 gold, 100 XP, and Dawnrender.'));
          townPanel.append(node('p', 'descend-panel-copy', `Weapon quest · ${engine.content().weaponQuest.name}: defeat ${engine.content().weaponQuest.required} archers or mages for ${engine.content().items.find((item) => item.id === engine.content().weaponQuest.rewardItem)?.name}.`));
          const chapter = engine.content().campaign.chapters.find((entry) => entry.id === session.campaign.chapterId);
          if (session.quest.completed) {
            townPanel.append(node('p', 'descend-campaign-premise', engine.content().campaign.premise));
            townPanel.append(node('p', 'descend-panel-copy', chapter ? `Active · ${chapter.title}: ${chapter.premise} Choose ${engine.content().campaign.regions.find((region) => region.id === chapter.region)?.name} from the region buttons, then speak with its envoy and enter the marked site.` : `${session.campaign.completed.length}/${engine.content().campaign.chapters.length} campaign chapters complete. ${session.campaign.ending ? `Ending chosen: ${engine.content().campaign.endings.find((ending) => ending.id === session.campaign.ending)?.title}.` : 'Speak with the quest board to begin the next chapter.'}`));
            if (session.campaign.completed.length === engine.content().campaign.chapters.length && !session.campaign.ending) {
              townPanel.append(node('strong', '', 'Choose your ending'));
              for (const ending of engine.content().campaign.endings) {
                const choice = button(ending.title); choice.type = 'button'; choice.dataset.ending = ending.id; choice.title = ending.description; townPanel.append(choice);
              }
            }
          }
        }
      }
      hotbar.replaceChildren();
      for (const ability of engine.unlockedAbilities(session)) {
        const control = button('');
        control.append(node('span', 'descend-hotbar-icon', abilityIcons[ability.id] ?? '✨'), node('span', 'descend-hotbar-name', ability.name), node('small', 'descend-hotbar-cost', `${ability.mana} MP`));
        control.type = 'button'; control.dataset.ability = ability.id;
        control.disabled = session.location !== 'dungeon' || session.status !== 'playing' || p.mana < ability.mana || (p.cooldowns[ability.id] ?? 0) > 0;
        hotbar.append(control);
      }
      inventory.replaceChildren();
      const heading = node('strong', '', `Pack ${p.inventory.length}/24 · Equipment`); inventory.append(heading);
      const bag = node('div', 'descend-bag');
      for (const item of p.inventory) {
        const definition = engine.content().items.find((entry) => entry.id === item.definitionId);
        if (!definition) continue;
        const control = button('');
        control.append(node('span', 'descend-pack-icon', itemIcons[definition.id] ?? '✨'), node('span', 'descend-pack-name', `${definition.name}${item.quantity > 1 ? ` ×${item.quantity}` : ''}`));
        control.title = `${definition.name} · ${definition.slot === 'consumable' ? 'Use' : 'Equip'}`;
          control.type = 'button'; control.dataset.itemId = item.id; control.dataset.itemAction = definition.slot === 'consumable' ? 'use' : 'equip'; control.title = `${definition.name} · ${Object.entries(definition).filter(([key, value]) => ['attack', 'defense', 'str', 'dex', 'int', 'vit', 'speed', 'heal', 'mana'].includes(key) && value).map(([key, value]) => `${key === 'speed' ? 'movement speed' : key} +${value}`).join(' · ') || definition.rarity || definition.slot}`;
        control.disabled = busy; bag.append(control);
      }
      for (const [slot, itemId] of Object.entries(p.equipment)) {
        const item = engine.content().items.find((entry) => entry.id === itemId);
        if (item) {
          const equipped = node('span', 'descend-equipped');
          equipped.append(node('span', 'descend-equipped-icon', itemIcons[item.id] ?? '✨'), node('span', '', `${slot}: ${item.name}`));
          equipped.title = `${item.name} · ${Object.entries(item).filter(([key, value]) => ['attack', 'defense', 'str', 'dex', 'int', 'vit', 'speed', 'fire', 'ice', 'hp', 'manaMax'].includes(key) && value).map(([key, value]) => `${key === 'speed' ? 'movement speed' : key} +${value}`).join(' · ') || item.rarity || item.slot}`;
          bag.append(equipped);
        }
      }
      inventory.append(bag);
      log.replaceChildren(...session.log.slice(0, 5).map((line) => node('li', '', line)));
      const mapTab = activeDescendTab === 'map';
      pageTabs.querySelectorAll('[data-descend-tab]').forEach((tab) => {
        const selected = tab.dataset.descendTab === activeDescendTab;
        tab.classList.toggle('active', selected); tab.setAttribute('aria-selected', String(selected));
      });
      mapWrap.hidden = false; hotbar.hidden = false; controlHint.hidden = !mapTab;
      build.hidden = activeDescendTab !== 'character'; inventory.hidden = activeDescendTab !== 'inventory';
      questView.hidden = activeDescendTab !== 'quests'; log.hidden = activeDescendTab !== 'journal';
      townPanel.hidden = !townPanelMode || activeDescendTab !== 'map';
      if (!document.hidden && root.getClientRects().length && (projected ?
        animation || motion.action || motion.reveal || motion.cues?.length || motion.actorSteps?.size || motion.followersMoving || !reducedMotion() : !reducedMotion())) {
        animationFrame ??= requestAnimationFrame((time) => { animationFrame = undefined; animateCanvas(time); });
      }
    }
    async function persist(activate = false) {
      if (projected) {
        engine.useOpenTerrain(session);
        const entry = { id: saveId, label: `Descend 3D · ${session.seed}`, session: structuredClone(session) };
        const result = context.api?.putRpgSave ? await context.api.putRpgSave(entry, revision) : writeProjectedSave(entry, revision);
        if (!result?.ok) { reloadRun.hidden = false; throw new Error('This 3D run changed. Reload it before continuing.'); }
        revision = result.revision;
        reloadRun.hidden = true;
        delete data.campaign3dSession;
        data.campaign3dSaveId = saveId;
        data.campaign3dSeed = session.seed;
        save();
        if (activate || !activeSave(true)) announceSave(saveId, true);
        publishSession(saveId, revision, entry.session);
        return;
      }
      if (!context.api?.putRpgSave) { data.saveId = saveId; data.seed = session.seed; data.session = session; save(); announceSave(saveId); publishSession(saveId, revision, session); return { ok: true, revision }; }
      const result = await context.api.putRpgSave({ id: saveId, label: `Descent · ${session.seed}`, session }, revision);
      if (!result?.ok) { reloadRun.hidden = false; throw new Error('This run changed in another view. Reload it before continuing.'); }
      revision = result.revision; reloadRun.hidden = true; data.saveId = saveId; data.seed = session.seed; delete data.session; save();
      announceSave(saveId); publishSession(saveId, revision, session);
      return result;
    }
    async function commit(command, continuous = false) {
      if (busy || motion.reveal || disposed || document.hidden || !['playing', 'town'].includes(session.status)) return false;
      const before = structuredClone(session), beforePanel = townPanelMode, beforeDialog = widget.extra.companionDialogId, result = engine.act(session, command);
      if (projected) {
        window.AfterglowDescend3D.cueCampaign(motion, command, result, before, engine, reducedMotion());
        if (motion.reveal) { heldMovement.clear(); canvas.focus({ preventScroll: true }); }
      }
      if (continuous && result.valid && !result.events.some(event => ['transition', 'death', 'victory', 'panel'].includes(event.type))) {
        visible = result.visible ?? engine.visibleCells(session);
        if (result.events.some(event => event.type !== 'move')) {
          showVisual(withAnimationEvents(before, session, result, interactionVisual(before, command, result, engine), engine));
        }
        checkpoint.schedule();
        return result;
      }
      const visual = withAnimationEvents(before, session, result, interactionVisual(before, command, result, engine), engine);
      const panelEvent = result.events.find((event) => event.type === 'panel');
      if (panelEvent) { townPanelMode = panelEvent.panel; widget.extra.companionDialogId = panelEvent.companionId ?? null; widget.extra.pendingChapterId = panelEvent.chapterId ?? widget.extra.pendingChapterId; }
      if (result.events.some((event) => event.type === 'transition' || event.type === 'victory')) townPanelMode = null;
      if (result.events.some((event) => event.type === 'death')) townPanelMode = 'recovery';
      if (!result.valid) {
        showVisual(visual);
        if (result.events.some((event) => event.type === 'panel')) draw();
        if (result.message) status.textContent = result.message;
        return result.events.some((event) => event.type === 'panel') ? result : false;
      }
      if (!continuous && command.type === 'move' && (session.player.x !== before.player.x || session.player.y !== before.player.y) &&
        session.location === before.location && session.activeFloor === before.activeFloor && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        const movedTiles = Math.abs(session.player.x - before.player.x) + Math.abs(session.player.y - before.player.y);
        animation = { from: { x: before.player.x, y: before.player.y }, to: { x: session.player.x, y: session.player.y }, floorId: floor().id, started: performance.now(), duration: Math.max(90, movedTiles * 70) };
      }
      showVisual(visual);
      busy = true; visible = engine.visibleCells(session); draw();
      try { if (projected) await checkpoint.merge(); await persist(); }
      catch (error) { session = before; townPanelMode = beforePanel; widget.extra.companionDialogId = beforeDialog; visible = engine.visibleCells(session); status.textContent = `Save failed · ${error.message}`; return false; }
      finally { busy = false; draw(); }
      return result;
    }
    async function autoWalk(steps) {
      cancelPath(); const token = pathToken;
      let completed = true;
      for (const [x, y] of steps.slice(0, 200)) {
        if (disposed || token !== pathToken || !['town', 'playing'].includes(session.status)) { completed = false; break; }
        const dx = x - session.player.x, dy = y - session.player.y;
        const result = await commit({ type: 'move', dx, dy, pathStep: true });
        if (!result || session.location === 'town' && result.events.some((event) => event.type === 'transition') || result.events.some((event) => event.type === 'damage' && event.targetId === 'player') || session.location !== 'world' && floor().enemies.some((enemy) => visible.has(`${enemy.x},${enemy.y}`))) { completed = false; break; }
        await waitForPathStep();
      }
      return completed;
    }
    async function goToService(target) {
      if (busy) return;
      const isTown = session.location === 'town';
      if (isTown || session.location === 'world') {
        const active = floor(), actorId = isTown ? target : target;
        const actor = target === 'gate' ? null : active.actors?.find((entry) => entry.id === actorId);
        const point = target === 'gate' ? active.map.exit : actor;
        if (!point) return;
        if (Math.abs(point.x - session.player.x) + Math.abs(point.y - session.player.y) > 1) {
          const options = [[point.x - 1, point.y], [point.x + 1, point.y], [point.x, point.y - 1], [point.x, point.y + 1]]
            .map(([x, y]) => engine.pathTo(session, x, y)).filter((path) => path.length).sort((a, b) => a.length - b.length);
          if (!options.length) return;
          const completed = await autoWalk(options[0]);
          if (isTown && target === 'merchant') { townPanelMode = 'merchant'; const mara = floor().actors.find((entry) => entry.id === 'merchant'); showVisual({ x: mara.x, y: mara.y, kind: 'interact', message: 'Mara opens her shop.' }); return; }
          if (!completed && Math.abs(point.x - session.player.x) + Math.abs(point.y - session.player.y) > 1) return;
        }
      }
      if (isTown && target === 'merchant') { townPanelMode = 'merchant'; const mara = floor().actors.find((entry) => entry.id === 'merchant'); showVisual({ x: mara.x, y: mara.y, kind: 'interact', message: 'Mara opens her shop.' }); return; }
      if (target === 'gate') await commit({ type: 'interact', target: 'gate' });
      else await commit({ type: 'interact', target });
    }
    async function goToFeature(index) {
      if (busy) return;
      const feature = floor().features?.[index]; if (!feature) return;
      const adjacent = Math.abs(feature.x - session.player.x) + Math.abs(feature.y - session.player.y) <= 1;
      if (!adjacent) {
        const options = [[feature.x - 1, feature.y], [feature.x + 1, feature.y], [feature.x, feature.y - 1], [feature.x, feature.y + 1]]
          .map(([x, y]) => engine.pathTo(session, x, y)).filter((path) => path.length).sort((a, b) => a.length - b.length);
        if (!options.length) {
          if (['🚪', '🏠', '🏘️'].includes(feature.glyph)) showVisual({ x: feature.x, y: feature.y, kind: 'locked', message: 'Locked. The door will not open.' });
          return;
        }
        const completed = await autoWalk(options[0]);
        if (!completed || Math.abs(feature.x - session.player.x) + Math.abs(feature.y - session.player.y) > 1) return;
      }
      await commit({ type: 'interact', target: `feature:${index}` });
    }
    function cancelOnHide() {
      if (document.hidden) {
        heldMovement.clear(); lastWalkFrame = undefined; sprintHeld = false;
        motion.action = null;
        cancelPath(); if (animationFrame !== undefined) cancelAnimationFrame(animationFrame); animationFrame = undefined; animation = null;
        if (gamepadFrame !== undefined) cancelAnimationFrame(gamepadFrame); gamepadFrame = undefined;
      }
      else { draw(); startGamepad(); }
    }
    function pollGamepad() {
      gamepadFrame = undefined;
      if (disposed || document.hidden || document.activeElement !== canvas) return;
      const pad = [...(navigator.getGamepads?.() ?? [])].find((entry) => entry?.connected);
      if (!pad) return;
      if (!busy && performance.now() - lastGamepadAction > 170) {
        const dpad = [[12, 0, -1], [15, 1, 0], [13, 0, 1], [14, -1, 0]].find(([index]) => pad.buttons[index]?.pressed);
        const axes = pad.axes ?? [], x = Math.abs(axes[0] ?? 0), y = Math.abs(axes[1] ?? 0);
        const direction = dpad ? [dpad[1], dpad[2]] : Math.max(x, y) > .65 ? (x > y ? [Math.sign(axes[0]), 0] : [0, Math.sign(axes[1])]) : null;
        if (direction) { lastGamepadAction = performance.now(); cancelPath(); void commit({ type: 'move', dx: direction[0], dy: direction[1] }); }
      }
      gamepadFrame = requestAnimationFrame(pollGamepad);
    }
    function startGamepad() {
      if (!projected && gamepadFrame === undefined && !document.hidden && document.activeElement === canvas) gamepadFrame = requestAnimationFrame(pollGamepad);
    }
    function attackNearby(targetId) {
      const enemies = floor().enemies, p = session.player;
      const target = targetId ? enemies.find((enemy) => enemy.id === targetId) : enemies
        .filter((enemy) => Math.abs(enemy.x - p.x) + Math.abs(enemy.y - p.y) <= 1)
        .sort((a, b) => Math.abs(a.x - p.x) + Math.abs(a.y - p.y) - Math.abs(b.x - p.x) - Math.abs(b.y - p.y))[0];
      if (!target) { showVisual({ x: p.x, y: p.y, kind: 'attack', message: 'No enemy is close enough to strike.' }); return; }
      if (Math.abs(target.x - p.x) + Math.abs(target.y - p.y) > 1) { showVisual({ x: target.x, y: target.y, kind: 'attack', message: `Approach ${engine.content().enemies[target.type].name} to strike.` }); return; }
      void commit({ type: 'cast', abilityId: 'strike', targetId: target.id });
    }
    function beginProjectedStrike(direction) {
      if (busy || motion.action || session.location === 'town') return;
      cancelPath();
      window.AfterglowDescend3D.startStrike(motion, floor(), direction);
      animationFrame ??= requestAnimationFrame((time) => { animationFrame = undefined; animateCanvas(time); });
    }
    function resolveProjectedStrike() {
      const target = window.AfterglowDescend3D.strikeTarget(floor(), session.player, projectedPosition(), motion);
      if (target) attackNearby(target.id);
    }
    function interactNearby() {
      if (busy) return;
      const active = floor(), { x, y } = session.player;
      const actor = (active.actors ?? []).map((entry) => ({ entry, distance: Math.abs(entry.x - x) + Math.abs(entry.y - y) }))
        .filter(({ distance }) => distance <= 1).sort((a, b) => a.distance - b.distance)[0]?.entry;
      if (actor) { void goToService(actor.id); return; }
      const companion = nearbyPartyCompanion(session, active);
      if (companion) { void commit({ type: 'companion-talk', companionId: companion.member.id }); return; }
      const adjacent = (entry) => Math.abs(entry.x - x) + Math.abs(entry.y - y) <= 1;
      const item = (active.items ?? []).find(adjacent);
      if (item) { void commit({ type: 'interact', target: item.id }); return; }
      const featureIndex = (active.features ?? []).map((feature, index) => ({ feature, index, distance: Math.abs(feature.x - x) + Math.abs(feature.y - y) }))
        .filter(({ feature, distance }) => distance <= 1 && !(feature.opened && (feature.secretDoor || feature.shortcutGate)))
        .sort((a, b) => Number(Boolean(b.feature.secretDoor || b.feature.shortcutGate)) - Number(Boolean(a.feature.secretDoor || a.feature.shortcutGate)) || a.distance - b.distance)[0]?.index;
      if (featureIndex !== undefined) { void commit({ type: 'interact', target: `feature:${featureIndex}` }); return; }
      if ((session.location === 'town' || session.location === 'dungeon') && adjacent(active.map.exit)) {
        void commit({ type: 'interact', target: session.location === 'town' ? 'gate' : 'stairs' }); return;
      }
      showVisual({ x, y, kind: 'interact', message: 'Nothing nearby to interact with.' });
    }
    function stopGamepad() { if (gamepadFrame !== undefined) cancelAnimationFrame(gamepadFrame); gamepadFrame = undefined; }
    canvas.addEventListener('focus', startGamepad);
    canvas.addEventListener('blur', () => { heldMovement.clear(); lastWalkFrame = undefined; });
    window.addEventListener('gamepadconnected', startGamepad);
    window.addEventListener('gamepaddisconnected', stopGamepad);
    const onGameKeydown = (event) => {
      if (creator?.open) return;
      const activeElement = document.activeElement;
      if (activeElement?.closest?.('.descend-3d-map, .descend-projected') && !root.contains(activeElement)) return;
      if (projected && !root.contains(activeElement)) return;
      if (projected && motion.reveal) {
        event.preventDefault(); event.stopPropagation();
        if (event.key === 'Escape') { motion.reveal = null; draw(); }
        return;
      }
      const focusedRpg = activeElement?.closest?.('.descend, .descend-linked');
      const otherRpgFocus = Boolean(focusedRpg && !root.contains(activeElement));
      if (otherRpgFocus) {
        if (activeElement.closest('.descend-linked-map')) return;
        const visibleGame = [...document.querySelectorAll('.descend')].find((game) => game.getClientRects().length);
        if (root !== visibleGame) return;
      }
      if (!root.contains(activeElement) && !root.matches(':hover') && !otherRpgFocus) return;
      if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === 'Control') { if (!event.repeat) controlUsed = false; return; }
      if (event.key === 'Shift') { sprintHeld = true; return; }
      const direction = directions[event.key] ?? directions[event.key.toLowerCase()];
      if (otherRpgFocus && !direction) return;
      if (direction) {
        event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
        if (projected) {
          if (canvas.ownerDocument.activeElement !== canvas) canvas.focus();
          if (!heldMovement.size) { cancelPath(); animation = null; }
          heldMovement.set(event.code || event.key, direction);
          animationFrame ??= requestAnimationFrame((time) => { animationFrame = undefined; animateCanvas(time); });
          return;
        }
        if (event.ctrlKey) controlUsed = true;
        const now = performance.now(), sprintHeldNow = event.shiftKey || sprintHeld, slow = event.ctrlKey || (slowMode && !sprintHeldNow), sprint = !event.ctrlKey && sprintHeldNow, interval = 120;
        if (!event.repeat || now - lastMoveStep >= interval) {
          lastMoveStep = now; cancelPath(); void commit({ type: 'move', dx: direction[0], dy: direction[1], sprint, slow });
        }
      }
      else if (!event.repeat && ['q', 'e'].includes(event.key.toLowerCase())) {
        event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
        const slot = (event.key.toLowerCase() === 'q' ? 0 : 1) + Number(projected);
        const ability = engine.unlockedAbilities(session)[slot];
        if (ability) root.querySelector(`[data-ability="${ability.id}"]`)?.click();
      }
      else if (projected && event.key.toLowerCase() === 'j') {
        event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
        if (!event.repeat) beginProjectedStrike();
      }
      else if (event.key.toLowerCase() === 'f' || event.key === 'Enter' && (!projected || event.target === canvas)) {
        event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
        if (!event.repeat) interactNearby();
      }
      else if (event.key === '.') { event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); void commit({ type: 'wait' }); }
      else if (/^[1-9]$/.test(event.key)) { event.preventDefault(); const ability = engine.unlockedAbilities(session)[Number(event.key) - 1]; if (ability) root.querySelector(`[data-ability="${ability.id}"]`)?.click(); }
    };
    window.addEventListener('keydown', onGameKeydown, true);
    canvas.addEventListener('click', (event) => {
      const rect = canvas.getBoundingClientRect(), active = floor(), logical = logicalCanvasSize(canvas, rect);
      const pointX = (event.clientX - rect.left) * logical.width / rect.width, pointY = (event.clientY - rect.top) * logical.height / rect.height;
      if (projected) {
        canvas.focus({ preventScroll: true });
        beginProjectedStrike(aimProjected?.(pointX, pointY));
        return;
      }
      const { cell, ox, oy } = mapViewTransform(active.map, logical.width, logical.height, mapZoom, session.player.x, session.player.y);
      const x = Math.floor((pointX - ox) / cell), y = Math.floor((pointY - oy) / cell);
      const partyMember = nearbyPartyCompanion(session, active, x, y, true);
      if (partyMember) { canvas.focus(); void commit({ type: 'companion-talk', companionId: partyMember.member.id }); return; }
      const actor = active.actors.find((entry) => entry.x === x && entry.y === y);
      if (actor) { canvas.focus(); void goToService(actor.id); return; }
      const enemy = active.enemies.find((entry) => entry.x === x && entry.y === y);
      if (enemy) {
        canvas.focus();
        if (Math.abs(enemy.x - session.player.x) + Math.abs(enemy.y - session.player.y) <= 1) { attackNearby(enemy.id); return; }
        const approaches = [[enemy.x - 1, enemy.y], [enemy.x + 1, enemy.y], [enemy.x, enemy.y - 1], [enemy.x, enemy.y + 1]]
          .map(([tx, ty]) => engine.pathTo(session, tx, ty)).filter((path) => path.length).sort((a, b) => a.length - b.length);
        if (approaches.length) void autoWalk(approaches[0]);
        return;
      }
      if (session.location === 'town') {
        const actor = active.actors.find((entry) => entry.x === x && entry.y === y);
        if (actor) { canvas.focus(); void goToService(actor.id); return; }
        if (active.map.exit.x === x && active.map.exit.y === y) { canvas.focus(); void goToService('gate'); return; }
      } else if (session.location === 'world') {
        const actor = active.actors.find((entry) => entry.x === x && entry.y === y);
        if (actor) { canvas.focus(); void goToService(actor.id); return; }
      }
      const featureIndex = (active.features ?? []).findIndex((feature) => feature.x === x && feature.y === y && !(feature.opened && (feature.secretDoor || feature.shortcutGate)));
      if (featureIndex >= 0) { canvas.focus(); void goToFeature(featureIndex); return; }
      if (!active.discovered.includes(`${x},${y}`) && !visible.has(`${x},${y}`)) return;
      canvas.focus(); const steps = engine.pathTo(session, x, y);
      if (steps.length) void autoWalk(steps);
      else if (Math.abs(x - session.player.x) + Math.abs(y - session.player.y) === 1) void commit({ type: 'move', dx: x - session.player.x, dy: y - session.player.y });
    }, true);
    root.addEventListener('click', (event) => {
      if (event.target.closest('[data-close-panel]')) { townPanelMode = null; draw(); canvas.focus({ preventScroll: true }); return; }
      const campaignResponse = event.target.closest('[data-campaign-response]')?.dataset.campaignResponse;
      if (campaignResponse === 'no') { townPanelMode = 'quest'; widget.extra.pendingChapterId = null; draw(); return; }
      if (campaignResponse === 'yes' && widget.extra.pendingChapterId) { const chapterId = widget.extra.pendingChapterId; townPanelMode = null; widget.extra.pendingChapterId = null; void commit({ type: 'campaign-start', chapterId }); return; }
      if (event.target.closest('[data-companion-talk]')) { const companionId = widget.extra?.companionDialogId; if (companionId) void commit({ type: 'companion-talk', companionId }); return; }
      if (event.target.closest('[data-recruit]')) { const companionId = widget.extra?.companionDialogId; townPanelMode = null; widget.extra.companionDialogId = null; if (companionId) void commit({ type: 'recruit', companionId }); return; }
      const attribute = event.target.closest('[data-attribute]')?.dataset.attribute;
      if (attribute) { void commit({ type: 'allocate', attribute }); return; }
      const perk = event.target.closest('[data-perk]')?.dataset.perk;
      if (perk) { void commit({ type: 'perk', perk }); return; }
      const skill = event.target.closest('[data-skill]')?.dataset.skill;
      if (skill) { void commit({ type: 'learn', skillId: skill }); return; }
      const specialization = event.target.closest('[data-specialization]')?.dataset.specialization;
      if (specialization) { void commit({ type: 'specialize', specialization }); return; }
      const mastery = event.target.closest('[data-mastery]')?.dataset.mastery;
      if (mastery) { void commit({ type: 'mastery', masteryId: mastery }); return; }
      const partyId = event.target.closest('[data-party-id]')?.dataset.partyId;
      if (partyId) { void commit({ type: 'party', companionId: partyId, join: !session.campaign.party.includes(partyId) }); return; }
      const service = event.target.closest('[data-service]')?.dataset.service;
      if (service) { void goToService(service); return; }
      const worldSite = event.target.closest('[data-world-site]')?.dataset.worldSite;
      if (worldSite) { void goToService(worldSite); return; }
      const regionId = event.target.closest('[data-region-id]')?.dataset.regionId;
      if (regionId) { void commit({ type: 'interact', target: `region:${regionId}` }); return; }
      const endingId = event.target.closest('[data-ending]')?.dataset.ending;
      if (endingId) { void commit({ type: 'interact', target: `ending:${endingId}` }); return; }
      const economyAction = event.target.closest('[data-economy-action]');
      if (economyAction) { void commit({ type: economyAction.dataset.economyAction, itemId: economyAction.dataset.itemId }); return; }
      const abilityId = event.target.closest('[data-ability]')?.dataset.ability;
      if (abilityId) {
        canvas.focus({ preventScroll: true });
        if (projected && abilityId === 'strike') { beginProjectedStrike(); return; }
        const ability = engine.content().abilities.find((entry) => entry.id === abilityId);
        const targets = floor().enemies.filter((enemy) => visible.has(`${enemy.x},${enemy.y}`));
        const target = targets.sort((a, b) => Math.abs(a.x - session.player.x) + Math.abs(a.y - session.player.y) - Math.abs(b.x - session.player.x) - Math.abs(b.y - session.player.y))[0];
        if (ability.move) {
          const dx = Math.sign(floor().map.exit.x - session.player.x), dy = dx ? 0 : Math.sign(floor().map.exit.y - session.player.y);
          void commit({ type: 'cast', abilityId, dx, dy });
        } else void commit({ type: 'cast', abilityId, targetId: target?.id });
        return;
      }
      const control = event.target.closest('[data-item-id]');
      if (control) void commit({ type: control.dataset.itemAction, itemId: control.dataset.itemId });
    });
    let toolbarTask = Promise.resolve();
    function runToolbarTask(control, action, label) {
      if (disposed || control.disabled) return toolbarTask;
      control.disabled = true;
      cancelPath(); heldMovement.clear();
      toolbarTask = toolbarTask.then(async () => {
        while (busy && !disposed) await new Promise(resolve => setTimeout(resolve, 25));
        if (disposed) return;
        await action();
      }).catch(error => {
        status.textContent = `${label} · ${error.message}`;
        context.report?.(`${label} · ${error.message}`);
      }).finally(() => { control.disabled = false; });
      return toolbarTask;
    }
    async function replaceRun(useNewSeed, character = session.player.character) {
      const before = { session, saveId, revision, townPanelMode };
      busy = true;
      try {
        if (projected) await checkpoint.merge();
        if (useNewSeed) { saveId = crypto.randomUUID(); revision = 0; }
        session = engine.createSession(useNewSeed ? crypto.getRandomValues(new Uint32Array(1))[0] : session.seed, character);
        townPanelMode = null; animation = null; freePosition = undefined; visualEffect = null;
        motion.action = null; motion.reveal = null; motion.cues = [];
        visible = engine.visibleCells(session);
        await persist(projected && useNewSeed);
      } catch (error) {
        ({ session, saveId, revision, townPanelMode } = before);
        visible = engine.visibleCells(session);
        throw error;
      } finally {
        busy = false;
        draw();
        if (!disposed) canvas.focus({ preventScroll: true });
      }
    }
    restart.addEventListener('click', () => void runToolbarTask(restart, () => replaceRun(false), 'Could not restart seed'));
    adventure.addEventListener('click', async () => {
      if (projected) { if (!busy) { cancelPath(); heldMovement.clear(); await checkpoint.flush(); if (!disposed) openArena(); } }
      else context.createAdventureLayout?.(saveId);
    });
    function openCreator(firstRun = false) {
      if (creator?.open) return;
      creator = node('dialog', 'descend-creator');
      const dialog = creator, form = node('form', 'descend-creator-form');
      const heading = node('h2', '', 'Create your Wayfarer');
      dialog.setAttribute('aria-label', heading.textContent);
      const name = node('input'); name.maxLength = 24; name.placeholder = 'Wayfarer'; name.autocomplete = 'off';
      function field(label, control) {
        const row = node('label', '', label); row.append(control); return row;
      }
      function select(options) {
        const control = node('select');
        for (const [id, entry] of Object.entries(options)) {
          const option = node('option', '', entry.name ?? entry); option.value = id; control.append(option);
        }
        return control;
      }
      const { characterClasses, characterColors, characterHeads } = engine.content();
      const job = select(characterClasses), color = select(characterColors), head = select(characterHeads);
      const preview = node('canvas', 'descend-creator-preview'); preview.width = 240; preview.height = 180;
      const spec = node('small');
      const start = button('Begin campaign'); start.type = 'submit';
      const cancel = button('Cancel'); cancel.type = 'button';
      const actions = node('div', 'descend-creator-actions'); actions.append(cancel, start);
      form.append(heading, preview, field('Name', name), field('Class', job), spec, field('Clothing', color), field('Headwear', head), actions);
      dialog.append(form); root.append(dialog);
      const profile = () => ({ name: name.value, classId: job.value, color: color.value, head: head.value });
      function previewProfile() {
        spec.textContent = characterClasses[job.value].description;
        window.AfterglowDescend3D.paintPortrait(preview, profile());
      }
      let created = false;
      form.addEventListener('input', previewProfile);
      cancel.addEventListener('click', () => dialog.close());
      dialog.addEventListener('cancel', event => { if (start.disabled) event.preventDefault(); });
      dialog.addEventListener('close', () => {
        dialog.remove(); creator = undefined;
        if (!created && firstRun) openArena();
        else canvas.focus({ preventScroll: true });
      });
      form.addEventListener('submit', event => {
        event.preventDefault();
        if (start.disabled) return;
        cancel.disabled = true;
        void runToolbarTask(start, async () => {
          await checkpoint.flush();
          await replaceRun(true, profile());
          created = true;
          dialog.close();
        }, 'Could not start campaign').finally(() => { cancel.disabled = false; });
      });
      previewProfile();
      dialog.showModal();
    }
    newRun.addEventListener('click', () => void runToolbarTask(newRun, () => {
      if (projected) openCreator();
      else return replaceRun(true);
    }, 'Could not start new run'));
    reloadRun.addEventListener('click', async () => {
      if (busy || !context.api?.getRpgSave && !projected) return;
      cancelPath(); busy = true; draw();
      try {
        if (projected) await checkpoint.merge();
        const loaded = context.api?.getRpgSave ? await context.api.getRpgSave(saveId) : readProjectedSave(saveId);
        if (!loaded?.save) throw new Error('That save is no longer available.');
        session = loaded.save.session; session.campaign ??= { chapterId: null, stage: 0, completed: [], regionId: 'whispering-wilds', recruited: [], party: [], bonds: {}, bondCompleted: [], ending: null }; session.campaign.bonds ??= {}; session.campaign.bondCompleted ??= []; session.campaign.ending ??= null; revision = loaded.revision; visible = engine.visibleCells(session); reloadRun.hidden = true;
        townPanelMode = session.lastRunResult === 'dead' && session.location === 'town' ? 'recovery' : null;
        if (!projected) publishSession(saveId, revision, session);
      } catch (error) { status.textContent = `Could not reload run · ${error.message}`; }
      finally { busy = false; draw(); canvas.focus(); }
    });
    document.addEventListener('visibilitychange', cancelOnHide);
    window.addEventListener(activeSaveEvent, onActiveSave);
    window.addEventListener('afterglow-rpg-session', onSharedSession);
    window.addEventListener('afterglow-widget-zoom', onWidgetZoom);
    observer.observe(canvas);
    observer.observe(content);
    observer.observe(gameStage);
    observer.observe(hotbar);
    observer.observe(playerReadout);
    const removalObserver = new MutationObserver(() => {
      if (!root.isConnected) {
        disposed = true; cancelPath();
        if (projected) void checkpoint.flush();
        if (animationFrame !== undefined) cancelAnimationFrame(animationFrame);
        stopGamepad(); observer.disconnect(); removalObserver.disconnect(); themeObserver.disconnect(); document.removeEventListener('visibilitychange', cancelOnHide);
        window.removeEventListener(activeSaveEvent, onActiveSave); window.removeEventListener('afterglow-rpg-session', onSharedSession);
        window.removeEventListener('afterglow-widget-zoom', onWidgetZoom);
        window.removeEventListener('keydown', onGameKeydown, true);
        window.removeEventListener('keyup', onSprintKeyup);
        window.removeEventListener('gamepadconnected', startGamepad); window.removeEventListener('gamepaddisconnected', stopGamepad);
      }
    });
    removalObserver.observe(content, { childList: true });
    const themeObserver = new MutationObserver(() => draw());
    themeObserver.observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });
    draw();

    void (async () => {
      if (projected) canvas.focus({ preventScroll: true });
      try {
        if (context.api?.getRpgSave || projected) {
          const loaded = context.api?.getRpgSave ? await context.api.getRpgSave(saveId) : readProjectedSave(saveId);
          revision = loaded.revision ?? 0;
          if (loaded.save) { session = loaded.save.session; session.campaign ??= { chapterId: null, stage: 0, completed: [], regionId: 'whispering-wilds', recruited: [], party: [], bonds: {}, bondCompleted: [], ending: null }; session.campaign.bonds ??= {}; session.campaign.bondCompleted ??= []; session.campaign.ending ??= null; }
          else if (projected) {
            busy = false;
            if (!disposed) openCreator(true);
            return;
          } else await persist();
          if (projected) { data.campaign3dSaveId = saveId; announceSave(saveId, true); }
          townPanelMode = session.lastRunResult === 'dead' && session.location === 'town' ? 'recovery' : null;
        } else if (storedSession?.schemaVersion !== 1) await persist();
        visible = engine.visibleCells(session); save();
      } catch (error) {
        status.textContent = `Save unavailable · ${error.message}`;
        context.report?.(status.textContent);
        return;
      } finally { busy = false; }
      draw();
    })();
  }
  return Object.freeze({ registry, render });
})();
