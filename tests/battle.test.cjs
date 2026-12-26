'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const scripts = ['data', 'battle', 'bonds', 'script', 'cast', ...Array.from({ length: 9 }, (_, i) => 'route-' + i),
  'finale', 'episodes', 'episodes-2', 'episodes-3', 'story'];
for (const name of scripts) require(`../src/${name}.js`);
require('../tools/controller.js');
const { Battle, Bonds, Script, StoryData, TestPlayer } = globalThis;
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

// Every line a player can reach, including the replies behind each choice.
const flatten = lines => lines.flatMap(l => l.choice ? l.choice.flatMap(c => flatten(c.reply)) : [l]);
const voices = new Set([null, 'boss', 'rita', 'bird', 'letter', 'notebook', 'note', 'invite', 'scribble']);

function checkScene(scene, name) {
  assert.ok(scene && scene.lines.length > 5 && scene.title && scene.chapter, name);
  for (const line of flatten(scene.lines)) {
    assert.ok(line.text && line.text.length <= 88, `${name}: too long for the phone text box: ${line.text}`);
    assert.ok(voices.has(line.speaker) || Battle.HEROES[line.speaker], `${name}: unknown speaker ${line.speaker}`);
    assert.doesNotMatch(line.text, /undefined|[{}＋＞]|^(絵|音|場所|人)：/, name);
    if (line.speaker === null && !line.name) assert.doesNotMatch(line.text, /^[^「」『』、。]{1,6}「/, `${name}: unregistered name`);
  }
}

test('each of the nine stories reads through with every partner, and stays on its chosen protagonist', () => {
  const titles = new Set();
  for (let a = 0; a < 9; a++) {
    const p = StoryData.PROFILES[a];
    assert.ok(p.title && p.blurb && p.bio && p.awaken && p.boss && p.phase.length === 2 && p.rise && p.lend, `profile ${a}`);
    assert.deepEqual(Object.keys(p.zones).sort(), Battle.ZONES.map(z => z.id).sort());
    titles.add(p.title);

    const prologue = StoryData.buildPrologue(a);
    checkScene(prologue, `prologue ${a}`);
    assert.equal(prologue.left, a);
    assert.deepEqual(prologue.lines.find(l => l.choice).choice.map(c => c.perk), ['hp', 'power', 'bond']);

    for (let b = 0; b < 9; b++) {
      if (b === a) continue;
      const pair = `${a} with ${b}`;
      for (const first of [true, false]) {
        const meet = StoryData.buildRescue(a, b, first);
        checkScene(meet, 'meeting ' + pair);
        assert.equal(flatten(meet.lines).some(l => l.cg), false, 'a meeting never cuts away to the ally');
        assert.equal(meet.left, a);
        assert.equal(meet.lines.some(l => l.choice), first);
      }
      const one = StoryData.buildAltarStory(1, a, b), two = StoryData.buildAltarStory(2, a, b);
      checkScene(one, 'lock 1 ' + pair);
      checkScene(two, 'lock 2 ' + pair);
      assert.ok(one.lines.some(l => l.cg === 'memory-' + a), 'the first lock tells what the protagonist has been hiding');
      const boss = StoryData.buildBossScene(a, b, [a, b], 3);
      checkScene(boss, 'boss ' + pair);
      assert.ok(boss.lines.some(l => l.cg === 'noctis'));
    }

    const options = songs => StoryData.buildBossScene(a, (a + 1) % 9, [a, (a + 1) % 9], songs).lines
      .filter(l => l.choice).flatMap(l => l.choice.map(c => c.flag)).filter(Boolean);
    assert.deepEqual(options(3), ['release', 'answer', 'duet']);
    assert.deepEqual(options(2), ['release', 'answer'], 'the bird has to be caught three times for the third ending');
    for (const ending of Object.keys(StoryData.ENDINGS)) {
      const epilogue = StoryData.buildEpilogue(a, (a + 1) % 9, [a, (a + 1) % 9], ending);
      checkScene(epilogue, `epilogue ${a} ${ending}`);
      assert.equal(epilogue.ending, ending);
      assert.ok(epilogue.lines.some(l => l.cg === 'dawn'));
    }
    for (let n = 0; n < 3; n++) {
      const bird = StoryData.buildSong(a, n);
      assert.ok(bird.lines.some(l => l.speaker === 'bird'), `bird ${a}-${n}`);
    }
  }
  assert.equal(titles.size, 9);
  // Reading back without a recorded partner must still give a whole scene.
  checkScene(StoryData.buildBossScene(0, null, [], 0), 'boss without a partner');
});

test('Rita visits nine people on her last day, and nine deliveries open the final chapter', () => {
  assert.deepEqual(StoryData.VISITS.map(v => v.hero).sort(), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const minutes = StoryData.VISITS.map(v => v.time.split(':').reduce((h, m) => h * 60 + Number(m), 0));
  assert.deepEqual(minutes, minutes.toSorted((a, b) => a - b), 'her day runs from morning to evening');
  assert.equal(StoryData.FINALE.chapters.length, 5);
  StoryData.FINALE.chapters.forEach((_, n) => checkScene(StoryData.buildFinale(n), 'finale ' + n));
  assert.equal(StoryData.buildFinale(5), null);
});

test('27 bond episodes keep their guests and only the later two follow the ending', () => {
  for (let id = 0; id < 9; id++) {
    const episodes = StoryData.BOND_EPISODES[id];
    assert.deepEqual(episodes.map(e => [e.ep, e.rank, e.after]), [[1, 1, false], [2, 2, true], [3, 3, true]]);
    episodes.forEach((ep, n) => {
      const scene = StoryData.buildBondScene(id, n);
      checkScene(scene, `bond ${id}-${n}`);
      assert.ok(scene.setting && scene.lines.some(l => l.choice?.length >= 2));
      if (ep.guest !== null) assert.ok(flatten(scene.lines).some(l => l.speaker === ep.guest), `guest of ${id}-${n}`);
    });
  }
});

test('no Japanese character is cut in half in the pages, scripts and documents', () => {
  const root = path.join(__dirname, '..');
  const files = fs.globSync(['*.{html,md}', '{src,tools,tests}/*.{js,cjs,css}', 'docs/**/*.md'], { cwd: root });
  assert.ok(files.length > 30);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (const file of files) {
    let text;
    assert.doesNotThrow(() => { text = decoder.decode(fs.readFileSync(path.join(root, file))); }, `broken UTF-8 in ${file}`);
    assert.ok(!text.includes('\u{FFFD}'), `replacement character in ${file}`);
  }
});

test('the script format reads narration, voices, staging, choices and inserted lines', () => {
  const lines = Script.parse(`場所：食堂
音：bell
しずかだった。
コハク「{A}、{B}、見て！」
人：ミミ
町の人「おはよう」
絵：dawn
＋extra
＞ 笑う　｜　最大HP ＋20 #hp
　リゼ「ふふ」
　＋extra
＞ だまる #answer
　…………
絵：なし
リタの字「合格！」
手帳「きまり／一、ひとりでのぼらない」`, { a: 0, b: 1, slots: { extra: 'ロゼ「晴れ！」' } });
  assert.deepEqual(lines[0], { speaker: null, text: 'しずかだった。', sound: 'bell', place: '食堂' });
  assert.equal(lines[1].text, 'リゼっち、ロゼっち、見て！', 'names follow the speaker');
  assert.deepEqual([lines[2].name, lines[2].right], ['町の人', 4]);
  assert.deepEqual([lines[3].speaker, lines[3].cg], [1, 'dawn']);
  const [smile, silent] = lines[4].choice;
  assert.deepEqual([smile.label, smile.perk, smile.reply.map(l => l.text)], ['笑う　｜　最大HP ＋20', 'hp', ['ふふ', '晴れ！']]);
  assert.deepEqual([silent.label, silent.flag, silent.reply.length], ['だまる', 'answer', 1]);
  assert.deepEqual([lines[5].speaker, lines[5].cg], ['scribble', undefined]);
  assert.equal(lines[6].text, 'きまり\n一、ひとりでのぼらない', 'a slash breaks the line on written paper');
});

test('bond ranks, story perks, zones and awakenings reach the battle', () => {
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

test('on easy, someone who never dodges still reaches the morning', () => {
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
