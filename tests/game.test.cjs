'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('@playwright/test');
const { installPilot, nextStop } = require('./pilot.cjs');

const root = path.resolve(__dirname, '..');
const index = pathToFileURL(path.join(root, process.env.GAME_HTML || 'index.html')).href;
let browser;
before(async () => { browser = await chromium.launch({ channel: 'chrome' }); });
after(async () => { await browser?.close(); });

const action = (page, name) => page.locator(`button[data-action="${name}"]:visible`).first();
const screen = (page, name) => page.locator(`#game[data-screen="${name}"]`).waitFor();
const dialog = (page, name) => page.locator(`#dialog[data-view="${name}"]`).waitFor();
const unblocked = page => page.locator('#overlay').waitFor({ state: 'hidden' });
const shot = (page, name) => page.screenshot({
  path: path.join(root, '.work', `${name}.png`), animations: 'disabled'
});

async function openGame(t, mobile = false, save = null) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 810 },
    hasTouch: mobile, isMobile: mobile
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('requestfailed', req => {
    if (req.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(req.url());
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, [], 'uncaught script errors or missing resources');
  });
  page.setDefaultTimeout(8000);
  if (save) {
    // Only the first load is seeded, so a reload shows what the game itself has stored.
    await page.addInitScript(([key, value]) => {
      if (!localStorage.getItem('nocturne-v6')) localStorage.setItem(key, value);
    }, [save.key, JSON.stringify(save.data)]);
  }
  await page.goto(index);
  await screen(page, 'title');
  return page;
}

async function observeRuns(page) {
  return page.evaluateHandle(() => {
    const runs = { count: 0, current: null };
    const step = Battle.prototype.step;
    Battle.prototype.step = function (...args) {
      if (runs.current !== this) {
        runs.current = this;
        runs.count++;
      }
      return step.apply(this, args);
    };
    return runs;
  });
}

async function deploy(page, heroId = 0) {
  await action(page, 'heroes').click();
  await screen(page, 'heroes');
  const cast = page.locator('#cast .hero');
  assert.equal(await cast.count(), 9);
  await cast.nth(heroId).click();
  await action(page, 'start').click();
  await screen(page, 'battle');
}

test('a fresh save opens only Lize, the character book keeps the others closed, and settings are remembered', async t => {
  const page = await openGame(t);
  await shot(page, 'title');

  await action(page, 'gallery').click();
  await screen(page, 'gallery');
  assert.equal(await page.locator('.gal-thumb').count(), 9);
  assert.equal(await page.locator('.gal-thumb.locked').count(), 8, '8 heroines start locked');
  assert.match(await page.locator('.gal-quote').innerText(), /リゼ\s*薔薇館の吸血鬼/);
  assert.equal(await page.locator('.gal-tags span').count(), 3);
  assert.equal(await page.locator('.gal-tiers li').count(), 4);
  assert.match(await page.locator('.gal-tiers .awake').innerText(), /薔薇の大剣・満開/);
  assert.equal(await page.locator('.gal-picture').isDisabled(), true, 'illustrations open with the bond');
  await shot(page, 'gallery');

  await page.locator('.gal-thumb').nth(3).click();
  assert.equal(await page.locator('.gal-portrait.locked').isVisible(), true);
  assert.equal(await page.locator('.gal-tags').count(), 0, 'a locked heroine only shows how she fights');
  assert.match(await page.locator('.gal-weapon').innerText(), /雷の剣/);
  await action(page, 'gallery-back').click();
  await screen(page, 'title');

  for (const view of ['help', 'records', 'options']) {
    await action(page, view).click();
    await dialog(page, view);
    if (view === 'records') {
      assert.equal(await page.locator('.record').count(), 9);
      assert.match(await page.locator('#dialog .metrics').innerText(), /主人公\s*1 \/ 9[\s\S]*イラスト\s*0 \/ 9/);
    }
    if (view === 'options') {
      await page.locator('#dialog [name=autoBurst]').check();
      await page.locator('#dialog [name=fxLevel]').selectOption('2');
    }
    await action(page, 'close').click();
    await unblocked(page);
  }
  await page.reload();
  await action(page, 'options').click();
  assert.equal(await page.locator('#dialog [name=autoBurst]').isChecked(), true);
  assert.equal(await page.locator('#dialog [name=fxLevel]').inputValue(), '2');
  await action(page, 'close').click();
});

test('locked heroines cannot leave, the start button goes straight into battle, and the map, formations and retry work', async t => {
  const page = await openGame(t);
  const runs = await observeRuns(page);

  await action(page, 'heroes').click();
  await screen(page, 'heroes');
  assert.equal(await page.locator('#cast .hero.locked').count(), 8, 'only Lize starts unlocked');
  assert.match(await page.locator('.estimate').innerText(), /1 \/ 9人/);
  assert.match(await page.locator('.departure-note').innerText(), /ノクティスを倒そう/, 'the goal is on the way out');
  assert.match(await page.locator('#ability .attack-tag').innerText(), /斬撃/);
  await shot(page, 'pick');

  // Clicking a locked heroine previews her lock state & disables departure
  await page.locator('#cast .hero').nth(3).click();
  assert.equal(await page.locator('#heroes [data-action=start]').isDisabled(), true);
  assert.equal(await page.locator('.showcase-lock').isVisible(), true);
  await shot(page, 'pick-locked');

  await page.locator('#cast .hero').nth(0).click();
  assert.equal(await page.locator('#heroes [data-action=start]').isDisabled(), false);
  await page.locator('#kit [data-action=demo][data-id="4"]').click();
  assert.match(await page.locator('#ability strong').innerText(), /薔薇の大剣・満開/);
  await page.locator('#kit [data-action=demo][data-id="1"]').click();

  await action(page, 'start').click();
  await screen(page, 'battle');
  await page.waitForFunction(r => r.count === 1 && r.current.time > 0, runs, { timeout: 2000 });
  assert.equal(await page.locator('#overlay').isHidden(), true, 'nothing stands between the button and the fight');
  assert.equal(await runs.evaluate(r => r.current.squad.length), 1);

  // Field Map highlights locked allies with '未解放' pins
  await page.keyboard.press('KeyM');
  await dialog(page, 'map');
  assert.equal(await page.locator('.world-map .pin.ally.new-unlock').count(), 8);
  await shot(page, 'map');
  const targetId = Number(await page.locator('.world-map .pin.ally').first().getAttribute('data-id'));
  await page.locator('.world-map .pin.ally').first().click();
  await unblocked(page);
  assert.equal(await runs.evaluate(r => r.current.trackId), targetId);

  await page.keyboard.press('KeyE');
  assert.equal(await runs.evaluate(r => r.current.formation), 'spread');
  await page.keyboard.press('KeyR');
  assert.equal(await runs.evaluate(r => r.current.formation), 'vanguard');
  await page.keyboard.press('KeyQ');
  assert.equal(await runs.evaluate(r => r.current.formation), 'trail');
  await page.keyboard.press('Space');
  await page.waitForFunction(r => r.current.dashCooldown > 0, runs);

  await page.keyboard.press('Escape');
  await dialog(page, 'pause');
  assert.equal(await page.locator('#dialog .contributor').count(), 1);
  await action(page, 'retry').click();
  await unblocked(page);
  await page.waitForFunction(r => r.count === 2, runs);
  await action(page, 'pause').click();
  await action(page, 'title').click();
  await screen(page, 'title');
});

test('a rescue never stops the fight, Noctis makes an entrance, and the win unlocks heroines and illustrations', async t => {
  const page = await openGame(t);
  const runs = await observeRuns(page);
  await deploy(page, 0);
  await page.waitForFunction(r => r.count === 1, runs);

  // Finish a rescue: a banner, a new ally, and the clock keeps running.
  const rescue = n => runs.evaluate(({ current: b }, n) => {
    b.nextXp = Infinity; // level-up cards would interrupt the checks below
    b.bell = Math.max(b.bell, n);
    const r = b.rescues[n];
    b.player.x = r.x; b.player.y = r.y;
    r.chains = 2; r.progress = 0.99;
    return r.heroId;
  }, n);
  const firstId = await rescue(0);
  await page.locator('#rescue-banner.show').waitFor();
  assert.match(await page.locator('#rescue-banner').innerText(), /仲間になった[\s\S]*主人公に選べます/);
  assert.equal(await page.locator('#overlay').isHidden(), true, 'joining does not interrupt the fight');
  assert.equal(await runs.evaluate(r => r.current.squad[1].heroId), firstId);
  await rescue(1);
  await page.waitForFunction(r => r.current.squad.length === 3, runs);

  // Let squad fight in front/beside leader in Vanguard & Flank to visually inspect action badges
  await runs.evaluate(({ current: b }) => {
    b.setFormation('vanguard');
    b.player.angle = 0;
    for (let i = 0; i < 6; i++) b._spawn('bat', b.player.x + 180 + i * 25, b.player.y + (i - 2.5) * 45);
    b.step(0.9, 1, 0);
  });
  await shot(page, 'battle-squad-action');

  // Leader switch + Card choice + Shrine
  await page.keyboard.press('Tab');
  assert.equal(await runs.evaluate(r => r.current.player.heroId), firstId);
  await runs.evaluate(({ current: b }) => { b._openChoices('chest'); });
  await dialog(page, 'choice');
  await page.keyboard.press('1');
  await unblocked(page);
  await runs.evaluate(({ current: b }) => {
    b.player.x = b.shrines[0].x; b.player.y = b.shrines[0].y;
  });
  await dialog(page, 'shrine');
  await page.keyboard.press('3');
  await unblocked(page);

  // Noctis arrives with a cut-in and a word from the leader, and the fight goes on.
  await page.waitForFunction(() => !document.querySelector('#rescue-banner').classList.contains('show'));
  await runs.evaluate(({ current: b }) => { b.invuln = 60; b._summonBoss(); });
  await page.waitForFunction(() => document.querySelector('#finisher.active[data-kind=boss]'));
  assert.match(await page.locator('#finisher span').innerText(), /ボス登場\s*ノクティス/);
  assert.equal(await page.locator('#chatter p').innerText(), await page.evaluate(id => Cast[id].boss, firstId));
  await page.locator('#boss').waitFor();
  assert.equal(await page.locator('#overlay').isHidden(), true);
  await page.waitForFunction(() => !document.querySelector('#finisher.active'));
  await shot(page, 'boss');

  // The last blow is shown before the results.
  const last = await runs.evaluate(({ current: b }) => {
    b.boss.phase = 3;
    b.boss.shield = 0;
    b._hit(b.boss, b.boss.maxHp * 3);
    return b.time;
  });
  assert.equal(await page.locator('#overlay').isHidden(), true);
  await dialog(page, 'won');
  assert.equal(await runs.evaluate(r => r.current.time), last, 'the record stops at the last blow');
  assert.match(await page.locator('#heading').innerText(), /ボスを倒した！/);
  const notes = await page.locator('#dialog .unlock-note').allInnerTexts();
  assert.match(notes[0], /主人公に選べる/);
  assert.match(notes[1], /イラストが、図鑑で見られます/);
  assert.match(await page.locator('#dialog .rank-up-note').innerText(), /絆が深まった/);
  assert.equal(await page.locator('#dialog .contributor').count(), 3);
  await shot(page, 'won');

  // The new illustration opens in the character book, and the rescued heroine can lead.
  await page.locator('#dialog button[data-action=gallery]').click();
  await screen(page, 'gallery');
  assert.equal(await page.locator('.gal-thumb.locked').count(), 6);
  await page.locator('.gal-thumb').nth(firstId).click();
  assert.equal(await page.locator('.gal-portrait.locked').count(), 0);
  assert.match(await page.locator('.gal-bond-head').innerText(), /Lv\.2/);
  await page.locator('.gal-picture').click();
  await dialog(page, 'picture');
  await page.waitForFunction(() => {
    const img = document.querySelector('#dialog .picture');
    return img.complete && img.naturalWidth > 1000;
  });
  const fits = await page.locator('#dialog').evaluate(d => [d.scrollHeight <= d.clientHeight, d.scrollWidth <= d.clientWidth]);
  assert.deepEqual(fits, [true, true], 'the whole illustration is visible at once');
  await shot(page, 'picture');
  await page.keyboard.press('Escape');
  await unblocked(page);
  await action(page, 'gallery-back').click();
  await action(page, 'heroes').click();
  await screen(page, 'heroes');
  assert.equal(await page.locator('#cast .hero.locked').count(), 6, '3 of 9 heroines unlocked after rescuing 2');
  await page.locator('#cast .hero').nth(firstId).click();
  assert.equal(await page.locator('#heroes [data-action=start]').isDisabled(), false, 'newly unlocked heroine can deploy');
});

test('portrait mobile (390x844) supports gradual unlock UI, map, touch controls and keeps relics clear of instructions', async t => {
  const page = await openGame(t, true);
  const runs = await observeRuns(page);

  await action(page, 'heroes').tap();
  await screen(page, 'heroes');
  assert.equal(await page.locator('#cast .hero.locked').count(), 8);
  await shot(page, 'mobile-pick');
  const pick = await page.evaluate(() => {
    const r = s => document.querySelector(s).getBoundingClientRect();
    return { note: r('.departure-note'), mode: r('.mode'), start: r('#heroes [data-action=start]') };
  });
  assert.ok(pick.mode.top >= pick.note.bottom && pick.mode.bottom <= pick.start.top, 'the difficulty sits between the goal and the way out');
  assert.ok(pick.mode.left >= 0 && pick.mode.right <= 390 && pick.start.right <= 390 && pick.start.bottom <= 844);
  assert.deepEqual(await page.evaluate(() => {
    const game = document.querySelector('#game');
    document.querySelector('.backdrop').style.transition = 'none'; // the blurred backdrop is larger than the stage
    game.scrollTo(99, 99);
    return [game.scrollLeft, game.scrollTop, document.scrollingElement.scrollLeft, document.scrollingElement.scrollTop];
  }), [0, 0, 0, 0], 'nothing can push the stage out of place');
  await action(page, 'profile').tap();
  await screen(page, 'gallery');
  const book = await page.evaluate(() => {
    const detail = document.querySelector('.gal-detail');
    detail.scrollTop = detail.scrollHeight;
    const r = s => document.querySelector(s).getBoundingClientRect();
    return { portrait: r('.gal-portrait'), picture: r('.gal-picture'), wide: document.documentElement.scrollWidth };
  });
  assert.equal(book.wide, 390);
  assert.ok(book.picture.top > book.portrait.bottom && book.picture.bottom <= 844 && book.picture.right <= 390, 'the illustration can be reached by scrolling');
  await shot(page, 'mobile-gallery');
  await action(page, 'gallery-back').tap();
  await screen(page, 'heroes');
  await action(page, 'start').tap();
  await screen(page, 'battle');
  await page.waitForFunction(r => r.count === 1, runs);

  const startX = await runs.evaluate(r => r.current.player.x);
  const session = await page.context().newCDPSession(page);
  const touch = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', [{ x: 100, y: 520 }]);
  await touch('touchMove', [{ x: 185, y: 520 }]);
  await page.waitForFunction(({ r, x }) => r.current?.player.x > x + 10, { r: runs, x: startX });
  await touch('touchEnd', []);
  await page.waitForFunction(r => !r.current.player.moving, runs);
  await page.locator('#formations button[data-mode="spread"]').tap();
  await page.waitForFunction(r => r.current.formation === 'spread', runs);
  await action(page, 'dash').tap();
  await page.waitForFunction(r => r.current.dashCooldown > 0, runs);

  await page.locator('#open-map').tap();
  await dialog(page, 'map');
  await shot(page, 'mobile-map');
  await action(page, 'resume').tap();
  await unblocked(page);

  await runs.evaluate(({ current: b }) => {
    for (const r of Battle.RELICS) b.relics[r.id] = r.max;
    const target = b.rescues[0];
    b.player.x = target.x; b.player.y = target.y;
  });
  await page.waitForFunction(() => document.querySelectorAll('#relics .power').length === 12);
  await page.locator('#instructions').waitFor({ state: 'visible' });
  await shot(page, 'mobile-hud-relics');
  const boxes = await page.evaluate(() => {
    const r = id => document.getElementById(id).getBoundingClientRect();
    return { inst: r('instructions'), tactics: r('tactics'), skills: r('skills'), mapKbd: getComputedStyle(document.querySelector('#open-map kbd')).display };
  });
  assert.equal(boxes.mapKbd, 'none', 'mobile minimap button should hide keyboard hint');
  assert.ok(boxes.inst.bottom <= boxes.tactics.top - 4,
    `#instructions (bottom ${boxes.inst.bottom}) must stay above #tactics (top ${boxes.tactics.top}) even with 12 relics`);
  assert.ok(boxes.inst.bottom <= boxes.skills.top - 4,
    `#instructions (bottom ${boxes.inst.bottom}) must stay above #skills (top ${boxes.skills.top})`);
});

test('easy can be chosen before leaving, after a defeat or in the settings, and falling down is not the end', async t => {
  const page = await openGame(t, false, { key: 'nocturne-v6', data: { calm: true, mute: true } });
  const runs = await observeRuns(page);
  const fall = () => runs.evaluate(({ current: b }) => { b.invuln = 0; b._hurt(9999); });
  const mode = i => page.locator('.mode button').nth(i);

  await action(page, 'heroes').click();
  assert.equal(await mode(0).getAttribute('aria-pressed'), 'true', 'a new save starts at the usual difficulty');
  await action(page, 'start').click();
  await page.waitForFunction(r => r.count === 1 && !r.current.easy, runs);
  await fall();
  await dialog(page, 'lost');
  await shot(page, 'lost');
  await action(page, 'retry-easy').click();
  await unblocked(page);
  await page.waitForFunction(r => r.count === 2 && r.current.easy, runs);

  await fall();
  await page.waitForFunction(() => document.querySelector('#notice').textContent.includes('立ち上がった'));
  assert.equal(await runs.evaluate(r => r.current.state), 'playing');
  assert.match(await page.locator('#chatter p').innerText(), /ころんでいないわ/, 'she has something to say about it');
  await shot(page, 'easy-rise');

  // The setting also works in the middle of a run.
  await action(page, 'pause').click();
  await action(page, 'options').click();
  const setting = page.locator('#dialog [name=easy]');
  assert.equal(await setting.inputValue(), '1');
  await setting.selectOption('0');
  assert.equal(await runs.evaluate(r => r.current.easy), false);
  await setting.selectOption('1');
  assert.equal(await runs.evaluate(r => r.current.easy), true);

  await page.reload();
  await action(page, 'heroes').click();
  assert.equal(await mode(1).getAttribute('aria-pressed'), 'true', 'the choice is remembered');
  await mode(0).click();
  assert.deepEqual([await mode(0).getAttribute('aria-pressed'), await mode(1).getAttribute('aria-pressed')], ['true', 'false']);
  await mode(1).click();
  await action(page, 'start').click();
  await screen(page, 'battle');
});

test('one whole run, played with ordinary inputs, only ever stops for cards, shrines and the result', async t => {
  const page = await openGame(t, false, { key: 'nocturne-v6', data: { mute: true, calm: true } });
  await installPilot(page, 11);
  await action(page, 'heroes').click();
  await action(page, 'start').click();
  await screen(page, 'battle');
  const kinds = new Set();
  let stop;
  for (let i = 0; i < 160; i++) {
    stop = await nextStop(page, 1000);
    kinds.add(stop.kind);
    if (stop.index == null) break;
    await page.keyboard.press(String(stop.index + 1));
  }
  assert.equal(stop.kind, 'won');
  assert.ok(stop.t >= 540 && stop.t <= 900, `the run took ${stop.t} seconds`);
  for (const kind of kinds) assert.ok(['choice', 'shrine', 'won'].includes(kind), `stopped by ${kind}`);
  const events = await page.evaluate(() => pilot.log.flatMap(e => e.slice(1)));
  for (const [event, times] of [['rescue', 4], ['seal', 3], ['boss', 1], ['phase', 2], ['won', 1]]) {
    assert.equal(events.filter(e => e === event).length, times, event);
  }
  assert.equal(await page.locator('#dialog .contributor').count(), 5);
});

test('a save from version 5 keeps heroines, records and bonds', async t => {
  const old = {
    music: 20, unlockedHeroes: [0, 3], lead: 3, runs: 6, clears: 2,
    records: Array.from({ length: 9 }, (_, i) => ({ plays: i === 3 ? 4 : 0, wins: i === 3 ? 2 : 0, best: 321, time: 700 })),
    bondExp: [0, 0, 0, 100, 0, 0, 0, 0, 0], bonds: { '0-3': { wins: 1, time: 700 } },
    readEpisodes: { 'bond-3-1': true }, unlockedChapters: { prologue: true, epilogue: true },
    chapterCasts: { epilogue: { hero: 3, partner: 0, team: [3, 0] } }, endings: { answer: { hero: 3, partner: 0, team: [3, 0] } }, rescued: { 0: 3 }
  };
  const page = await openGame(t, false, { key: 'nocturne-v5', data: old });
  await action(page, 'heroes').click();
  assert.equal(await page.locator('#cast .hero.locked').count(), 7);
  assert.match(await page.locator('#formation .member').innerText(), /アリシア/);
  await action(page, 'profile').click();
  assert.match(await page.locator('.gal-bond-head').innerText(), /Lv\.3/);
  assert.equal(await page.locator('.gal-picture').isEnabled(), true, 'the bond she already has opens her illustration');
  await action(page, 'gallery-back').click();
  await action(page, 'title').click();
  await action(page, 'records').click();
  assert.match(await page.locator('#dialog .metrics').innerText(), /主人公\s*2 \/ 9\s*出撃\s*6\s*勝利\s*2/);
  assert.match(await page.locator('.record').nth(3).innerText(), /321[\s\S]*11:40/);
});

test('a save from the story version plays on, and what it remembered of the story is left as it was', async t => {
  const cast = { partner: 1, songs: 3, team: [0, 1], decision: 'duet' };
  const story = {
    routes: { 0: { chapters: { epilogue: cast }, met: { 1: true }, endings: { duet: cast }, songs: 3 } },
    finale: 2, readEpisodes: { 'bond-0-1': true }, bonds: { '0-1': { wins: 1, time: 700 } }, storyEvents: false
  };
  const page = await openGame(t, false, { key: 'nocturne-v6', data: { ...story, unlockedHeroes: [0, 1], lead: 1, runs: 3, clears: 1, bondExp: [90, 20, 0, 0, 0, 0, 0, 0, 0] } });
  await action(page, 'heroes').click();
  assert.match(await page.locator('#formation .member').innerText(), /ロゼ/);
  await page.locator('#cast .hero').nth(0).click();
  assert.match(await page.locator('#formation .rank-pill').innerText(), /Lv\.3/);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('nocturne-v6')));
  assert.equal(stored.lead, 0, 'the save has been written by this version');
  for (const key of Object.keys(story)) assert.deepEqual(stored[key], story[key], key);
});
