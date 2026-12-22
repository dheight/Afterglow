'use strict';

(() => {
  const { STEP, register, clamp, label } = globalThis.AfterglowArcade;
  const { point, cuboid, camera, hud, palettes, distance, character } = globalThis.AfterglowGame3D;
  const MAX_SQUAD = 12;
  const outposts = [point(-14, 0, 24), point(0, 0, 33), point(14, 0, 24)];
  const home = point(0, 0, 7);
  const enemyHome = point(0, 0, 53);
  const teamColor = ['#8af1dc', '#e68491'];

  function soldier(id, team, p, heavy = false) {
    return { ...p, id, team, hp: heavy ? 135 : 74, range: heavy ? 8.4 : 6.6, ready: 0,
      speed: heavy ? 6.5 : 9, heavy, order: null };
  }

  function mapClick(action) {
    return point(clamp((action.x - 320) * 52 / 290, -28, 28), 0, clamp(29 + (168 - action.y) * 52 / 290, 0, 58));
  }

  function near(a, b) {
    return distance(a, b) < 5;
  }

  for (const strongholds of [false, true]) {
    const targets = strongholds ? [point(-17, 0, 43), point(17, 0, 43), enemyHome] : outposts;
    register({
      id: strongholds ? 'signal-siege' : 'moss-banner',
      title: strongholds ? 'Signal Siege' : 'Moss Banner',
      group: 'Strategy',
      description: strongholds ? 'Push through two defensive pylons before attacking the enemy core. Train squads and spend energy on a barrage.' :
        'Lead a small warband, gather income by contesting three outposts, and hold the majority to win.',
      controls: 'Left click selects a unit · right click orders movement · Space selects all · E recruits · Q ability',
      gameInput: true,
      start() {
        return {
          route: { ...palettes[strongholds ? 1 : 3], walls: [] }, car: { s: 0 },
          units: [-5, 0, 5].map((x, id) => soldier(id, 0, point(x, 0, 9), strongholds && !id)),
          objectives: targets.map((p, index) => ({ ...p, hp: index === 2 ? 165 : 95, owned: 0, pressure: 0 })),
          selected: [0, 1, 2], supply: 42, nextRecruit: 0, nextWave: 2, nextAbility: 0, nextId: 3, enemyWave: 0,
          score: 0, against: 0, rally: { ...outposts[1] }, rallySet: false,
        };
      },
      update(s, _keys, actions) {
        s.supply = Math.min(120, s.supply + STEP * (4 + s.objectives.filter(o => o.owned === 1).length * 3));
        if (s.time >= s.nextWave) {
          s.nextWave = s.time + (strongholds ? 9 : 8);
          if (s.units.filter(unit => unit.team === 1).length < MAX_SQUAD) {
            const wave = s.enemyWave++;
            const id = s.nextId++;
            const slot = wave % 3 - 1;
            const row = Math.floor(wave / 3);
            const unit = soldier(id, 1, point(slot * 3.1, 0, 51 - row * 2.1), strongholds && wave % 3 === 0);
            const objective = strongholds ? outposts[wave % outposts.length] : targets[wave % targets.length];
            unit.order = { x: clamp(objective.x + slot * 2.8, -29, 29), y: 0,
              z: clamp(objective.z - Math.abs(slot) * 1.8, 1, 59) };
            s.units.push(unit);
          }
        }
        for (const action of actions) {
          if (action === 'action') s.selected = s.units.filter(unit => !unit.team).map(unit => unit.id);
          if (action === 'interact' && s.supply >= 24 && s.time >= s.nextRecruit &&
              s.units.filter(unit => unit.team === 0).length < MAX_SQUAD) {
            s.supply -= 24;
            s.nextRecruit = s.time + .52;
            s.units.push(soldier(s.nextId++, 0, point((s.nextId % 3 - 1) * 4, 0, 8), strongholds && s.nextId % 3 === 0));
          }
          if (action === 'skill' && s.supply >= 24 && s.time >= s.nextAbility) {
            s.supply -= 24;
            s.nextAbility = s.time + 8;
            if (strongholds) {
              for (const unit of s.units) if (unit.team && distance(unit, s.rally) < 12) unit.hp -= 62;
              for (const goal of s.objectives.slice(0, 2)) if (distance(goal, s.rally) < 12) goal.hp -= 82;
            } else {
              for (const unit of s.units) if (s.selected.includes(unit.id)) unit.hp = Math.min(unit.heavy ? 135 : 74, unit.hp + 40);
            }
          }
          if (action.type === 'click') {
            const target = mapClick(action);
            const unit = s.units.filter(unit => !unit.team && near(unit, target))
              .sort((a, b) => distance(a, target) - distance(b, target))[0];
            if (unit) s.selected = [unit.id];
          }
          if (action.type === 'order') {
            const target = mapClick(action);
            s.rally = target;
            s.rallySet = true;
            const squad = s.units.filter(unit => s.selected.includes(unit.id));
            squad.forEach((unit, i) => {
              unit.order = { ...target,
                x: clamp(target.x + (i % 3 - 1) * 2.5, -29, 29),
                z: clamp(target.z - Math.floor(i / 3) * 2.5, 1, 59) };
            });
          }
        }
        for (const unit of s.units) {
          if (unit.hp <= 0) continue;
          let target = s.units.find(other => other.team !== unit.team && other.hp > 0 && distance(unit, other) <= unit.range);
          if (strongholds && !unit.team && !target) {
            target = s.objectives.find((o, index) => o.hp > 0 && distance(o, unit) < unit.range &&
              (index < 2 || s.objectives.slice(0, 2).every(pylon => pylon.hp <= 0)));
          }
          if (target) {
            if (s.time >= unit.ready) {
              unit.ready = s.time + .62;
              target.hp -= unit.heavy ? 21 : 15;
            }
          } else if (unit.order) {
            const gap = distance(unit, unit.order);
            if (gap <= .7 && unit.team && unit.order !== home) unit.order = home;
            else {
              const step = Math.min(gap, STEP * unit.speed) / Math.max(.1, gap);
              unit.x += (unit.order.x - unit.x) * step;
              unit.z += (unit.order.z - unit.z) * step;
            }
          }
        }
        s.units = s.units.filter(unit => unit.hp > 0);
        if (!strongholds) {
          for (const goal of s.objectives) {
            const nearby = s.units.filter(u => teamColor[u.team] && near(goal, u));
            if (!nearby.length) continue;
            const balance = nearby.reduce((sum, u) => sum + (u.team ? -1 : 1), 0);
            goal.pressure = clamp(goal.pressure + Math.sign(balance) * STEP * .85, -1, 1);
            if (Math.abs(goal.pressure) === 1) goal.owned = Math.sign(goal.pressure);
          }
          if (s.objectives.filter(o => o.owned === 1).length >= 2) s.score += STEP;
          if (s.objectives.filter(o => o.owned === -1).length >= 2) s.against += STEP;
          if (s.score >= 16 || s.against >= 16) s.result = s.score >= 16 ? 'Outposts secured' : 'Warband defeated';
        } else if (s.objectives[2].hp <= 0) s.result = 'Enemy core disabled';
        if (!s.units.some(unit => !unit.team) && s.supply < 24) s.result = 'Command force lost';
      },
      scene: {
        atmosphere: route => route,
        view: () => camera(point(0, 52, 29), 0, Math.PI / 2),
        buildWorld(route, face) {
          for (let z = 0; z < 60; z += 5) for (let x = -30; x < 30; x += 5) {
            const shade = ((x + 30 + z) / 5) % 2 ? route.floor : route.ground;
            face(shade, [point(x, 0, z), point(x + 5, 0, z), point(x + 5, 0, z + 5), point(x, 0, z + 5)]);
          }
          cuboid(face, home.x, 0, home.z - 5, 6, 1.7, 4, route.wall, route.floor);
        },
        buildVehicles(s, face) {
          if (s.rallySet) {
            const { x, z } = s.rally;
            const pulse = 1 + Math.sin(s.time * 3.2) * .06, outer = 1.45 * pulse, inner = .82 / pulse;
            face('#fbeeae', [point(x, .035, z - outer), point(x + outer, .035, z),
              point(x, .035, z + outer), point(x - outer, .035, z)]);
            face('#27364a', [point(x, .045, z - inner), point(x + inner, .045, z),
              point(x, .045, z + inner), point(x - inner, .045, z)]);
          }
          for (const goal of s.objectives) {
            if (strongholds && goal.hp <= 0) continue;
            const color = goal.owned ? teamColor[goal.owned === 1 ? 0 : 1] : '#d6c186';
            cuboid(face, goal.x, 0, goal.z, 5, strongholds ? 4 : 1.4, 5, color, s.route.wall);
          }
          for (const unit of s.units) {
            if (s.selected.includes(unit.id)) cuboid(face, unit.x, .025, unit.z, 1.9, .04, 1.9, '#fbeeae');
            character(face, unit, teamColor[unit.team]);
          }
        },
      },
      draw(ctx, s, colors = {}) {
        const allies = s.units.filter(unit => unit.team === 0).length;
        const enemies = s.units.filter(unit => unit.team === 1).length;
        hud(ctx, colors, 'Supply ' + Math.floor(s.supply) + ' · Units ' + allies + '/' + MAX_SQUAD +
          ' vs ' + enemies + '/' + MAX_SQUAD + ' · Sel ' + s.selected.filter(id => s.units.some(unit => unit.id === id)).length,
          strongholds ? 'Pylons ' + s.objectives.slice(0, 2).filter(o => o.hp > 0).length + ' · Core ' + Math.max(0, s.objectives[2].hp) :
            'Majority held ' + Math.floor(s.score) + '/16 s · Rival ' + Math.floor(s.against) + '/16 s');
        if (strongholds) label(ctx, 'Q targets your last order point', 620, 344, 13, '#f6e5c4', 'right');
      },
    });
  }
})();
