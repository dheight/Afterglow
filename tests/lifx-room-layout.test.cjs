'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const layout = require('../lifx-room-layout.js')

test('first-person rays invert camera projection at different headings and pitches', () => {
  for (const yaw of [0, .7, Math.PI, -2]) {
    for (const pitch of [-1.3, -.4, 0, .6, 1.3]) {
      for (const [right, up] of [[0, 0], [.8, -.5], [-.8, .5]]) {
        const ray = layout.firstPersonRay(right, up, yaw, pitch);
        const projected = layout.firstPersonBasis(ray.x, ray.y, ray.z, yaw, pitch);
        assert.ok(Math.abs(projected.depth - 1) < 1e-9);
        assert.ok(Math.abs(projected.right - right) < 1e-9);
        assert.ok(Math.abs(projected.up - up) < 1e-9);
      }
    }
  }
});

test('hall includes the recessed floor and keeps its bathroom wall continuous', () => {
  const hall = layout.rooms.find(room => room.id === 'hall');
  assert.equal(layout.roomAtApartmentPoint(.36, .525).id, 'hall');
  assert.equal(layout.roomAtApartmentPoint(.36, .62).id, 'living-room');
  assert.ok(layout.roomFloor(hall).some(([x, y]) => x === .30 && y === .57));
  assert.ok(layout.apartmentWalls.some(([x1,y1,x2,y2]) => x1 === .80 && x2 === .80 && y1 <= .62 && y2 >= .68));
  const position = layout.fixtureAtApartmentPoint(.36, .525);
  const actual = layout.roomLocalToApartment(position.roomId, position.roomX, position.roomY);
  assert.ok(Math.abs(actual.x - .36) < 1e-9 && Math.abs(actual.y - .525) < 1e-9);
});

test('saved hall fixtures and devices retain their physical positions after migration', () => {
  const old = { roomId: 'hall', roomX: .4, roomY: .6 };
  for (const normalize of [layout.normalizeFixture, layout.normalizeTopologyDevice]) {
    const updated = normalize(old);
    const point = layout.roomLocalToApartment('hall', updated.roomX, updated.roomY);
    assert.ok(Math.abs(point.x - (.43 + .37 * .4)) < 1e-9);
    assert.deepEqual(normalize(updated), updated);
  }
});

test('legacy living-room positions migrate without moving the fixture and default into effects', () => {
  const migrated = layout.normalizeFixture({ x: .23, y: .81, z: .45, label: 'Bedroom Light', screenX: .4 });
  assert.equal(migrated.roomId, 'living-room');
  assert.equal(migrated.roomX, .23);
  assert.equal(migrated.roomY, .81);
  assert.equal(migrated.includeInEffect, true);
  assert.equal(migrated.screenX, .4);
  const world = layout.fixtureWorldPosition(migrated);
  assert.ok(Math.abs(world.x - .23) < 1e-9);
  assert.ok(Math.abs(world.y - .81) < 1e-9);
});

test('room-local bedroom placement maps to apartment/world coordinates and back', () => {
  const fixture = layout.normalizeFixture({ roomId: 'bedroom-2', roomX: .35, roomY: .7, z: .6 });
  const world = layout.fixtureWorldPosition(fixture);
  assert.ok(world.x > 1, 'bedroom position extends beyond the living-room-local world range');
  assert.ok(world.y > .5 && world.y < 1.5);
  const dropped = layout.fixtureAtWorldPoint(world.x, world.y);
  assert.equal(dropped.roomId, 'bedroom-2');
  assert.ok(Math.abs(dropped.roomX - fixture.roomX) < 1e-9);
  assert.ok(Math.abs(dropped.roomY - fixture.roomY) < 1e-9);
});

test('perspective drag inversion recovers world position at the fixture height', () => {
  const point = { x: 1.9, y: 1.1, z: .72 };
  const view = { width: 820, height: 300, zoom: 95, minX: -5.5, maxX: 6, minY: -2.5, maxY: 3,
    x: 37, y: 29, dimensions: { x: 8, y: 4, z: 2.5 }, rotation: .74, rearView: false, tilt: .72 };
  const projected = layout.worldToCanvasPoint(point, view);
  const inverse = layout.worldFromCanvasPoint(projected, { ...view, z: point.z });
  assert.ok(Math.abs(inverse.x - point.x) < 1e-9);
  assert.ok(Math.abs(inverse.y - point.y) < 1e-9);
});

test('invalid apartment drops are rejected rather than moving a fixture outside a room', () => {
  const world = layout.apartmentToWorld(.99, .99);
  assert.equal(layout.fixtureAtWorldPoint(world.x, world.y), undefined);
});
