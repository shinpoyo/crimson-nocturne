'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../src/data.js');
require('../src/battle.js');
require('../src/bonds.js');
require('../src/episodes.js');
require('../src/story.js');
require('../tools/controller.js');
const { Battle, Bonds, StoryData, TestPlayer } = globalThis;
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

function runSimulation(heroId, seed, style) {
  const b = new Battle(heroId, seed);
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
  assert.equal(b.partnerId, null);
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
  assert.equal(b.partnerId, r.heroId);
  assert.ok(b.firstRescueTime > 0);
  assert.equal(b.canRescue, false, 'capacity stays 2 until Bell 1');
});

test('nine-bell schedule, blue bird escort, bell keeper keys, 3 altars and 3-phase Noctis work cleanly', () => {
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
  assert.ok(b.guard, 'Bell 3 must spawn a Bell Keeper');
  b._hit(b.guard, b.guard.maxHp * 3);
  assert.equal(b.keys, 1);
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

test('Bonds covers all 36 unique heroine pairs symmetrically', () => {
  const keys = new Set();
  for (let a = 0; a < Battle.HEROES.length; a++) {
    for (let b = a + 1; b < Battle.HEROES.length; b++) {
      const ab = Bonds.get(a, b);
      assert.deepEqual(ab, Bonds.get(b, a));
      assert.equal(ab.lines.length, 2);
      keys.add(ab.key);
    }
  }
  assert.equal(keys.size, 36);
});

test('StoryData keeps protagonist in focus with zero ally CG on rescue, clear 6-chapter plot, 27 bond episodes and 3 endings', () => {
  assert.equal(StoryData.PROFILES.length, 9);
  let epCount = 0;
  for (let id = 0; id < 9; id++) {
    const h = Battle.HEROES[id];
    const p = StoryData.PROFILES[id];
    assert.ok(h.attackTag, `hero ${id} has attackTag`);
    assert.ok(p.bio.length > 20 && p.prologueBeat && p.prologueResolve && p.rescueLead.length === 2 && p.rescueJoin && p.altar1Line && p.altar2Line && p.dawn && p.keepsake);
    const eps = StoryData.BOND_EPISODES[id];
    assert.equal(eps.length, 3);
    for (let k = 0; k < 3; k++) {
      epCount++;
      const sc = StoryData.buildBondScene(id, k);
      assert.ok(sc && sc.title && sc.lines.some(l => l.choice && l.choice.length >= 2));
      if (k === 0) assert.ok(sc.lines.some(l => l.cg === `memory-${id}`), `Ep.1 of hero ${id} shows memory CG`);
    }
  }
  assert.equal(epCount, 27);
  assert.equal(StoryData.MAIN_CHAPTERS.length, 6);
  assert.deepEqual(Object.keys(StoryData.ENDINGS), ['release', 'answer', 'duet']);

  const pro = StoryData.buildPrologue(0);
  assert.equal(pro.left, 0);
  assert.equal(pro.right, null);
  assert.ok(pro.lines.some(l => l.cg === 'memory-0'));
  assert.ok(pro.lines.some(l => l.choice && l.choice.length === 3));

  // Rescue scenes must NEVER display an ally flashback CG and must open with the chosen protagonist speaking!
  for (const first of [true, false]) {
    const res = StoryData.buildRescue(0, 2, first);
    assert.equal(res.lines[0].speaker, 0, 'chosen protagonist leads the rescue conversation');
    assert.equal(res.lines.some(l => !!l.cg), false, 'rescue conversation must not interrupt with an ally CG');
    assert.equal(res.lines.some(l => l.choice && l.choice.length === 2), first);
  }

  const alt1 = StoryData.buildAltarStory(1, 0, 2, 1, 'hand');
  assert.ok(alt1.lines.some(l => l.cg === 'rita'));
  assert.ok(alt1.lines.some(l => l.speaker === 0 && l.text === StoryData.PROFILES[0].altar1Line));

  const bossSc = StoryData.buildBossScene(0, 2, [0, 2, 5], 3, 'hand');
  assert.ok(bossSc.lines.some(l => l.cg === 'noctis'));
  assert.ok(bossSc.lines.some(l => l.choice && l.choice.length === 3), '3 songs unlock the 3rd duet choice');

  for (const decision of ['release', 'answer', 'duet']) {
    const epi = StoryData.buildEpilogue(0, 2, [0, 2, 5, 3, 4], 3, decision, 'hand', 'bond');
    assert.equal(epi.title, StoryData.ENDINGS[decision]);
    assert.ok(epi.lines.some(l => l.cg === 'dawn'));
  }

  const b = emptyField(0, 77);
  const baseHp = b.maxHp;
  b.applyStoryBonus([3, 1, 1, 1, 1, 1, 1, 1, 1], 'power');
  assert.equal(b.maxHp, baseHp + 6);
  assert.ok(b.charge >= 0.25);
  assert.ok(b.bloodBonus >= 0.08);

  b.player.x = Battle.ZONES[1].x; b.player.y = Battle.ZONES[1].y;
  b.step(dt);
  assert.ok(b.events.includes('zone'));
  assert.equal(b.lastZoneEntered, Battle.ZONES[1].id);

  b.squad[0].weaponLv = 3;
  b.choices = [{ kind: 'weapon', heroId: 0 }];
  b.state = 'choice';
  b.choose(0);
  assert.equal(b.squad[0].weaponLv, 4);
  assert.equal(b.lastAwaken, 0);
  assert.ok(b.events.includes('awaken'));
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
