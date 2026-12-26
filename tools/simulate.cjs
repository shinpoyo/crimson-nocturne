'use strict';
// Exercise the exact fixed-step game with ordinary inputs. No direct edits to HP,
// positions, spawn times, rescue progress, or equipment. Time excludes dialogues.
require('../src/data.js');
require('../src/battle.js');
require('./controller.js');
const { Battle, TestPlayer } = globalThis;

function simulate(heroId, seed, style = 'regular', onEvent = () => {}, easy = false) {
  const b = new Battle(heroId, seed);
  b.easy = easy;
  const step = style === 'expert' ? 0.05 : style === 'casual' ? 0.32 : style === 'novice' ? 0.2 : 0.15;
  while (b.time < 1050 && b.state !== 'lost' && b.state !== 'won') {
    if (b.state === 'choice') {
      b.choose(TestPlayer.chooseUpgrade(b,style));
    } else if (b.state === 'shrine') {
      b.chooseShrine(TestPlayer.shrineChoice(b,style));
    } else {
      const [x,y] = TestPlayer.play(b,style);
      b.step(step,x,y);
    }
    if (b.events.length) onEvent(b,b.events.splice(0));
  }
  return b;
}

function result(b) {
  const t = v => Math.round(v * 10) / 10;
  return {
    hero: Battle.HEROES[b.heroId].name, seed:b.seed, result:b.state, seconds:t(b.time),
    squad: b.squad.map(m => m.heroId).join(''), first: t(b.firstRescueTime),
    lv:b.level, kills:b.kills, hp:Math.ceil(b.hp), max:b.maxHp, hits:b.hitsTaken, falls:b.falls, altars:b.altarsCleared,
    birds:b.songs, burst:b.bursts, boss:b.boss ? t(b.time - b.bossStarted) : 0
  };
}

if (require.main === module) {
  // node tools/simulate.cjs casual all 11 2 easy
  const [style = 'regular', id = 'all', seed = '11', count = '1', mode = 'normal'] = process.argv.slice(2);
  const ids = id === 'all' ? Battle.HEROES.map(h=>h.id) : id.split(',').map(Number);
  const runs = [];
  for (let i=0; i < Number(count); i++) {
    for (const hero of ids) {
      const b = simulate(hero, Number(seed)+i, style, (b, events) => {
        if (ids.length === 1 && Number(count) === 1) {
          const notes = events.filter(e => ['rise','rescue','jailer','levelup','hurt','seal','key','boss','break','phase','bell','rescueStart','altarStart','song','lost'].includes(e));
          if (notes.length) console.log(b.time.toFixed(1), notes.join(' '), b.hp+'/'+b.maxHp, b.level, b.kills, b.squad.map(m => m.weaponLv).join(''), b.boss?.hp || '');
        }
      }, mode === 'easy');
      runs.push(result(b));
      if (ids.length === 1 && Number(count) === 1) console.log(b.relics,b.squad.map(m => [m.heroId,m.damage,m.kills]),b.healing,b.damageTaken);
    }
  }
  console.table(runs);
}

module.exports = {simulate, result};
