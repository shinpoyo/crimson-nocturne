'use strict';

const path = require('node:path');

// Accelerate only the clock between interactions. The engine receives movement and
// ordinary skill inputs. Menus and story scenes still run in the real page.
async function installPilot(page, seed = 11, style = 'regular') {
  await page.addScriptTag({path:path.join(__dirname, '..', 'tools', 'controller.js')});
  await page.evaluate(({seed,style}) => {
    const Original = Battle;
    const pilot = globalThis.pilot = { battle: null, finish: 0, active: false, log: [], style };
    globalThis.Battle = class extends Original {
      constructor(id) {
        super(id, seed);
        pilot.battle = this;
      }
      step() {
        if (!pilot.active) return;
        const dt = style === 'casual' ? .32 : .15;
        for (let i=0; i < 240 && this.state === 'playing'; i++) {
          const [dx,dy] = TestPlayer.play(this,style);
          super.step(dt,dx,dy);
          if (this.events.some(e=>['rescue','seal','boss','phase','break','burst','bird','key','jailer','bell','song'].includes(e))) break;
          if (this.time >= pilot.finish) break;
        }
        if (this.time >= pilot.finish || this.state !== 'playing' ||
            this.events.some(e => ['rescue','seal','boss','lost','won'].includes(e))) pilot.active = false;
        if (this.events.length) pilot.log.push([this.time,...this.events]);
        Renderer.resetCamera(this);
      }
    };
  }, {seed,style});
}

async function nextStop(page, until = 940) {
  return page.evaluate(async until => {
    const root = document.getElementById('overlay'), panel = document.getElementById('dialog');
    const step = () => new Promise(resolve => requestAnimationFrame(resolve));
    await step();
    if (!pilot.battle) throw Error('Start the game before running the pilot');
    let b = pilot.battle;
    for (let i=0; i<1200; i++) {
      if (VN.active) return {kind:'story', chapter:document.querySelector('.vn-chapter').textContent, t:b.time};
      if (!root.hidden) {
        const kind = panel.dataset.view;
        const index = kind === 'choice' ? TestPlayer.chooseUpgrade(b,pilot.style)
          : kind === 'shrine' ? TestPlayer.shrineChoice(b,pilot.style) : null;
        return {kind,index,t:b.time};
      }
      if (b.time >= until) return {kind:'stop',t:b.time};
      pilot.finish = until;
      pilot.active = true;
      await step();
    }
    throw Error('Game did not reach the next checkpoint, time=' + b.time);
  }, until);
}

// Read a scene page by page, the way a player does, and return every page that was shown.
async function readScene(page, pick=0, visit=null) {
  const lines = [];
  for (let i=0; i<200; i++) {
    const state = await page.evaluate(() => {
      if (!VN.active) return null;
      const el = s=>document.querySelector('#vn '+s);
      if (el('.vn-unread')) VN.advance(); // finish typing the page first
      return {
        chapter:el('.vn-chapter').textContent, title:el('.vn-title').textContent,
        voice:document.getElementById('vn').dataset.voice,
        speaker:el('.vn-name').textContent, text:el('.vn-text').textContent,
        cg:el('.vn-cg').hidden ? '' : el('.vn-cg').dataset.cg,
        choices:[...el('.vn-choices').children].map(b=>b.innerText)
      };
    });
    if (!state) return lines;
    lines.push(state);
    await visit?.(state,i);
    if (state.choices.length) {
      if (!state.choices[pick]) throw Error('Choice missing in '+state.title);
      await page.keyboard.press(String(pick+1));
    } else await page.keyboard.press('Space');
  }
  throw Error('Scene did not end');
}

module.exports = { installPilot, nextStop, readScene };
