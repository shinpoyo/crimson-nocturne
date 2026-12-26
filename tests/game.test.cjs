'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('@playwright/test');

const root = path.resolve(__dirname, '..');
const index = pathToFileURL(path.join(root, process.env.GAME_HTML || 'index.html')).href;
let browser;
before(async () => { browser = await chromium.launch({ channel: 'chrome' }); });
after(async () => { await browser?.close(); });

const action = (page, name) => page.locator(`button[data-action="${name}"]:visible`).first();
const screen = (page, name) => page.locator(`#game[data-screen="${name}"]`).waitFor();
const dialog = (page, name) => page.locator(`#dialog[data-view="${name}"]`).waitFor();
const unblocked = page => page.locator('#overlay').waitFor({ state: 'hidden' });
const vnVisible = page => page.locator('#vn').waitFor({ state: 'visible' });
const vnHidden = page => page.locator('#vn').waitFor({ state: 'hidden' });
const shot = (page, name) => page.screenshot({
  path: path.join(root, '.work', `${name}.png`), animations: 'disabled'
});

async function openGame(t, mobile = false) {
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

async function deploySolo(page, heroId = 0, skipPrologue = true) {
  await action(page, 'heroes').click();
  await screen(page, 'heroes');
  const cast = page.locator('#cast .hero');
  assert.equal(await cast.count(), 9);
  await cast.nth(heroId).click();
  await action(page, 'start').click();
  await vnVisible(page);
  if (skipPrologue) {
    await page.locator('#vn [data-vn=skip]').click();
    await vnHidden(page);
    await screen(page, 'battle');
  }
}

test('fresh save locks 8 heroines in departure & gallery, plays Lize Ep.1 with CG/log/auto, persists options', async t => {
  const page = await openGame(t);
  await shot(page, 'title');

  // Gallery: Lize (#0) starts unlocked, Alicia (#3) starts locked until rescued in battle
  await action(page, 'gallery').click();
  await screen(page, 'gallery');
  assert.equal(await page.locator('.gal-thumb.locked').count(), 8, '8 heroines start locked');
  await page.locator('.gal-thumb').nth(3).click();
  assert.equal(await page.locator('.gal-portrait.locked').isVisible(), true);
  assert.equal(await page.locator('.gal-ep').first().isDisabled(), true, 'locked heroine episodes must stay disabled');

  // Switch back to Lize (#0) and play Ep.1 with memory CG, log modal, auto toggle and choice
  await page.locator('.gal-thumb').nth(0).click();
  await shot(page, 'gallery');
  await page.locator('.gal-ep').first().click();
  await vnVisible(page);
  await page.locator('#vn .vn-box').click();
  assert.equal(await page.locator('#vn .vn-cg').isVisible(), true, 'Ep.1 should display Lize memory CG');
  await shot(page, 'vn-bond');
  await page.locator('#vn [data-vn=log]').click();
  await page.locator('#vn .vn-history').waitFor({ state: 'visible' });
  await page.locator('#vn [data-vn=back]').click();
  await page.locator('#vn .vn-history').waitFor({ state: 'hidden' });
  await page.locator('#vn [data-vn=auto]').click();
  assert.equal(await page.locator('#vn [data-vn=auto]').getAttribute('aria-pressed'), 'true');
  await page.locator('#vn [data-vn=auto]').click();

  for (let i = 0; i < 16; i++) {
    if (await page.locator('#vn .vn-choices button').first().isVisible()) {
      await page.locator('#vn .vn-choices button').first().click();
      break;
    }
    await page.locator('#vn .vn-box').click();
  }
  await page.locator('#vn [data-vn=skip]').click();
  await vnHidden(page);
  assert.match(await page.locator('.gal-ep').first().innerText(), /既読/);

  await page.locator('.gal-tabs button[data-tab="story"]').click();
  assert.equal(await page.locator('.gal-chapter').count(), 6);
  assert.equal(await page.locator('.ending-entry').count(), 3);
  await page.locator('.gal-tabs button[data-tab="pairs"]').click();
  assert.equal(await page.locator('.gal-pair').count(), 36);
  await action(page, 'gallery-back').click();
  await screen(page, 'title');

  for (const view of ['help', 'records', 'options']) {
    await action(page, view).click();
    await dialog(page, view);
    if (view === 'records') {
      assert.equal(await page.locator('.record').count(), 9);
      assert.match(await page.locator('#dialog .metrics').innerText(), /1 \/ 9/);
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

test('departure locks unrescued heroines, prologue grants perk, field map marks locked allies, formations & retry work', async t => {
  const page = await openGame(t);
  const runs = await observeRuns(page);

  await action(page, 'heroes').click();
  await screen(page, 'heroes');
  assert.equal(await page.locator('#cast .hero.locked').count(), 8, 'only Lize starts unlocked');
  assert.match(await page.locator('.departure-note').innerText(), /解放済み 1 \/ 9人/);
  assert.match(await page.locator('#ability .attack-tag').innerText(), /斬撃/);
  await shot(page, 'pick-v5');

  // Clicking a locked heroine previews her lock state & disables departure
  await page.locator('#cast .hero').nth(3).click();
  assert.equal(await page.locator('#heroes [data-action=start]').isDisabled(), true);
  assert.equal(await page.locator('.showcase-lock').isVisible(), true);
  await shot(page, 'pick-locked');

  // Switch back to Lize, test demo toggle, launch Prologue
  await page.locator('#cast .hero').nth(0).click();
  assert.equal(await page.locator('#heroes [data-action=start]').isDisabled(), false);
  await page.locator('#kit [data-action=demo][data-id="4"]').click();
  assert.match(await page.locator('#ability strong').innerText(), /紅月・真紅波/);
  await page.locator('#kit [data-action=demo][data-id="1"]').click();

  await action(page, 'start').click();
  await vnVisible(page);
  await page.locator('#vn .vn-box').click();
  await shot(page, 'vn-prologue');

  for (let i = 0; i < 20; i++) {
    if (await page.locator('#vn .vn-choices button').nth(1).isVisible()) {
      await page.locator('#vn .vn-choices button').nth(1).click();
      break;
    }
    await page.locator('#vn .vn-box').click();
  }
  await page.locator('#vn [data-vn=skip]').click();
  await vnHidden(page);
  await screen(page, 'battle');
  await page.waitForFunction(r => r.count === 1, runs);
  assert.equal(await runs.evaluate(r => r.current.squad.length), 1);
  assert.ok(await runs.evaluate(r => r.current.charge >= 0.24));

  // Field Map highlights locked allies with '未解放' pins
  await page.keyboard.press('KeyM');
  await dialog(page, 'map');
  assert.equal(await page.locator('.world-map .pin.ally.new-unlock').count(), 8);
  await shot(page, 'map-v5');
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

test('rescuing allies keeps protagonist focus without ally CG, permanently unlocks them, and clears Noctis into Dawn', async t => {
  const page = await openGame(t);
  const runs = await observeRuns(page);
  await deploySolo(page, 0, true);
  await page.waitForFunction(r => r.count === 1, runs);

  // First rescue: protagonist speaks first, NO ally flashback CG, unlocks rescued heroine!
  const firstId = await runs.evaluate(({ current: b }) => {
    const r = b.rescues[0];
    b.player.x = r.x; b.player.y = r.y;
    r.chains = 2; r.progress = 0.99;
    return r.heroId;
  });
  await vnVisible(page);
  await page.locator('#vn .vn-box').click();
  assert.equal(await page.locator('#vn .vn-cg').isVisible(), false, 'rescue must NOT show ally flashback CG');
  assert.equal(await page.locator('#vn .vn-name').innerText(), 'リゼ', 'protagonist must lead rescue dialogue');
  await shot(page, 'vn-rescue-focus');
  for (let i = 0; i < 12; i++) {
    if (await page.locator('#vn .vn-choices button').nth(1).isVisible()) {
      await page.locator('#vn .vn-choices button').nth(1).click();
      break;
    }
    await page.locator('#vn .vn-box').click();
  }
  await page.locator('#vn [data-vn=skip]').click();
  await vnHidden(page);
  assert.equal(await runs.evaluate(r => r.current.squad.length), 2);
  assert.equal(await runs.evaluate(r => r.current.partnerId), firstId);

  // Unlock 2nd rescue slot, rescue another ally, capture live squad side-by-side action screenshot
  await runs.evaluate(({ current: b }) => {
    b.bell = 1;
    const r = b.rescues[1];
    b.player.x = r.x; b.player.y = r.y;
    r.chains = 2; r.progress = 0.99;
  });
  await vnVisible(page);
  assert.equal(await page.locator('#vn .vn-cg').isVisible(), false, 'subsequent rescue must also have NO ally CG');
  await page.locator('#vn [data-vn=skip]').click();
  await vnHidden(page);
  assert.equal(await runs.evaluate(r => r.current.squad.length), 3);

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

  // Noctis CG confrontation with duet ending
  await runs.evaluate(({ current: b }) => { b.songs = 3; b._summonBoss(); });
  await vnVisible(page);
  await page.locator('#vn .vn-box').click();
  const noctisLoaded = await page.evaluate(() => {
    const img = document.querySelector('#vn .vn-cg img');
    return img && !document.querySelector('#vn .vn-cg').hidden && img.complete && img.naturalWidth > 100;
  });
  assert.equal(noctisLoaded, true, 'Noctis full illustration CG must render');
  for (let i = 0; i < 20; i++) {
    if (await page.locator('#vn .vn-choices button').count() === 3) {
      await page.locator('#vn .vn-choices button').nth(2).click();
      break;
    }
    await page.locator('#vn .vn-box').click();
  }
  await page.locator('#vn [data-vn=skip]').click();
  await vnHidden(page);
  await page.locator('#boss').waitFor();

  // Defeat Noctis -> Dawn Epilogue -> Victory Dialog shows unlock banner + Bond Rank UP + breakdown
  await runs.evaluate(({ current: b }) => {
    b.boss.phase = 3;
    b.boss.shield = 0;
    b._hit(b.boss, b.boss.maxHp * 3);
  });
  await vnVisible(page);
  await page.locator('#vn [data-vn=skip]').click();
  await vnHidden(page);
  await dialog(page, 'won');
  assert.match(await page.locator('#dialog .unlock-note').innerText(), /主人公解放/);
  assert.match(await page.locator('#dialog .rank-up-note').innerText(), /絆ランクUP/);
  assert.equal(await page.locator('#dialog .contributor').count(), 3);
  await shot(page, 'won');

  // Verify newly rescued heroine is now unlocked in Gallery & playable on Departure screen!
  await page.locator('#dialog button[data-action=gallery]').click();
  await screen(page, 'gallery');
  await page.locator('.gal-thumb').nth(firstId).click();
  assert.equal(await page.locator('.gal-portrait.locked').count(), 0, 'rescued heroine is now unlocked in gallery');
  assert.equal(await page.locator('.gal-ep').first().isDisabled(), false, 'Ep.1 unlocked for rescued heroine');
  await page.locator('.gal-tabs button[data-tab="story"]').click();
  assert.equal(await page.locator('.ending-entry[data-ending="duet"]').isDisabled(), false, 'duet ending unlocked');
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
  await action(page, 'start').tap();
  await vnVisible(page);
  await shot(page, 'mobile-vn');
  await page.locator('#vn [data-vn=skip]').tap();
  await vnHidden(page);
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
