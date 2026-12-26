// Deterministic test player shared by the headless simulation and the browser walkthrough.
// Only issues the same movement, dodge, formation and skill inputs as a human player.
(() => {
  const { Battle } = globalThis;
  const dist = (a,b) => Math.hypot(a.x - b.x, a.y - b.y);
  const angle = (a,b) => Math.atan2(b.y - a.y, b.x - a.x);
  function nearest(origin, list) {
    let best = null, d = Infinity;
    for (const item of list) {
      const dd = dist(origin, item);
      if (dd < d) { d = dd; best = item; }
    }
    return best;
  }

  function cardPriority(c, b, style) {
    if (style === 'novice') return 1;
    if (c.kind === 'weapon') return c.rarity === 'legend' ? 10 : 7;
    const weights = { aegis: 8, chalice: b.hp < b.maxHp * 0.6 ? 9 : 6, rose: 6.5, grimoire: 6,
      baton: 6, rosary: 5, spindle: 4, boots: 4, compass: b.relics.compass ? 2 : 7.5, watch: 4, foxbell: 5, frostcrown: 3 };
    return weights[c.relicId] || 1;
  }

  function goalFor(b, style) {
    const p = b.player;
    if (b.focus) return b.focus;
    const chest = nearest(p, b.chests);
    if (chest && dist(chest,p) < 430) return chest;
    if (b.boss) return b.boss;
    const guard = b.guard;
    if (guard) return guard;
    if (b.canSeal) return nearest(p,b.altars.filter(a => !a.done));
    if (b.canRescue) return nearest(p,b.rescues.filter(r => !r.done));
    if (style !== 'novice' && b.escort) return b.escort;
    if (b.hp < b.maxHp * 0.50) {
      const shrine = nearest(p,b.shrines.filter(s => !s.used));
      if (shrine) return shrine;
    }
    if (chest) return chest;
    const item = nearest(p,b.gems.filter(g => !g.pulled && (g.type !== 'xp' || dist(p,g) < 475)));
    if (item) return item;
    const urn = nearest(p, b.braziers);
    if (urn && dist(urn,p) < 860) return urn;
    return null;
  }

  function play(b, style) {
    if (style === 'idle') return [0,0];
    const p = b.player;
    const goal = goalFor(b, style);
    let move = b.time * 0.92;
    let speed = 1;
    if (b.charge >= 1 && (!b.boss?.shield || b.hp < 45)) b.burst();
    const team = b.squad.length > 1;
    if (goal) {
      const d = dist(goal,p);
      move = angle(p,goal);
      const circle = goal.progress != null;
      if (circle || goal.keeper || goal === b.boss) {
        const shield = goal === b.boss && goal.shield > 0;
        const radius = circle ? goal.r * 0.64 : shield ? 131 : 148;
        const form = (circle || shield) && team ? 'spread' : circle ? 'trail' : 'vanguard';
        if (style !== 'novice' || shield) b.setFormation(form);
        if (d < radius * 1.65) {
          move = angle(goal,p) + Math.PI / 2 + Math.max(-1.3,Math.min(1.3,(d - radius) / 65));
          speed = style === 'novice' && circle ? 0.25 : circle ? 0.82 : 1;
        }
        if (shield && !team && d < 150) b.dash(goal.x-p.x,goal.y-p.y);
      } else if (style !== 'novice') {
        b.setFormation(team ? 'vanguard' : 'trail');
      }
    }
    let dx = Math.cos(move) * speed, dy = Math.sin(move) * speed;
    if (style === 'novice' || style === 'circles') return [dx,dy];
    let urgent = false;
    const avoid = (x, y, k) => {
      const d = Math.max(1, Math.hypot(p.x-x,p.y-y));
      dx += (p.x-x)/d*k;
      dy += (p.y-y)/d*k;
    };
    for (const f of b.effects) {
      if (f.type === 'warning' && f.life < 0.78 && dist(p,f) < f.r+44) {
        avoid(f.x,f.y,2.5);
        if (dist(p,f) < f.r+22 && f.life < 0.24) urgent = true;
      }
    }
    for (const s of b.shots) {
      if (s.type !== 'enemy' || dist(s,p) > 84) continue;
      if ((s.x-p.x)*s.vx+(s.y-p.y)*s.vy > 0) continue;
      avoid(s.x+s.vx*0.12,s.y+s.vy*0.12,1.75);
      if (dist(p,s) < 46) urgent = true;
    }
    for (const e of b.enemies) {
      if (!e.hp || dist(e,p) > e.r + 69) continue;
      avoid(e.x,e.y,1.8);
      if (dist(e,p) < e.r+28) urgent = true;
    }
    if (Math.abs(p.x) > Battle.WORLD.x-120) dx -= 1.7*Math.sign(p.x);
    if (Math.abs(p.y) > Battle.WORLD.y-120) dy -= 1.7*Math.sign(p.y);
    if (style !== 'casual' && urgent && !b.dashCooldown && !b.invuln) b.dash(dx,dy);
    return [dx,dy];
  }

  function chooseUpgrade(b,style) {
    const priorities = b.choices.map(c => cardPriority(c, b, style));
    return priorities.indexOf(Math.max(...priorities));
  }

  function shrineChoice(b,style) {
    return b.hp / b.maxHp < 0.60 || style === 'novice' ? 2 : 0;
  }

  globalThis.TestPlayer = { play, chooseUpgrade, shrineChoice };
})();
