import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { withBrowser } from './browser-harness.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const mock = `
  globalThis.qaSaves = new Map();
  globalThis.overlayAPI = {
    getHotkey: async () => 'Shift+Tab',
    listRpgSaves: async () => ({ saves: [...qaSaves.values()].map(({ id, label, revision, session }) => ({ id, label, revision, turn: session.turn, floor: session.activeFloor + 1, status: session.status })) }),
    getRpgSave: async id => { const save = qaSaves.get(id); return save ? { save: { id, label: save.label, session: structuredClone(save.session) }, revision: save.revision } : { save: null, revision: 0 }; },
    putRpgSave: async (save, revision) => {
      const current = qaSaves.get(save.id);
      if ((current?.revision ?? 0) !== revision) return { ok: false, conflict: true, revision: current?.revision ?? 0 };
      qaSaves.set(save.id, { ...structuredClone(save), revision: revision + 1 });
      return { ok: true, revision: revision + 1 };
    },
  };
`;
const card = '[data-widget-type="descend"]';
const exists = selector => `!!document.querySelector(${JSON.stringify(selector)})`;
const visible = selector => `(() => { const node = document.querySelector(${JSON.stringify(selector)}); return !!node && node.getClientRects().length > 0; })()`;

await withBrowser(root, mock, async ({ evaluate, waitFor, click, command, errors }) => {
  await waitFor('document.readyState === "complete"');
  await click(`#layout-tabs button[aria-selected="true"]`);
  await waitFor(`document.querySelector('#canvas-scene').dataset.focus === 'layout'`);
  await click('#widget-add');
  await waitFor(exists('[data-add-widget="descend"]'));
  await click('[data-add-widget="descend"]');
  await waitFor(visible(`${card} .descend-map`));
  await waitFor(`document.querySelector('${card} .descend-status') && !document.querySelector('${card} .descend-status').textContent.startsWith('Saving')`);
  assert.match(await evaluate(`document.querySelector('${card} .descend-status').textContent`), /Wayfarer’s Rest/);
  if (process.env.RPG_QA_SCREENSHOT) {
    const bounds = await evaluate(`(() => { const rect=document.querySelector('${card}').getBoundingClientRect(); return {x:rect.x,y:rect.y,width:rect.width,height:rect.height}; })()`);
    const screenshot = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...bounds, scale: 1 } });
    await writeFile(process.env.RPG_QA_SCREENSHOT, Buffer.from(screenshot.data, 'base64'));
  }
  await evaluate(`(() => { const current=[...qaSaves.values()][0]; current.session.world.enemies=[]; current.revision+=1; window.dispatchEvent(new CustomEvent('afterglow-rpg-session',{detail:{id:current.id,revision:current.revision,session:structuredClone(current.session)}})); })()`);
  await waitFor(`document.querySelector('${card} .descend-status') && !document.querySelector('${card} .descend-status').textContent.startsWith('Saving')`);
  await click(`${card} [data-service="gate"]`);
  await waitFor(`document.querySelector('${card} .descend-status').textContent.includes('Whispering Wilds')`, 10000);
  await click(`${card} [data-world-site="forgotten-temple"]`);
  await waitFor(`document.querySelector('${card} .descend-status').textContent.includes('Floor 1/3')`, 10000);
  assert.equal(await evaluate(`document.querySelectorAll('${card} .descend-hotbar button').length > 0`), true);

  const move = await evaluate(`(() => {
    const game = [...qaSaves.values()][0].session;
    const floor = window.AfterglowRpgEngine.activeFloor(game);
    const candidate = [[0,-1,'ArrowUp'],[1,0,'ArrowRight'],[0,1,'ArrowDown'],[-1,0,'ArrowLeft']]
      .find(([dx,dy]) => floor.map.cells[game.player.y+dy]?.[game.player.x+dx] !== '#');
    return candidate?.[2];
  })()`);
  assert.ok(move, 'fixture has at least one legal first step');
  const beforeMove = await evaluate('[...qaSaves.values()][0].session.turn');
  await command('Runtime.evaluate', { expression: `document.querySelector('${card} .descend-map').focus(); document.querySelector('${card} .descend-map').dispatchEvent(new KeyboardEvent('keydown', { key: '${move}', bubbles: true }));` });
  await waitFor(`qaSaves.size === 1 && [...qaSaves.values()][0].session.turn === ${beforeMove + 1}`);
  const turnAfterMove = await evaluate('[...qaSaves.values()][0].session.turn');
  assert.ok(turnAfterMove > 1);
  await evaluate(`Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange'));`);
  await command('Runtime.evaluate', { expression: `document.querySelector('${card} .descend-map').dispatchEvent(new KeyboardEvent('keydown', { key: '${move}', bubbles: true }));` });
  assert.equal(await evaluate('[...qaSaves.values()][0].session.turn'), turnAfterMove, 'hidden game views pause input');
  await evaluate(`Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange'));`);
  await command('Runtime.evaluate', { expression: `document.querySelector('${card} .descend-map').dispatchEvent(new KeyboardEvent('keydown', { key: '${move}', repeat: true, bubbles: true }));` });
  assert.equal(await evaluate('[...qaSaves.values()][0].session.turn'), turnAfterMove, 'key repeat cannot dispatch an extra turn');
  await click(`${card} [data-new-run]`);
  await waitFor('qaSaves.size === 2');
  await waitFor(`document.querySelector('${card} .descend-status') && !document.querySelector('${card} .descend-status').textContent.startsWith('Saving')`);
  assert.equal(await evaluate('[...qaSaves.values()].length'), 2);
  await click(`${card} [data-service="merchant"]`);
  await waitFor(`document.querySelector('${card} .descend-town-panel').textContent.includes('Mara')`);
  await click(`${card} [data-economy-action="buy"][data-item-id="small-potion"]`);
  await waitFor('[...qaSaves.values()][1].session.player.inventory.length === 1');
  assert.equal(await evaluate('[...qaSaves.values()][1].session.player.inventory.length'), 1);
  await click(`${card} [data-service="quest"]`);
  await waitFor('[...qaSaves.values()][1].session.quest.active === true');
  await evaluate(`(() => { const first = [...qaSaves.values()][0]; first.session.player.level = 3; first.session.player.perkPoints = 2; first.session.player.attributePoints = 1; first.revision += 1; const select = document.querySelector('${card} .descend-saves'); select.value = first.id; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await waitFor(`document.querySelector('${card} .descend-build').textContent.includes('Frost Nova')`);
  await click(`${card} [data-skill="whirlwind"]`);
  await waitFor('[...qaSaves.values()][0].session.player.skills.includes("whirlwind")');
  assert.equal(await evaluate(`document.querySelector('${card} .descend-hotbar').textContent.includes('Whirlwind')`), true);
  await evaluate(`(() => { const select = document.querySelector('${card} .descend-saves'); select.value = [...qaSaves.keys()][0]; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await waitFor(`document.querySelector('${card} .descend-status').textContent.includes('Turn ${turnAfterMove}')`);
  await evaluate(`(() => { const current = qaSaves.get(document.querySelector('${card} .descend-saves').value); current.session.turn += 1; current.revision += 1; })()`);
  const retryMove = await evaluate(`(() => {
    const game = [...qaSaves.values()][0].session, floor = window.AfterglowRpgEngine.activeFloor(game);
    return [[0,-1,'ArrowUp'],[1,0,'ArrowRight'],[0,1,'ArrowDown'],[-1,0,'ArrowLeft']]
      .find(([dx,dy]) => floor.map.cells[game.player.y+dy]?.[game.player.x+dx] !== '#')?.[2];
  })()`);
  await command('Runtime.evaluate', { expression: `document.querySelector('${card} .descend-map').dispatchEvent(new KeyboardEvent('keydown', { key: '${retryMove}', bubbles: true }));` });
  await waitFor(`!document.querySelector('${card} .descend-toolbar button[title="Load the latest saved turn for this run."]').hidden`);
  await click(`${card} .descend-toolbar button[title="Load the latest saved turn for this run."]`);
  await waitFor(`document.querySelector('${card} .descend-status').textContent.includes('Turn ${turnAfterMove + 1}')`);
  await click(`${card} [data-restart-run]`);
  await waitFor(`document.querySelector('${card} .descend-status').textContent.includes('Wayfarer’s Rest')`);
  assert.deepEqual(errors, []);
  await command('Runtime.evaluate', { expression: `document.querySelector('${card} [data-adventure-layout]').click()` });
  await waitFor(`document.querySelector('#layout-tabs button[aria-selected="true"]').textContent === 'Adventure'`);
  await waitFor(visible('[data-widget-type="descend-world"] .descend-linked-map'));
  await waitFor(visible('[data-widget-type="descend-character"] .descend-attribute-grid'));
  assert.equal(await evaluate(`document.querySelector('[data-widget-type="descend-inventory"] .descend-pack-heading')?.textContent.includes('Pack 0/24')`), true);
  assert.equal(await evaluate(`document.querySelector('[data-widget-type="descend-quests"] .descend-quest-card')?.textContent.includes('Hollow King')`), true);
  assert.equal(await evaluate(`document.querySelector('[data-widget-type="descend-log"] .descend-chronicle')?.textContent.includes('Welcome')`), true);
  const adventure = await evaluate(`(() => { const entry=JSON.parse(localStorage.getItem('glass-overlay.v1')).layouts.find(layout=>layout.name==='Adventure'); return {types:entry.widgets.map(widget=>widget.type).sort(),saveIds:entry.widgets.map(widget=>widget.extra?.saveId)}; })()`);
  assert.deepEqual(adventure.types, ['descend-character', 'descend-inventory', 'descend-log', 'descend-quests', 'descend-world']);
  assert.ok(adventure.saveIds.every((id) => id === adventure.saveIds[0]));
  for (const type of adventure.types) await waitFor(visible(`[data-widget-type="${type}"] .descend-linked`));
  const saveId = adventure.saveIds[0];
  await evaluate(`(() => { const current=qaSaves.get(${JSON.stringify(saveId)}); current.session.player.attributePoints=1; current.session.player.inventory.push({id:'qa-potion',definitionId:'small-potion',quantity:1}); current.session.player.hp=80; current.revision+=1; window.dispatchEvent(new CustomEvent('afterglow-rpg-session',{detail:{id:current.id,revision:current.revision,session:structuredClone(current.session)}})); })()`);
  await waitFor(`document.querySelector('[data-widget-type="descend-character"] .descend-linked-talent-list')`);
  await click('[data-widget-type="descend-character"] [data-attribute="str"]');
  await waitFor(`qaSaves.get(${JSON.stringify(saveId)}).session.player.attributes.str === 11`);
  await waitFor(`document.querySelector('[data-widget-type="descend-world"] .descend-linked-map')`);
  await click('[data-widget-type="descend-inventory"] [data-command="use"]');
  await waitFor(`qaSaves.get(${JSON.stringify(saveId)}).session.player.hp === 100`);
  const worldMove = await evaluate(`(() => { const canvas=document.querySelector('[data-widget-type="descend-world"] .descend-linked-map'), rect=canvas.getBoundingClientRect(), map=window.AfterglowRpgEngine.activeFloor(qaSaves.get(${JSON.stringify(saveId)}).session).map, cell=Math.min(rect.width/map.width,rect.height/map.height), ox=(rect.width-cell*map.width)/2, oy=(rect.height-cell*map.height)/2; return {x:rect.left+ox+(4.5)*cell,y:rect.top+oy+8.5*cell}; })()`);
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: worldMove.x, y: worldMove.y });
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', x: worldMove.x, y: worldMove.y, button: 'left', buttons: 1, clickCount: 1 });
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: worldMove.x, y: worldMove.y, button: 'left', buttons: 0, clickCount: 1 });
  await waitFor(`qaSaves.get(${JSON.stringify(saveId)}).session.player.x === 4`);
  await waitFor(`document.querySelector('[data-widget-type="descend-log"] .descend-chronicle').textContent.includes('Welcome')`);
  console.log(`Descend created an Adventure layout with ${adventure.types.length} linked views; character, inventory, map and log remained synchronized.`);
});
