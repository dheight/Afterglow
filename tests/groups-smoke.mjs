import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const window = {};
const code = await readFile(new URL('../groups.js', import.meta.url), 'utf8');
vm.runInNewContext(code, { window, crypto: { randomUUID } });

const groups = window.AfterglowGroups;
const clock = { id: 'clock', type: 'clock' };
const weather = { id: 'weather', type: 'weather' };
const notes = { id: 'notes', type: 'notes' };
const news = { id: 'news', type: 'news' };
const isolatedClock = { id: 'other-clock', type: 'clock' };
const layout = { widgets: [clock, weather, notes, news] };
const otherLayout = { widgets: [isolatedClock] };

groups.merge(layout, clock, weather);
assert.deepEqual(groups.items(layout, weather), [clock, weather]);
assert.equal(groups.active(layout, weather), clock);
groups.activate(layout, weather);
assert.equal(groups.active(layout, clock), weather);
groups.merge(layout, notes, news);
const secondGroup = notes.groupId;
groups.merge(layout, clock, notes);
assert.equal(weather.groupId, secondGroup);
assert.equal(Object.keys(layout.groups).length, 1);
assert.equal(groups.active(layout, news), clock);
assert.equal(groups.active(otherLayout, isolatedClock), isolatedClock);
assert.equal(isolatedClock.groupId, undefined);

groups.detach(layout, clock);
assert.equal(clock.groupId, undefined);
assert.equal(groups.active(layout, news), weather);
groups.detach(layout, weather);
assert.equal(groups.active(layout, news), notes);
groups.detach(layout, news);
assert.equal(news.groupId, undefined);
assert.equal(notes.groupId, undefined);
assert.equal(Object.keys(layout.groups).length, 0);

console.log('Tab group merges, active tab selection, detaching, group dissolution, and layout isolation passed.');
