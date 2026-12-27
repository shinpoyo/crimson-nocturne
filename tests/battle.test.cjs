'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
for (const name of ['data', 'battle', 'cast']) require(`../src/${name}.js`);
require('../tools/controller.js');
const { Battle, Cast, TestPlayer } = globalThis;
const dt = 1 / 60;

function emptyField(heroId = 0, seed = 10) {
  const run = new Battle(heroId, seed);
  run.enemies = [];
  run.braziers = [];
  run.spawnBudget = -10000;
  run.nextTrap = Infinity;
  run.nextRaid = Infinity;
  run.nextVolley = Infinity;
  return run;
}

function runSimulation(heroId, seed, style, easy = false) {
  const b = new Battle(heroId, seed);
  b.easy = easy;
  const step = style === 'casual' ? 0.32 : style === 'novice' ? 0.2 : 0.15;
  while (b.time < 960 && b.state !== 'lost' && b.state !== 'won') {
    if (b.state === 'choice') b.choose(TestPlayer.chooseUpgrade(b, style));
    else if (b.state === 'shrine') b.chooseShrine(TestPlayer.shrineChoice(b, style));
    else {
      const [dx, dy] = TestPlayer.play(b, style);
      b.step(step, dx, dy);
    }
    b.events.length = 0;
  }
  return b;
}

test('the fixed clock and normalized diagonal movement are independent of display FPS', () => {
  const a = new Battle(1, 4);
  const b = new Battle(1, 4);
  const startX = a.player.x, startY = a.player.y;
  for (let i = 0; i < 30; i++) a.step(1 / 30, -1, 1);
  for (let i = 0; i < 144; i++) b.step(1 / 144, -1, 1);
  assert.equal(a.time, 1);
  assert.equal(a.player.facing, -1);
  assert.ok(Math.abs(Math.hypot(a.player.x - startX, a.player.y - startY) - a.speed) < 1e-5);
  for (const key of ['time', 'squad', 'enemies', 'shots', 'gems', 'effects', 'events', 'charge']) {
    assert.deepEqual(a[key], b[key], key);
  }
});

test('solo departure populates the 3600x2600 world with all 8 allies, 3 altars, 3 shrines and braziers', () => {
  assert.throws(() => new Battle(-1), RangeError);
  assert.throws(() => new Battle(99), RangeError);
  const b = new Battle(0, 1);
  assert.equal(Battle.WORLD.x, 1800);
  assert.equal(Battle.WORLD.y, 1300);
  assert.equal(b.hp, Battle.HEROES[0].hp + 20);
  assert.equal(b.squad.length, 1);
  assert.equal(b.capacity, 2);
  assert.equal(b.canRescue, true);
  assert.equal(b.canSeal, false);
  assert.equal(b.altars.length, 3);
  assert.equal(b.rescues.length, 8);
  assert.equal(b.shrines.length, 3);
  assert.ok(b.braziers.length >= 20);
  const ids = new Set(b.rescues.map(r => r.heroId));
  assert.equal(ids.size, 8);
  assert.equal(ids.has(0), false);
});

test('all nine heroines attack automatically at Lv.1 and Lv.4 Awakened Evolution and record damage & action state', () => {
  for (const lv of [1, 4]) {
    for (let id = 0; id < Battle.HEROES.length; id++) {
      const b = emptyField(id, 42);
      b.squad[0].weaponLv = lv;
      b.squad[0].x = 0; b.squad[0].y = 0;
      if (Battle.HEROES[id].weapon === 'scythe') b.hp = b.maxHp - 20;
      const t1 = b._spawn('knight', 95, 0);
      const t2 = b._spawn('knight', 155, 6);
      t1.speed = 0; t2.speed = 0;
      t1.hp = t1.maxHp = 5000;
      t2.hp = t2.maxHp = 5000;
      b.step(2.2);
      assert.ok(t1.hp < t1.maxHp, `hero ${id} Lv.${lv} should damage target`);
      assert.ok(b.squad[0].damage > 0, `hero ${id} Lv.${lv} should record personal damage`);
      assert.ok(b.squad[0].casts > 0, `hero ${id} Lv.${lv} should track casts for action callout`);
      if (Battle.HEROES[id].weapon === 'ice' && lv === 4) {
        assert.equal(b.squad[0].blades.length, 8, 'Awakened ice should summon 8 double-ring blades');
      }
      if (Battle.HEROES[id].weapon === 'scythe') {
        assert.ok(b.hp > b.maxHp - 20, 'scythe should heal squad on hit');
      }
    }
  }
});

test('side-by-side flank, forward vanguard spearhead, separation, leader switch lock, dash and watch relic work cleanly', () => {
  const b = emptyField(0, 7);
  b.relics.watch = 1;
  b.relics.boots = 1;
  for (let i = 1; i <= 4; i++) {
    b.squad.push({ ...b.squad[0], heroId: i, x: 0, y: 0, blades: [] });
  }
  b._updateLinks();

  // Default 'trail' (並走): allies flank beside the leader instead of trailing far behind
  b.step(1.2, 1, 0);
  const avgFlankDx = b.squad.slice(1).reduce((s, m) => s + (m.x - b.player.x), 0) / 4;
  assert.ok(avgFlankDx > -40, `side-by-side flank should stay alongside leader, not trail far behind (got ${avgFlankDx.toFixed(1)})`);

  assert.equal(b.setFormation('spread'), true);
  assert.equal(b.formation, 'spread');
  assert.ok(b.watchBuff >= 4);
  b._updateLinks();
  assert.equal(b.links.length, 5, 'spread formation closes the polygon tether loop');

  // Vanguard (突撃陣): allies surge AHEAD of the leader and stay cleanly separated on sharp turns
  assert.equal(b.cycleFormation(), true);
  assert.equal(b.formation, 'vanguard');
  b.step(1.2, 1, 0);
  const avgFrontDx = b.squad.slice(1).reduce((s, m) => s + (m.x - b.player.x), 0) / 4;
  assert.ok(avgFrontDx > 40, `vanguard spearhead must charge ahead of the leader (got ${avgFrontDx.toFixed(1)})`);
  b.step(1.2, -1, 0);
  for (let i = 0; i < b.squad.length; i++) {
    for (let j = i + 1; j < b.squad.length; j++) {
      const gap = Math.hypot(b.squad[i].x - b.squad[j].x, b.squad[i].y - b.squad[j].y);
      assert.ok(gap >= 48, `vanguard members ${i}-${j} should stay visibly separated (got ${gap.toFixed(1)})`);
    }
  }

  assert.equal(b.switchLeader(1), true);
  assert.equal(b.player.heroId, 1);
  assert.equal(b.switchLeader(0), false, 'switchLock prevents instant back-to-back swaps');
  b.step(1.3);
  assert.equal(b.switchLeader(0), true);
  assert.equal(b.player.heroId, 0);

  b.gems.push({ x: b.player.x + 210, y: b.player.y, type: 'xp', value: 2, pulled: false });
  assert.equal(b.dash(1, 0), true);
  assert.equal(b.gems[0].pulled, true);
  assert.ok(b.invuln >= 0.35);
  assert.equal(b.dash(1, 0), false);
  b.step(b.dashMax + 0.1);
  assert.equal(b.dashCooldown, 0);
  assert.equal(b.dash(1, 0), true);
});

test('3-chain rescue rolls back on hurt without losing broken chains and requires defeating the jailer', () => {
  const b = emptyField(0, 15);
  const r = b.rescues[0];
  b.player.x = r.x; b.player.y = r.y;

  for (let s = 0; s < 140 && r.chains < 1; s++) {
    if (b.state === 'choice') b.choose(0);
    b.step(0.1);
  }
  assert.equal(r.chains, 1);
  b.step(1.5);
  const beforeHurt = r.progress;
  assert.ok(beforeHurt > 1 / 3);
  b.invuln = 0;
  b._hurt(10);
  assert.ok(r.progress < beforeHurt, 'taking damage during rescue must knock progress back');
  assert.ok(r.progress >= 1 / 3 - 1e-6, 'broken chains must remain preserved');
  assert.ok(r.hurtUntil > b.time);

  b.enemies = [];
  for (let s = 0; s < 180 && !r.guard; s++) {
    if (b.state === 'choice') b.choose(0);
    b.hp = b.maxHp;
    b.step(0.1);
  }
  assert.ok(r.guard && r.guard.jailer, 'chain 2 must summon the jailer');
  r.guard.speed = 0; r.guard.shotTimer = 999;
  r.guard.x = r.x + 400; r.guard.y = r.y;
  r.progress = 0.9;
  b.step(2.0);
  assert.equal(r.done, false, 'rescue cannot finish while the jailer lives');
  assert.ok(r.progress <= 0.92 + 1e-6);

  r.guard.hp = 0;
  b.enemies = b.enemies.filter(e => e.hp > 0);
  for (let s = 0; s < 60 && !r.done; s++) {
    if (b.state === 'choice') b.choose(0);
    b.step(0.1);
  }
  assert.equal(r.done, true);
  assert.equal(b.squad.length, 2);
  assert.equal(b.squad[1].heroId, r.heroId);
  assert.ok(b.firstRescueTime > 0);
  assert.equal(b.canRescue, false, 'capacity stays 2 until Bell 1');
});

test('nine-bell schedule, blue bird escort, keys that need two people, 3 locks and 3-phase Noctis work cleanly', () => {
  const b = emptyField(0, 21);

  b.ticks = 60 * 60 - 1;
  b.step(dt);
  assert.equal(b.bell, 1);
  assert.equal(b.capacity, 3);

  b.ticks = 120 * 60 - 1;
  b.step(dt);
  assert.equal(b.bell, 2);
  assert.ok(b.escort, 'Bell 2 must start a blue bird escort');
  for (let n = 0; n < 3; n++) {
    b.player.x = b.escort.x; b.player.y = b.escort.y;
    b.step(dt);
  }
  assert.equal(b.songs, 1);
  assert.equal(b.escort, null);
  assert.equal(b.state, 'choice', 'collecting the 3rd bird note drops and opens a rare relic chest');
  assert.equal(b.choiceSource, 'chest');
  b.choose(0);

  b.ticks = 180 * 60 - 1;
  b.step(dt);
  assert.equal(b.bell, 3);
  assert.ok(b.guard, 'Bell 3 must spawn a key keeper');
  b._hit(b.guard, b.guard.maxHp * 3);
  assert.equal(b.keys, 1);
  assert.equal(b.canSeal, false, 'nobody can turn the lock alone');
  b.squad.push({ ...b.squad[0], heroId: 1, blades: [] });
  assert.equal(b.canSeal, true);

  b.keys = 3;
  for (const a of b.altars) {
    b.player.x = a.x; b.player.y = a.y;
    a.progress = 0.99;
    b.step(0.5);
    b.chests.length = 0;
  }
  assert.equal(b.altarsCleared, 3);
  assert.ok(b.boss, 'boss summoned after 3 altars');
  b.squad.length = 1;
  const boss = b.boss;
  boss.shotTimer = 999; boss.speed = 0;

  const fullHp = boss.hp;
  b._hit(boss, 500);
  assert.equal(boss.hp, fullHp, 'shield must block direct weapon hits');
  b.player.x = boss.x - 40; b.player.y = boss.y;
  b.dash(1, 0);
  b.step(0.12);
  assert.ok(boss.shield < 1, 'solo dash through Noctis must chip his barrier');

  for (let i = 1; i <= 4; i++) {
    b.squad.push({ ...b.squad[0], heroId: i, x: boss.x, y: boss.y, blades: [] });
  }
  b.setFormation('spread');
  b.player.x = boss.x - 135; b.player.y = boss.y;
  for (let s = 0; s < 120 && boss.shield > 0; s++) {
    if (b.state === 'choice') b.choose(0);
    b.hp = b.maxHp;
    b.step(0.1);
  }
  assert.equal(boss.shield, 0, 'spread enclosure must break Noctis barrier reliably');

  b._hit(boss, boss.maxHp * 3);
  assert.equal(boss.phase, 2);
  assert.equal(boss.shield, 1);
  assert.ok(b.events.includes('phase'));
  boss.shield = 0;
  b._hit(boss, boss.maxHp * 3);
  assert.equal(boss.phase, 3);
  assert.equal(boss.shield, 1);
  boss.shield = 0;
  b._hit(boss, boss.maxHp * 3);
  assert.equal(b.state, 'won');
});

test('level-up cards, relic chests, contract shrines, and manual Bond Burst work properly', () => {
  const b = emptyField(0, 9);
  b._openChoices('chest');
  assert.equal(b.state, 'choice');
  assert.equal(b.choices.length, 3);
  assert.equal(b.choose(0), true);
  assert.equal(b.state, 'playing');

  b.player.x = b.shrines[0].x; b.player.y = b.shrines[0].y;
  b.step(dt);
  assert.equal(b.state, 'shrine');
  const prevHp = b.hp;
  assert.equal(b.chooseShrine(0), true);
  assert.equal(b.state, 'playing');
  assert.ok(b.hp < prevHp && b.bloodBonus >= 0.14);

  b.player.x = b.shrines[1].x; b.player.y = b.shrines[1].y;
  b.step(dt);
  assert.equal(b.state, 'shrine');
  assert.equal(b.skipShrine(), true);
  assert.equal(b.state, 'playing');

  b.charge = 0.5;
  assert.equal(b.burst(), false);
  b.charge = 1;
  b._fire({ x: b.player.x + 200, y: b.player.y }, Math.PI, 150, 8, 'enemy');
  assert.equal(b.burst(), true);
  assert.equal(b.bursts, 1);
  assert.ok(b.overdrive >= 5);
  assert.equal(b.shots.filter(s => s.type === 'enemy').length, 0);
});

test('every heroine has a full profile, is an adult, and only says things that fit in the battle box', () => {
  assert.equal(Cast.length, Battle.HEROES.length);
  Cast.forEach((p, id) => {
    assert.equal(p.id, id);
    for (const key of ['age', 'race', 'height', 'likes', 'dislikes', 'tagline', 'awaken', 'boss', 'rise', 'lend']) {
      assert.ok(typeof p[key] === 'string' && p[key], `${Battle.HEROES[id].name}: ${key}`);
    }
    assert.ok(parseInt(p.age, 10) >= 20, `${Battle.HEROES[id].name} must be an adult`);
    assert.ok(p.face > 15 && p.face < 40, 'the cut-in needs to know where her face is');
    for (const line of [p.awaken, p.boss, p.rise, p.lend, Battle.HEROES[id].joinLine]) {
      assert.ok(line.length <= 40, `too long to read while fighting: ${line}`);
    }
  });
});

test('no Japanese character is cut in half in the pages, scripts and documents', () => {
  const root = path.join(__dirname, '..');
  const files = fs.globSync(['*.{html,md}', '{src,tools,tests}/*.{js,cjs,css}', 'docs/**/*.md'], { cwd: root });
  assert.ok(files.length >= 20);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (const file of files) {
    let text;
    assert.doesNotThrow(() => { text = decoder.decode(fs.readFileSync(path.join(root, file))); }, `broken UTF-8 in ${file}`);
    assert.ok(!text.includes('\u{FFFD}'), `replacement character in ${file}`);
  }
});

// GitHub Pages lets a browser keep files for ten minutes. A page from this version with scripts
// from the last one cannot start a battle.
test('every script and stylesheet is asked for under the version on the title screen', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const version = html.match(/class="version">Ver\. ([\d.]+)</)[1];
  const files = [...html.matchAll(/(?:href|src)="(src\/[^"]+)"/g)].map(m => m[1]);
  const [scripts, styles] = ['.js', '.css'].map(type => fs.readdirSync(path.join(__dirname, '..', 'src')).filter(f => f.endsWith(type)));
  assert.equal(files.length, scripts.length + styles.length, 'every file in src is on the page');
  for (const file of files) assert.ok(file.endsWith('?v=' + version), file);
});

test('bond ranks and awakenings reach the battle, for the leader and for whoever joins later', () => {
  const ranks = [3, 1, 1, 1, 1, 1, 1, 1, 1];
  const b = emptyField(0, 77);
  const plain = b.maxHp, joiner = b.rescues[0];
  ranks[joiner.heroId] = 5;
  b.applyBonds(ranks);
  assert.equal(b.maxHp, plain + 6);
  assert.equal(b.hp, b.maxHp);
  assert.ok(Math.abs(b.bloodBonus - 0.016) < 1e-9);

  const other = emptyField(0, 77);
  other.applyBonds([3, 1, 1, 1, 1, 1, 1, 1, 1]);
  for (const run of [b, other]) {
    const r = run.rescues[0];
    Object.assign(run.player, { x: r.x, y: r.y });
    Object.assign(r, { chains: 2, progress: 0.9999 });
    run.step(dt);
    assert.equal(run.squad.length, 2);
  }
  assert.equal(b.squad[1].heroId, joiner.heroId);
  assert.equal(b.maxHp, other.maxHp + 12, 'a rescued ally brings her own bond');

  b.squad[0].weaponLv = 3;
  b.choices = [{ kind: 'weapon', heroId: 0 }];
  b.state = 'choice';
  b.choose(0);
  assert.equal(b.squad[0].weaponLv, 4);
  assert.equal(b.lastAwaken, 0);
  assert.ok(b.events.includes('awaken'));
});

test('after the last blow only the closing effects go on, and the record stands still', () => {
  const b = emptyField(0, 8);
  b._summonBoss();
  const { boss } = b;
  for (let i = 0; i < 6; i++) b._spawn('bat', b.player.x + 60 * i, b.player.y + 200);
  b._fire({ x: b.player.x + 200, y: b.player.y }, Math.PI, 150, 8, 'enemy');
  b._effect('warning', b.player, 400, 0.2, { damage: 50 });
  Object.assign(boss, { phase: 3, shield: 0 });
  b._hit(boss, boss.maxHp * 3);
  assert.equal(b.state, 'won');
  const { time, kills, hp } = b;
  b.settle(dt);
  assert.deepEqual(b.enemies, [boss], 'the rest of the crowd vanishes with him');
  assert.equal(b.shots.length, 0);
  for (let i = 0; i < 40; i++) b.settle(dt);
  assert.equal(b.enemies.length, 0);
  assert.ok(b.effects.length > 0);
  for (let i = 0; i < 80; i++) b.settle(dt);
  assert.equal(b.effects.length, 0);
  assert.deepEqual([b.state, b.time, b.kills, b.hp], ['won', time, kills, hp]);
});

test('easy halves the damage, keeps a rescue going, and gets up again where normal play would end', () => {
  const hit = (easy, damage) => {
    const b = emptyField(0, 5);
    Object.assign(b, { easy, formation: 'spread', focus: b.rescues[0] });
    Object.assign(b.focus, { active: true, woken: true, progress: 0.3 });
    b._hurt(damage);
    return b;
  };
  const normal = hit(false, 40), easy = hit(true, 40);
  assert.equal(normal.maxHp - normal.hp, 40);
  assert.equal(easy.maxHp - easy.hp, 20);
  assert.ok(normal.focus.progress < 0.3 && normal.focus.hurtUntil > 0);
  assert.equal(easy.focus.progress, 0.3);
  assert.equal(easy.focus.hurtUntil, 0);
  assert.equal(hit(false, 9999).state, 'lost');

  const b = emptyField(0, 5);
  b.easy = true;
  const wolf = b._spawn('wolf', b.player.x + 60, b.player.y);
  b._fire({ x: b.player.x + 200, y: b.player.y }, Math.PI, 150, 8, 'enemy');
  b._effect('warning', b.player, 60, 1, { damage: 20 });
  for (let n = 1; n <= 3; n++) {
    b.invuln = 0;
    b._hurt(9999);
    assert.deepEqual([b.state, b.falls, b.hp], ['playing', n, Math.ceil(b.maxHp * Battle.EASY_RISE)]);
  }
  assert.ok(b.events.includes('rise') && !b.events.includes('lost'));
  assert.ok(Math.hypot(wolf.x - b.player.x, wolf.y - b.player.y) > 200, 'enemies are pushed back');
  b._hurt(9999);
  assert.equal(b.falls, 3, 'there is a moment to get away');
  b.step(dt);
  assert.equal(b.shots.filter(s => s.type === 'enemy').length, 0);
  assert.equal(b.effects.filter(f => f.type === 'warning').length, 0);
});

test('on easy, someone who never dodges still wins', () => {
  for (const [id, seed] of [[0, 11], [2, 12]]) {
    const run = runSimulation(id, seed, 'novice', true);
    assert.equal(run.state, 'won', `hero ${id} (seed ${seed}) got as far as ${run.time.toFixed(1)}s`);
  }
});

test('regular play clears the 9-bell course in 10 to 15 minutes while idle and novice play fail', () => {
  for (const [id, seed] of [[0, 11], [4, 12], [6, 11]]) {
    const run = runSimulation(id, seed, 'regular');
    assert.equal(run.state, 'won', `hero ${id} (seed ${seed}) should clear`);
    assert.ok(run.time >= 600 && run.time <= 900, `hero ${id} clear time ${run.time.toFixed(1)}s should be 10-15 min`);
    assert.equal(run.squad.length, 5);
    assert.equal(run.altarsCleared, 3);
    assert.equal(run.songs, 3);
  }
  const idle = runSimulation(0, 42, 'idle');
  assert.equal(idle.state, 'lost');
  assert.equal(idle.hp, 0);
  const novice = runSimulation(0, 11, 'novice');
  assert.equal(novice.state, 'lost');
  assert.equal(novice.hp, 0);
});
