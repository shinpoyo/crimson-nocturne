(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const canvas = document.getElementById('field');
  let ctx = canvas.getContext('2d', { alpha: false });
  let previewing = false, fxLevel = 1;
  const bloom = document.getElementById('petals'), menu = bloom.getContext('2d');
  const sprite = {};
  function load(key, url) {
    const img = new Image();
    img.src = assetPath('assets/' + url);
    sprite[key] = img;
  }
  for (const id of Battle.HEROES.keys()) load(id, `actors/${id}.png`);
  load('boss', 'actors/noctis.webp');
  for (const type of ['bat', 'ghost', 'wolf', 'knight']) load(type, `actors/${type}.png`);
  for (let i = 0; i < 4; i++) load('prop' + i, `prop-${i}.webp`);
  load('floor', 'court.webp');

  let width = 1280, height = 720, scale = 1, dpr = 1, viewW = 640, viewH = 360, vignette;
  let camX = 0, camY = 0, camInit = false;

  const noise = n => { const v = Math.sin(n) * 41112.751; return v - Math.floor(v); };

  // Deterministic static scenery distributed across all 5 zones & estate border
  const decor = [];
  (function seedDecor() {
    const W = Battle.WORLD;
    // Zone ring landmarks
    for (const [zi, z] of Battle.ZONES.entries()) {
      const count = zi === 0 ? 10 : 8;
      const rad = zi === 0 ? 390 : 420;
      for (let i = 0; i < count; i++) {
        const a = i * TAU / count + zi * 0.4;
        const x = z.x + Math.cos(a) * rad, y = z.y + Math.sin(a) * rad;
        const kind = zi === 3 ? (i % 2 ? 1 : 2) : zi === 2 ? (i % 2 ? 3 : 0) : (i % 2 ? 2 : 0);
        decor.push({ x, y, kind, h: kind === 0 ? 114 : kind === 1 ? 76 : kind === 2 ? 78 : 58, side: i % 2 ? 1 : -1 });
      }
    }
    // Scattered atmospheric props in open fields
    for (let i = 0; i < 64; i++) {
      const x = (noise(i * 13 + 7) * 2 - 1) * (W.x - 140);
      const y = (noise(i * 29 + 19) * 2 - 1) * (W.y - 140);
      if (Math.hypot(x, y) < 260) continue;
      const kind = i % 4;
      decor.push({ x, y, kind, h: kind === 0 ? 102 : kind === 1 ? 70 : kind === 2 ? 74 : 54, side: i % 2 ? 1 : -1 });
    }
    // Estate boundary colonnade pillars & lanterns
    for (let x = -W.x; x <= W.x; x += 260) {
      decor.push({ x, y: -W.y - 18, kind: 0, h: 120, side: 1 });
      decor.push({ x, y: W.y + 18, kind: 0, h: 120, side: -1 });
    }
    for (let y = -W.y + 220; y <= W.y - 220; y += 260) {
      decor.push({ x: -W.x - 18, y, kind: 2, h: 82, side: 1 });
      decor.push({ x: W.x + 18, y, kind: 2, h: 82, side: -1 });
    }
  })();

  function resize() {
    width = innerWidth;
    height = innerHeight;
    dpr = Math.min(2, devicePixelRatio || 1, 2200 / Math.max(width, height));
    for (const el of [canvas, bloom]) {
      el.width = Math.round(width * dpr);
      el.height = Math.round(height * dpr);
    }
    menu.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    const radius = Math.hypot(width, height) / 2;
    vignette = ctx.createRadialGradient(width / 2, height / 2, radius * .32, width / 2, height / 2, radius);
    vignette.addColorStop(0, '#06071a00');
    vignette.addColorStop(.82, '#04051936');
    vignette.addColorStop(1, '#030318a6');
    scale = Math.max(0.68, Math.min(1.12, Math.min(width / 1180, height / 680)));
    if (height > width) scale = Math.max(0.56, Math.min(0.82, width / 560));
    viewW = width / (2 * scale);
    viewH = height / (2 * scale);
  }

  const motes = Array.from({ length: 58 }, () => ({
    x: Math.random(), y: Math.random(), k: Math.random(), a: Math.random() * TAU
  }));
  function petals(t, calm) {
    menu.clearRect(0, 0, width, height);
    if (calm) return;
    motes.forEach(({ x, y, k, a }, i) => {
      const px = ((x + 10 - t * (.007 + k * .009)) % 1 + 1) % 1 * (width + 80) - 40;
      const py = ((y + t * (.011 + k * .022)) % 1) * (height + 60) - 30 + 18 * Math.cos(a + t);
      menu.save();
      menu.translate(px, py);
      menu.globalAlpha = (.38 + .24 * Math.cos(a + t)) * (px > width * .56 && py < height * .5 ? .37 : 1);
      if (i < 15) {
        menu.rotate(a + t * (.65 + .5 * k));
        const z = (.35 + k * .75) * Math.min(width, height) / 850;
        menu.scale(z, z * Math.cos(t * 1.3 + a));
        const color = menu.createLinearGradient(-7, -4, 7, 3);
        color.addColorStop(0, '#700026');
        color.addColorStop(.62, '#e6003a');
        color.addColorStop(1, '#ff7181');
        menu.fillStyle = color;
        menu.beginPath();
        menu.moveTo(-12, 2);
        menu.bezierCurveTo(-4, -8, 9, -10, 12, -1);
        menu.bezierCurveTo(4, 0, 1, 9, -12, 2);
        menu.fill();
      } else {
        menu.beginPath();
        menu.arc(0, 0, .45 + k * 1.4, 0, TAU);
        menu.shadowColor = '#f72337';
        menu.shadowBlur = 5;
        menu.fillStyle = '#ffb7a0';
        menu.fill();
      }
      menu.restore();
    });
  }

  function disc(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  function arc(x, y, r, color, w = 1, start = 0, end = TAU) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath(); ctx.arc(x, y, r, start, end); ctx.stroke();
  }
  function light(x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + '00');
    disc(x, y, r, g);
  }
  function poly(points, fill, stroke, w = 1) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    if (fill) { ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = w; ctx.stroke(); }
  }
  function image(type, x, y, h, facing = 1) {
    const img = sprite[type];
    if (!img?.naturalWidth) return;
    const w = h * img.naturalWidth / img.naturalHeight;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing, 1);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  function shade(x, y, r) {
    ctx.fillStyle = '#0303169c';
    ctx.beginPath(); ctx.ellipse(x, y, r, r * .34, 0, 0, TAU); ctx.fill();
  }
  function star(x, y, r, color) {
    const q = r * .22;
    poly([x, y - r, x + q, y - q, x + r * .73, y, x + q, y + q, x, y + r, x - q, y + q, x - r * .73, y, x - q, y - q], color);
  }
  function label(text, x, y, color, size = 16) {
    ctx.font = `800 ${size}px Shippori,"Yu Mincho",serif`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0a0718';
    ctx.fillStyle = color;
    ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
  }
  function rune(x, y, r, angle, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    arc(0, 0, r, color, 1.6);
    arc(0, 0, r * .88, color, 1);
    for (let i = 0; i < 8; i++) {
      ctx.rotate(TAU / 8);
      poly([-r * .62, -r * .62, r * .62, -r * .62], null, color, .8);
      poly([0, -r * 1.09, r * .04, -r * .95, 0, -r * .8, -r * .04, -r * .95], color);
    }
    ctx.restore();
  }
  function meter(x, y, r, progress, active, color = '#ffd25f') {
    if (!progress && !active) return;
    const start = -TAU / 4, end = start + TAU * progress;
    arc(x, y, r, '#170d27cc', 7);
    arc(x, y, r, color, 5, start, end);
    arc(x, y, r, '#fff5cc', 2, start, end);
    star(x + Math.cos(end) * r, y + Math.sin(end) * r, 8, 'white');
  }

  function inView(x, y, pad = 160) {
    return previewing || Math.abs(x - camX) <= viewW + pad && Math.abs(y - camY) <= viewH + pad;
  }

  function drawGround(t) {
    const W = Battle.WORLD;
    const tile = 780;
    const minX = Math.floor((camX - viewW - 60) / tile);
    const maxX = Math.ceil((camX + viewW + 60) / tile);
    const minY = Math.floor((camY - viewH - 60) / tile);
    const maxY = Math.ceil((camY + viewH + 60) / tile);
    ctx.fillStyle = '#12152b';
    ctx.fillRect(camX - viewW - 40, camY - viewH - 40, (viewW + 40) * 2, (viewH + 40) * 2);

    if (sprite.floor.naturalWidth) {
      for (let i = minX; i <= maxX; i++) {
        for (let j = minY; j <= maxY; j++) {
          ctx.save();
          ctx.translate(i * tile, j * tile);
          ctx.scale(i % 2 ? -1 : 1, j % 2 ? -1 : 1);
          ctx.drawImage(sprite.floor, -tile / 2 - 1, -tile / 2 - 1, tile + 2, tile + 2);
          ctx.restore();
        }
      }
    }
    ctx.fillStyle = '#07051b50';
    ctx.fillRect(camX - viewW - 40, camY - viewH - 40, (viewW + 40) * 2, (viewH + 40) * 2);

    // Subtle distinct zone ambient washes & engraved stone plazas
    for (const z of Battle.ZONES) {
      if (!inView(z.x, z.y, z.r + 120)) continue;
      light(z.x, z.y, z.r, z.tint);
      ctx.save();
      ctx.translate(z.x, z.y);
      arc(0, 0, z.id === 'cathedral' ? 280 : 210, z.accent + '2c', 2);
      arc(0, 0, z.id === 'cathedral' ? 260 : 192, z.accent + '1e', 1);
      rune(0, 0, z.id === 'cathedral' ? 185 : 135, z.id === 'observatory' ? t * 0.05 : 0.25, z.accent + '28');
      ctx.restore();
    }

    // Estate outer gothic stone border
    ctx.strokeStyle = '#c8945caa';
    ctx.lineWidth = 6;
    ctx.strokeRect(-W.x, -W.y, W.x * 2, W.y * 2);
    ctx.strokeStyle = '#ffe2a677';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-W.x + 10, -W.y + 10, W.x * 2 - 20, W.y * 2 - 20);

    // Visible static props & warm lantern light
    for (const d of decor) {
      if (!inView(d.x, d.y, 160)) continue;
      shade(d.x, d.y + d.h * .38, d.h * .38);
      image('prop' + d.kind, d.x, d.y, d.h, d.side);
      if (d.kind === 2) {
        light(d.x, d.y + 8, 98 + Math.sin(t * 4 + d.x) * 5, '#ff8e3e36');
      }
    }
  }

  function drawBrazier(b, t) {
    if (!inView(b.x, b.y, 80)) return;
    shade(b.x, b.y + 14, 20);
    if (b.kind === 'crystal') {
      const pulse = 1 + Math.sin(t * 5 + b.id) * 0.08;
      light(b.x, b.y, 52 * pulse, '#ff3c7a60');
      poly([b.x, b.y - 24, b.x + 13, b.y - 4, b.x + 8, b.y + 14, b.x - 8, b.y + 14, b.x - 13, b.y - 4], '#e82967', '#ffd6e6', 1.6);
      poly([b.x, b.y - 24, b.x + 4, b.y - 2, b.x - 6, b.y + 12, b.x - 13, b.y - 4], '#ff8fb5');
    } else {
      light(b.x, b.y - 6, 56, '#ff9c3b55');
      poly([b.x - 12, b.y + 12, b.x - 8, b.y - 4, b.x + 8, b.y - 4, b.x + 12, b.y + 12], '#4b3b57', '#d9ae77', 1.5);
      const flick = Math.sin(t * 14 + b.id) * 3;
      poly([b.x - 8, b.y - 4, b.x + flick * 0.5, b.y - 24 - flick, b.x + 8, b.y - 4], '#ff7a2e');
      poly([b.x - 4, b.y - 5, b.x, b.y - 16 - flick * 0.5, b.x + 4, b.y - 5], '#fff0a8');
    }
    if (b.flash > 0) light(b.x, b.y, 34, '#ffffffaa');
  }

  function drawAltar(a, t, b) {
    if (!inView(a.x, a.y, 160)) return;
    ctx.save();
    ctx.translate(a.x, a.y);
    if (a.done) {
      disc(0, 0, 38, '#100c22aa');
      arc(0, 0, 38, '#e3ca8a88', 2);
      poly([-14, 0, -4, 10, 16, -11], null, '#ffebb8', 4);
      ctx.restore();
      return;
    }
    if (!b.canSeal) {
      rune(0, 0, 46, -.2, '#a496aeb0');
      disc(0, 0, 29, '#160d23cd');
      arc(0, -6, 9, '#b692a5', 3, Math.PI, TAU);
      ctx.fillStyle = '#b692a5'; ctx.fillRect(-13,-5,26,18);
      disc(0, 2, 3, '#301628');
      ctx.restore();
      label(b.keys > 0 ? '錠前・ふたりで開ける' : '錠前・鍵番の鍵', a.x, a.y + 66, '#ccb7c8', 14);
      return;
    }
    const pulse = 0.5 + 0.5 * Math.sin(t * 4 + a.id);
    light(0, 0, 128 + pulse * 14, a.active ? '#ff3a66aa' : '#cf1b4766');
    rune(0, 0, a.r, t * 0.13, a.active ? '#ffd6708a' : '#ff6b8d9e');
    arc(0, 0, a.r, '#ffc780', 2);
    const g = ctx.createRadialGradient(0, -10, 6, 0, 0, 48);
    g.addColorStop(0, '#ff4d72');
    g.addColorStop(.55, '#590826');
    g.addColorStop(1, '#10081f');
    disc(0, 0, 48, g);
    arc(0, 0, 48, '#ffd399', 2);
    // Crescent moon & rose sigil inside altar
    disc(0, 0, 20, '#ffdf9e');
    disc(8, -5, 17, '#590826');
    star(-6, 4, 9, '#fff5d1');
    meter(0, 0, a.r + 4, a.progress, a.active, '#ffcf5c');
    ctx.restore();
    label(a.active ? `開けている ${Math.floor(a.progress * 100)}%` : `錠前・${a.reward}`, a.x, a.y + a.r + 24, a.active ? '#ffe89e' : '#ffb8c7', 16);
  }

  function drawRescue(r, t, b) {
    if (r.done || b.boss || b.squad.length >= 5 || !inView(r.x, r.y, 190)) return;
    const h = Battle.HEROES[r.heroId], open = b.canRescue;
    ctx.save();
    ctx.translate(r.x, r.y);
    if (open) {
      light(0, 0, 124, h.color + (r.active ? '63' : '43'));
      disc(0, 0, r.r, '#67fff510');
      arc(0, 0, r.r, '#0c0926e0', 6);
      arc(0, 0, r.r, '#88f5dcdb', 2);
      ctx.setLineDash([16,8,4,8]); ctx.lineDashOffset = t * 14;
      arc(0, 0, r.r - 6, '#affbef91', 1);
      ctx.setLineDash([]);
      meter(0, 0, r.r, r.progress, r.active, r.hurtUntil > b.time ? '#ff5b66' : '#54ffd6');
    } else {
      ctx.globalAlpha = 0.55;
    }
    const size = open ? 1 : .72;
    ctx.scale(size, size);
    disc(0, 0, 43, '#0d0920df');
    arc(0, 0, 43, h.color, 1.5);
    image(r.heroId, 0, -5 + Math.sin(t * 3) * 3, 63, 1);
    poly([0,-54,34,-23,36,25,0,53,-36,25,-34,-23], h.color + '22', '#d1fffbad', 1.4);
    poly([0,-54,-19,-28,-18,28,0,53,-36,25,-34,-23], '#c0faff35');
    for (let i = r.chains; i < 3; i++) {
      ctx.save();
      ctx.rotate([-.56,.56,0][i]);
      const y = i === 2 ? 17 : 7;
      poly([-44,y,44,y], null, '#1d091b', 7);
      for (let q=-40; q<=40; q+=10) {
        ctx.beginPath(); ctx.ellipse(q,y,6,2.4,0,0,TAU);
        ctx.lineWidth = 1.6; ctx.strokeStyle = '#ddb894'; ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
    label(open ? (r.active ? h.name : h.name + 'を助ける') : h.name + '・まだ行けない',
      r.x, r.y + (open ? 75 : 57), open ? '#befff0' : '#b4a9c0', open ? 16 : 13);
  }

  function drawBird(s, t) {
    if (!s || !inView(s.x, s.y, 120)) return;
    ctx.save(); ctx.translate(s.x, s.y);
    light(0, 0, 92, '#44faff99');
    arc(0, 0, 65, '#82ffebaa', 1.5);
    arc(0, 0, 56, '#fbd48888');
    ctx.translate(0, -6 + Math.sin(t * 4) * 6);
    poly([-5,0,-38,-10,-29,2,-35,9,-7,10], '#30afa7', '#ffe4a1', 2);
    disc(0,2,14,'#c47626'); arc(0,2,14,'#ffe3a5',2);
    disc(13,-9,10,'#ffd689'); disc(15,-11,2.5,'#3e1828');
    poly([21,-9,31,-7,21,-5], '#ffe081');
    ctx.save(); ctx.rotate(.35 * Math.sin(t * 9));
    poly([3,2,-10,-18,-35,-31,-28,-15,-22,-14,-24,-9,-13,1], '#3fe4d3', '#fff1ba', 2);
    poly([-27,-24,-15,-10,1,1], null, '#228ca3', 2);
    ctx.restore(); ctx.restore();
    label('青い小鳥  ' + (s.notes + 1) + ' / 3', s.x, s.y + 58, '#afffed', 16);
  }

  function drawShrine(s, t) {
    if (!inView(s.x, s.y, 120)) return;
    ctx.save();
    ctx.translate(s.x, s.y);
    if (s.used) {
      disc(0, 0, 26, '#0c0b1aa6');
      poly([-12, 16, -8, -18, 0, -28, 8, -18, 12, 16], '#333047', '#6c6882', 1.4);
      ctx.restore();
      return;
    }
    light(0, 0, 88, '#66e3ff58');
    rune(0, 0, s.r, t * 0.3, '#89e8ff99');
    poly([-15, 18, -10, -22, 0, -34, 10, -22, 15, 18], '#2b2447', '#f7d89c', 2);
    star(0, -14 + Math.sin(t * 4) * 3, 10, '#aef6ff');
    ctx.restore();
    label('ほこら', s.x, s.y + s.r + 20, '#b5f3ff', 15);
  }

  function drawChest(c, t) {
    if (!inView(c.x, c.y, 90)) return;
    const bob = Math.sin(t * 5 + c.id) * 3;
    shade(c.x, c.y + 18, 24);
    light(c.x, c.y, 74, '#ffda6699');
    ctx.save();
    ctx.translate(c.x, c.y + bob);
    poly([-20, -4, 20, -4, 18, 15, -18, 15], '#7a1936', '#ffde8a', 2);
    poly([-22, -4, -15, -16, 15, -16, 22, -4], '#a82246', '#ffe9a8', 2);
    poly([-4, -6, 4, -6, 4, 5, -4, 5], '#ffe58f');
    star(0, -22, 8 + Math.sin(t * 8) * 2, '#fff9cf');
    ctx.restore();
    label('宝箱', c.x, c.y + 34, '#ffe594', 14);
  }

  function drawGem(g, t) {
    if (!inView(g.x, g.y, 40)) return;
    const dy = Math.sin(t * 6 + g.x * 0.1) * 2.5;
    if (g.type === 'heal') {
      light(g.x, g.y + dy, 24, '#ff457a77');
      ctx.save();
      ctx.translate(g.x, g.y + dy);
      ctx.beginPath();
      ctx.moveTo(0, 9);
      ctx.bezierCurveTo(-15, -2, -7, -14, 0, -5);
      ctx.bezierCurveTo(7, -14, 15, -2, 0, 9);
      ctx.fillStyle = '#ff5784'; ctx.fill();
      ctx.strokeStyle = '#ffd9e6'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.restore();
    } else if (g.type === 'magnet') {
      light(g.x, g.y + dy, 28, '#5be8ff88');
      star(g.x, g.y + dy, 12, '#8ef4ff');
      star(g.x, g.y + dy, 6, '#ffffff');
    } else {
      const big = g.value >= 5;
      const r = big ? 9 : 6.5;
      const col = big ? '#d987ff' : '#6be8ff';
      poly([g.x, g.y - r + dy, g.x + r * .72, g.y + dy, g.x, g.y + r + dy, g.x - r * .72, g.y + dy], col, '#f0ffff', 1.1);
    }
  }

  function drawLinks(b, t) {
    const spread = b.formation === 'spread';
    const thick = (spread ? 1.15 : 0.86) + b.relics.spindle * 0.12;
    for (const [a, p] of b.links) {
      const dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy);
      if (d < 12) continue;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(Math.atan2(dy, dx));
      const line = [0, 0, d, 0];
      poly(line, null, spread ? '#ffbc4e62' : '#f527804f', 10 * thick);
      poly(line, null, b.relics.spindle > 0 ? '#ff462e' : '#ff2669cc', 4.2 * thick);
      const shine = ctx.createLinearGradient(0, 0, d, 0);
      shine.addColorStop(0, '#ffe0eb');
      shine.addColorStop(.5, spread ? '#fff4a6' : '#ff9bc0');
      shine.addColorStop(1, '#fff7e0');
      poly(line, null, shine, 2.15 * thick);
      const wave = [];
      for (let x = 0; x < d; x += 8) wave.push(x, Math.sin(x * .075 - t * 6.5) * Math.min(5.5, x * .1, (d - x) * .1));
      wave.push(d, 0);
      poly(wave, null, '#ffd98cb8', 1.2);
      const count = Math.max(1, Math.ceil(d / 110));
      for (let i = 0; i < count; i++) {
        const x = (i + (t * .9) % 1) / count * d;
        star(x, 0, spread ? 8 : 5.5, '#fff9cc');
      }
      ctx.restore();
    }
  }

  const sizes = { bat: 36, wolf: 52, ghost: 48, knight: 70, miniboss: 114, boss: 206 };
  function drawEnemy(e, t) {
    if (!inView(e.x, e.y, 160)) return;
    const { x, y, r, elite, type } = e;
    const spriteKey = e.sprite || type;
    const float = spriteKey === 'bat' || spriteKey === 'ghost' || type === 'boss';
    const dy = Math.sin(t * (float ? 6 : 16) + e.id) * (float ? 5 : 2);
    const h = sizes[type] * (elite ? 1.32 : 1);
    shade(x, y + r * .92, r * 1.04);
    if (elite || type === 'miniboss' || type === 'boss') {
      light(x, y, h * .85, type === 'boss' ? '#e11a39aa' : type === 'miniboss' ? (e.color || '#c75eff') + '96' : '#ffae3899');
    }
    if (e.dash > (e.keeper ? .65 : .46)) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(e.dashAngle);
      const len = e.keeper ? 346 : 195;
      poly([8, -18, len - 20, -18, len, 0, len - 20, 18, 8, 18], '#ee102c79', '#ff9363', 2);
      poly([len - 80, -8, len - 60, 0, len - 80, 8], null, '#fff1b2', 3);
      ctx.restore();
    }
    if (e.chill > 0) disc(x, y, r, '#37b5ff88');
    if (e.burn > 0) light(x, y - 6, r * 1.5, '#ff682688');
    image(spriteKey, x, y - r * .36 + dy, h, e.facing);
    if (e.flash > 0) light(x, y, r * 1.4, type === 'boss' ? '#ffc7a759' : '#fff3bda0');
    if (e.threaded) star(x, y - r * .4, 10 + Math.sin(t * 22) * 3, '#ffeab3');
    if (elite || type === 'miniboss') {
      const base = y - h * .64;
      const bw = type === 'miniboss' ? 74 : 46;
      ctx.fillStyle = '#210b1f'; ctx.fillRect(x - bw / 2, base, bw, 6);
      ctx.fillStyle = type === 'miniboss' ? '#ff5989' : '#ffb24b';
      ctx.fillRect(x - bw / 2 + 1, base + 1, (bw - 2) * e.hp / e.maxHp, 4);
      if (e.name) label(e.name, x, base - 6, '#ffe59c', 13);
    }
  }

  function drawBossShield(boss, t) {
    if (!boss || !boss.shield || !inView(boss.x, boss.y, 180)) return;
    const r = boss.r + 60;
    ctx.save();
    ctx.translate(boss.x, boss.y);
    const hue = boss.threaded ? '#ffd165' : '#c48aff';
    const glass = ctx.createRadialGradient(0, 0, r * .4, 0, 0, r);
    glass.addColorStop(0, hue + '00');
    glass.addColorStop(.88, hue + '30');
    glass.addColorStop(1, hue + 'aa');
    disc(0, 0, r, glass);
    rune(0, 0, r, t * .3, hue + 'c4');
    arc(0, 0, r, hue, 2.2);
    meter(0, 0, r + 6, 1 - boss.shield, boss.threaded, '#ffd165');
    ctx.restore();
  }

  function drawMember(m, isLeader, b, t) {
    const hero = Battle.HEROES[m.heroId];
    const tint = isLeader ? '#ffd876' : hero.color;
    const walk = m.moving ? Math.abs(Math.sin(t * 11)) * 5 : Math.sin(t * 3 + m.heroId) * 1.4;
    const h = isLeader ? 80 : 72;
    shade(m.x, m.y + 21, 30);
    ctx.save(); ctx.translate(m.x, m.y + 15); ctx.scale(1, .48);
    light(0, 0, isLeader ? 66 : 50, tint + 'b8');
    rune(0, 0, isLeader ? 38 : 30, t * .7, tint);
    arc(0, 0, isLeader ? 37 : 29, tint, isLeader ? 2.4 : 1.6);
    ctx.restore();
    if (isLeader && b.invuln > 0) {
      disc(m.x, m.y - 6, 44, '#ffee8934');
      arc(m.x, m.y - 6, 44, '#fff3b1', 2.2);
      ctx.globalAlpha = .88 + Math.sin(30 * t) * .12;
    }
    if (isLeader && b.aegisReady) {
      disc(m.x, m.y - 8, 42, '#bcefff24');
      arc(m.x, m.y - 8, 42, '#d8f6ffbb', 1.8);
    }
    if (b.overdrive > 0) {
      light(m.x, m.y - 6, 56, '#ffcf5c52');
    }
    if (!isLeader && m.cast > .12 && m.targetX != null && ['bolt','arrow','fire','charm','lightning'].includes(hero.weapon)) {
      const k = m.cast / .34;
      ctx.save();
      ctx.globalAlpha = k * (fxLevel === 0 ? 0.25 : 0.48);
      ctx.setLineDash([6, 6]);
      poly([m.x, m.y - 6, m.targetX, m.targetY], null, hero.color, 2.2);
      ctx.setLineDash([]);
      arc(m.targetX, m.targetY, 12 + (1 - k) * 14, hero.color, 1.8);
      ctx.restore();
    }
    if (!isLeader && m.actTimer > 0) {
      const pulse = Math.min(1, m.actTimer / 0.35);
      ctx.save();
      ctx.translate(m.x, m.y + 15); ctx.scale(1, .48);
      arc(0, 0, 34 + (1 - pulse) * 16, hero.color + 'bb', 2.6 * pulse);
      ctx.restore();
    }
    const facing = m.cast > .12 ? (Math.cos(m.aim) >= 0 ? 1 : -1) : m.facing;
    const step = m.cast > 0 ? Math.sin(m.cast * Math.PI / .34) * 5.5 : 0;
    image(m.heroId, m.x + Math.cos(m.aim) * step, m.y - 10 - walk + Math.sin(m.aim)*step, h, facing);
    drawWeapon(m);
    ctx.globalAlpha = 1;
    if (previewing || !isLeader) return;
    const top = m.y - h * .58 - 10 + Math.sin(t * 5) * 2.5;
    light(m.x, top - 10, 22, '#ffbd5977');
    poly([m.x - 12, top - 14, m.x, top - 9, m.x + 12, top - 14, m.x, top + 1], '#ffd876', '#4e2613', 1.8);
    star(m.x, top - 17, 6, '#fff3bb');
    ctx.fillStyle = '#13091a'; ctx.fillRect(m.x - 26, m.y + 34, 52, 6);
    ctx.fillStyle = '#fd3963'; ctx.fillRect(m.x - 25, m.y + 35, 50 * b.hp / b.maxHp, 4);
  }

  function drawAllyTag(m, t) {
    const hero = Battle.HEROES[m.heroId];
    const top = m.y - 72 * .58 - 10 + Math.sin(t * 5) * 2.5;
    const acting = m.actTimer > 0;
    const tag = acting ? `${hero.name}・${hero.attackTag}` : hero.name;
    if (acting) {
      ctx.save();
      ctx.font = '800 12.5px "Yu Gothic UI","Hiragino Sans",sans-serif';
      const tw = ctx.measureText(tag).width + 14;
      const bx = m.x - tw / 2, by = top - 32;
      ctx.fillStyle = '#0d071be8';
      ctx.strokeStyle = hero.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.roundRect(bx, by, tw, 19, 9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff5e4';
      ctx.textAlign = 'center';
      ctx.fillText(tag, m.x, by + 13.5);
      ctx.restore();
    } else {
      label(hero.name, m.x, top - 16, hero.color, 13);
    }
    poly([m.x - 5, top - 4, m.x, top - 11, m.x + 5, top - 4, m.x, top], hero.color, '#101830', 1.3);
  }

  function drawBlade(blade) {
    if (!inView(blade.x, blade.y, 60)) return;
    ctx.save(); ctx.translate(blade.x, blade.y); ctx.rotate(blade.angle);
    light(0, 0, blade.r * 1.5, '#459ffdca');
    ctx.scale(blade.r / 20, blade.r / 20);
    poly([0, 21, 8, -5, 1, -17, -7, -5], '#66d3ff', '#d4faff', 1.4);
    poly([0, 21, 1, -5, 8, -5], '#2366cf');
    poly([-7, -5, 1, -17, 1, -5], 'white');
    ctx.restore();
  }

  function magicStar(x, y, r, fill, stroke) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5 - Math.PI / 2, size = r * (i % 2 ? .49 : 1);
      pts.push(x + Math.cos(a) * size, y + Math.sin(a) * size);
    }
    poly(pts, fill, stroke, 1.6);
  }

  function talisman(scale = 1) {
    ctx.save(); ctx.scale(scale,scale);
    poly([-7,-14,7,-14,7,14,-7,14], '#fff8db','#ff8491',1.7);
    poly([-4,-9,4,-9,0,-3,-4,1,4,1,-1,8], null, '#bd1735',1.8);
    disc(0,10,1.3,'#e50327');
    ctx.restore();
  }

  function flame(x, y, r, k) {
    ctx.save(); ctx.translate(x, y); ctx.scale(r / 18, r / 18);
    const tail = Math.cos(k * 20) * 6;
    ctx.beginPath(); ctx.moveTo(17,0);
    ctx.bezierCurveTo(14,-23,-12,-11,-29,-23 + tail);
    ctx.quadraticCurveTo(-27,-13,-18,-7);
    ctx.lineTo(-41,-5 + tail); ctx.lineTo(-19,5); ctx.lineTo(-31,15 + tail);
    ctx.bezierCurveTo(-10,9,9,26,17,0);
    ctx.fillStyle = '#167cff'; ctx.fill(); ctx.strokeStyle = '#77efff'; ctx.lineWidth = 1.8; ctx.stroke();
    poly([12,0,-3,-10,-1,-4,-25,-1,-5,6,-12,8], '#68ffff');
    disc(4,0,7,'#ffffff');
    ctx.restore();
  }

  // The casting pose and projectile share a bearing, even when moving away from a target.
  function drawWeapon(m) {
    if (m.cast <= 0) return;
    const k = 1 - m.cast / .34;
    const h = Battle.HEROES[m.heroId];
    ctx.save();
    ctx.globalAlpha *= Math.min(1, m.cast * 7);
    ctx.translate(m.x,m.y-5); ctx.rotate(m.aim);
    const swing = (1 - (1-k) ** 3) * 2.18 - 1.25;
    const c = h.color, gold = '#ffdc84';
    if (h.weapon === 'sword' || h.weapon === 'lightning') {
      if (h.weapon === 'sword') ctx.rotate(swing);
      ctx.translate(17, 0);
      poly([0,0,37,0], null, '#392039', 6);
      poly([0,0,37,0], null, gold, 3);
      poly([12,-13,17,-10,22,0,17,10,12,13,14,0], gold, '#5f2432', 1.6);
      poly([19,-5,61,-5,82,0,61,5,19,5], c, '#fff4ce', 2);
      poly([20,0,81,0,57,-4], '#fffce9'); disc(15,0,4,c);
    } else if (h.weapon === 'scythe') {
      ctx.rotate(k * 4.8 - 2.55);
      poly([14,0,112,0], null, '#271638', 7);
      poly([14,0,112,0], null, '#e5c3ff', 3.2);
      ctx.beginPath(); ctx.moveTo(96,13); ctx.lineTo(115,-5);
      ctx.quadraticCurveTo(112,-52,68,-74); ctx.quadraticCurveTo(96,-40,96,13);
      ctx.fillStyle = '#af57ff'; ctx.fill(); ctx.strokeStyle = '#fff0ff'; ctx.lineWidth = 2.7; ctx.stroke();
      disc(104,0,5,'#ff56c6');
    } else if (h.weapon === 'arrow') {
      ctx.translate(19 + 8 * k, 0);
      poly([7,-43,14,-30,27,-18,23,0,27,18,14,30,7,43], null, '#237957', 7);
      poly([7,-43,14,-30,27,-18,23,0,27,18,14,30,7,43], null, '#adffc7', 3);
      poly([8,-43,k*9,0,8,43], null, '#ffffff',1.5);
      poly([16,-4,31,0,16,4], gold);
    } else if (h.weapon === 'knife') {
      for (const offset of [-.47,0,.47]) {
        ctx.save(); ctx.rotate(offset); ctx.translate(38 + k * 15,0);
        poly([-10,0,0,-4,17,0,0,4],'#f7f7ff','#ff98bf',1.3);
        poly([-12,0,-5,0], null,'#d92e77',3); ctx.restore();
      }
    } else if (h.weapon === 'charm') {
      ctx.translate(42,0); ctx.rotate(k); talisman();
    } else if (h.weapon === 'fire') {
      flame(39,0,14,k);
    } else if (h.weapon === 'bolt') {
      poly([14,2,48,0],null,gold,3.4);
      magicStar(45,0,16,'#ef65ff','#fffedd');
      magicStar(45,0,8,'#fffdef');
    } else {
      for (let i=0; i<4; i++) {
        ctx.rotate(Math.PI / 2);
        poly([35,0,44,-5,58,0,44,5], '#72c7ff', '#eaffff', 1.6);
      }
    }
    ctx.restore();
  }

  function drawProjectile(s, opacity = 1) {
    if (!inView(s.x, s.y, 150)) return;
    const { x, y, r, vx, vy, type, color, trail } = s;
    ctx.save(); ctx.globalAlpha = opacity;
    if (trail?.length > 1 && type !== 'wave') {
      ctx.lineCap = 'round';
      for (let i = 1; i < trail.length; i++) {
        const p = trail[i-1], q = trail[i];
        poly([p.x,p.y,q.x,q.y], null, color + '83', (type === 'arrow' ? 1.6 : 1) * i);
      }
    }
    ctx.translate(x, y); ctx.rotate(Math.atan2(vy, vx));
    if (type === 'enemy') {
      // A dark outline, bright orange rim and white core distinguish hostile fire at all times.
      poly([-35,0,-6,-r,-6,r], '#f000227d');
      disc(0,0,r+3.5,'#24041e');
      disc(0,0,r+1.2,'#ffaf3a');
      disc(0,0,r-.8,'#f20c2f');
      disc(1,0,r*.48,'#fffde0');
    } else if (type === 'wave') {
      light(0,0,r*2.2,color+'5c');
      ctx.beginPath(); ctx.moveTo(-25, -r*1.7); ctx.quadraticCurveTo(46,0,-25,r*1.7);
      ctx.quadraticCurveTo(19,0,-25,-r*1.7);
      ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff5e0'; ctx.stroke();
    } else if (type === 'arrow') {
      const len = s.lv === 4 ? 125 : 82;
      poly([-len,0,3,0], null, '#15c27c', s.lv === 4 ? 9 : 5);
      poly([-len,0,3,0], null, '#eaffde', 2.2);
      for (const side of [-1,1]) poly([-len,0,-len-11,side*8,-len+5,side*8,-len+18,0], '#69f8a4','#d2ffec');
      poly([18,0,-9,-10,-3,0,-9,10], '#deffd4',color,2.2);
    } else if (type === 'knife') {
      poly([-11,-4,1,-5,18,0,0,5,-11,3], '#faffff','#f68aa9',1.5);
      poly([-9,1,18,0,0,5], '#89a4d1');
      poly([-23,0,-10,0],null,'#ff568c',4.5);
      poly([-10,-6,-10,6],null,'#ffcf71',2);
    } else if (type === 'fire' || type === 'minifire') {
      light(0,0,r*2.5,'#169affad'); flame(0,0,r,s.age);
    } else {
      ctx.rotate(s.age * 6);
      light(0,0,r*3.1,'#e333ffbf');
      magicStar(0,0,r*1.52,'#fa66ff','#fff3e2');
      magicStar(0,0,r*.76,'#fff5ff');
    }
    ctx.restore();
  }

  function drawEffect(f, b, opacity = 1) {
    if (f.type !== 'lightning' && !inView(f.x, f.y, f.r + 120)) return;
    const { x, y, r, life, duration, type } = f;
    const k = 1 - life / duration;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = opacity * Math.min(1, (1 - k) * 2.1);
    if (type === 'warning') {
      ctx.globalAlpha = 1;
      if (Number.isFinite(f.volley)) {
        ctx.save(); ctx.rotate(f.volley);
        for (let i=-1; i<=1; i++) {
          ctx.save(); ctx.rotate(.24*i);
          ctx.setLineDash([7,6]); poly([r,0,170,0],null,'#ff886789',1.8);
          ctx.setLineDash([]); poly([108,-6,120,0,108,6],null,'#ff9966',2.6); ctx.restore();
        }
        ctx.restore();
      }
      disc(0, 0, r, '#ff30353b');
      disc(0, 0, r * k, '#ff26445c');
      arc(0, 0, r, '#350217bb', 7);
      arc(0, 0, r, '#ff5536', 3.2);
      arc(0, 0, r+3, '#ffce72', 2.2, -TAU/4, TAU*(k-.25));
      arc(0, 0, r * k, '#ffbc72', 2);
      poly([-4, -22, 4, -22, 2, 1, -2, 1], '#ffead1');
      disc(0, 9, 3.5, '#ffead1');
    } else if (type === 'damage') {
      ctx.textAlign = 'center';
      ctx.font = `bold ${f.critical ? 24 : 17}px Georgia`;
      ctx.fillStyle = f.critical ? '#ffe973' : (f.color || '#fff2db');
      ctx.lineWidth = 3; ctx.strokeStyle = '#200c26';
      ctx.strokeText(f.value, 0, -r - 10 - k * 34);
      ctx.fillText(f.value, 0, -r - 10 - k * 34);
    } else if (type === 'cast') {
      ctx.rotate(f.angle);
      light(24, 0, 37, f.color + '83');
      for (let i=-1; i<=1; i++) {
        const len = (1-k) * (i ? 26 : 42);
        poly([26,0,33+len,i*11],null, f.color, 3);
        poly([25,0,30+len,i*11],null, '#fffdf3',1.5);
      }
    } else if (type === 'hit') {
      ctx.rotate(f.heroId === 4 ? -.48 : k * .6);
      star(0,0,r * (.6 + .85*k), f.color);
      star(0,0,r * (.7 - .35*k), '#fffaea');
    } else if (type === 'scythe') {
      ctx.rotate(f.angle + 4.8*k);
      const rad = r * (.84 + k * .16);
      arc(0,0,rad,'#9327d57d',16,-4.9,.1);
      arc(0,0,rad+3,f.color,5,-4.4,.1);
      arc(0,0,rad+4,'#ffe3ff',2,-2.75,.12);
      arc(0,0,rad*.81,'#ea83ff97',2,-2.6,-.38);
      for (let j = 0; j < 3; j++) {
        ctx.rotate(TAU/3);
        poly([rad-4,-26,rad+4,0,rad-8,25,rad-23,36,rad-12,0], '#c962ff','#fbe0ff',1.6);
      }
    } else if (type === 'drain') {
      for (let j=0; j<4; j++) {
        ctx.rotate(TAU/4+k*1.5);
        disc(r*(1-k),0,4,'#79ffc0');
        arc(0,0,r*(1-k),'#b8ffbd',2,-.42,0);
      }
    } else if (type === 'talisman') {
      const toX = f.x2 - x, toY = f.y2 - y;
      const px = toX*k, py = toY*k - 58*Math.sin(k*Math.PI);
      ctx.beginPath(); ctx.moveTo(0,0); ctx.quadraticCurveTo(px*.5,py*.5-72*k*k,px,py);
      ctx.strokeStyle = '#ff9ebf9c'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.translate(px,py); ctx.rotate(k*5.5); talisman(1.5);
    } else if (type === 'foxburst') {
      const rad = r * (1 - (1-k)**3);
      light(0,0,rad+1,'#2198ff8c');
      arc(0,0,rad,'#64e3ff',2.6);
      for (let j=0; j<5; j++) {
        ctx.rotate(TAU/5); flame(rad*.74,0,10*(1-k)+2,k);
      }
    } else if (type === 'starhit') {
      ctx.rotate(k*1.2);
      magicStar(0,0,Math.max(1,r*k), '#e966ff41',f.color);
      for (let i=0; i<3; i++) {
        ctx.rotate(TAU/3);
        star(r*.74*k,0,10*(1-k),'#fff2ff');
      }
    } else if (type === 'slash') {
      const a = f.arc / 2, rad = r * (.8 + .2 * Math.sin(k * 2.4));
      ctx.rotate(f.angle - .16 + k * .32);
      const g = ctx.createRadialGradient(0, 0, rad * .2, 0, 0, rad);
      g.addColorStop(0, f.color + '00'); g.addColorStop(.78, f.color + '28');
      g.addColorStop(.96, f.color + '86'); g.addColorStop(1, '#fff9df');
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, rad, -a, a); ctx.fillStyle = g; ctx.fill();
      arc(0, 0, rad, f.color, 6, -a, a);
      arc(0, 0, rad, '#fff9e3', 2.6, -a * .95, a * .85);
    } else if (type === 'lightning') {
      if (f.chain && k < Math.min(.64, (f.chain-1) * .06)) { ctx.restore(); return; }
      const dx = f.x2 - x, dy = f.y2 - y, pts = [0, 0];
      for (let i = 1; i < 9; i++) pts.push(dx * i / 9 + Math.sin(i * 7 + x) * 13, dy * i / 9 + Math.cos(i * 4 + y) * 11);
      pts.push(dx, dy);
      poly(pts, null, '#ff980b77', 11); poly(pts, null, '#ffca23', 5); poly(pts, null, '#fffee5', 2.2);
      star(dx,dy,14,'#fff5c6');
    } else if (type === 'thunder') {
      poly([-18 * (1 - k), -380, 18 * (1 - k), -380, 8 * (1 - k), 0, -8 * (1 - k), 0], '#fff8b8dd');
      light(0, 0, r * (0.6 + k * 0.6), '#ffe46baa');
      arc(0, 0, r * k, '#fff6be', 4);
    } else if (type === 'meteor') {
      poly([90 * (1 - k), -240 * (1 - k), 10, 0, -10, 0], '#f38effbb');
      light(0, 0, r * (0.6 + k * 0.5), '#eb7effaa');
      arc(0, 0, r * k, '#ffe4ff', 4);
    } else if (type === 'firezone') {
      ctx.globalAlpha = opacity * Math.min(0.68, life);
      light(0, 0, r, '#2ec4ff66');
      arc(0, 0, r * 0.92, '#7ceeffaa', 2);
      for (let i = 0; i < 6; i++) {
        const a = i * TAU / 6 + k * 4;
        star(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, 7, '#a8f7ff');
      }
    } else if (type === 'ghost') {
      ctx.globalAlpha = opacity * (1 - k) * 0.5;
      light(0, -8, 36, f.color + '88');
      image(f.heroId, 0, -10, 76, f.facing);
    } else if (type === 'dash') {
      ctx.rotate(f.angle);
      arc(0, 0, r * (0.5 + k * 0.8), f.color, 4, -1.2, 1.2);
      light(0, 0, r, f.color + '66');
    } else if (type === 'burst') {
      const radius = r * (1 - (1 - k) ** 3);
      const lead = Battle.HEROES[b.player.heroId].color, second = b.partner ? Battle.HEROES[b.partner.heroId].color : '#ffdf7b';
      disc(0, 0, radius, lead + '22');
      arc(0, 0, radius, lead, 12);
      arc(0, 0, radius * .93, second, 7);
      rune(0, 0, radius * .7, k * .9, '#ffdc9a');
    } else if (type === 'heal') {
      arc(0, -k * 10, r * k, '#73ffbb', 3);
      light(0, -k * 26, r, '#41ff878c');
    } else if (type === 'seal' || type === 'swap') {
      const radius = r * (.45 + .55 * k);
      arc(0, 0, radius, f.color, 5);
      arc(0, 0, radius * .9, '#fff5c7', 1.5);
      light(0, 0, r, f.color + '80');
    } else if (type === 'charm') {
      if (duration-life < .18) { ctx.restore(); return; }
      const beat = ((duration-life-.18)% .28)/.28;
      light(0, 0, r, f.color + '43');
      arc(0, 0, r, f.color, 2);
      arc(0, 0, r * Math.max(0,beat), '#ffdbcb75', 2);
      for (let j=0; j<5; j++) {
        ctx.rotate(TAU/5);
        ctx.beginPath(); ctx.moveTo(0,0);
        ctx.quadraticCurveTo(.46*r,-.36*r,.68*r,0);
        ctx.quadraticCurveTo(.46*r,.36*r,0,0);
        ctx.strokeStyle='#ffc7d88c'; ctx.lineWidth=1.8; ctx.stroke();
      }
      ctx.rotate(k * 1.6);
      for (let i = 0; i < 6; i++) {
        ctx.rotate(TAU / 6);
        ctx.save(); ctx.translate(0, -r * .8);
        talisman(.9);
        ctx.restore();
      }
    } else {
      const color = f.color || (type === 'blast' ? '#ff481e' : type === 'death' ? '#ff3656' : '#ffba69');
      const rad = r * (.6 + k);
      light(0, 0, rad, color + 'a0');
      if (type === 'blast' || type === 'spark') arc(0, 0, r * k, color, 4);
    }
    ctx.restore();
  }

  function drawOffscreenPointers(b) {
    const targets = [];
    const here = b.player;
    const nearest = list => list.reduce((best,o) => {
      const dd = f => (f.x-here.x)**2 + (f.y-here.y)**2;
      return !best || dd(o) < dd(best) ? o : best;
    },null);
    // nameY is where the target writes its own name on the ground, if it does.
    const add = (p,color,label,nameY = null) => {
      if (p) targets.push({ x:p.x, y:p.y, color, label, nameY });
    };
    if (b.boss) add(b.boss,'#ff7796','ノクティス');
    else {
      if (b.guard) add(b.guard,'#efb5ff','鍵番');
      if (b.canSeal) {
        const a = nearest(b.altars.filter(a => !a.done));
        if (a) add(a,'#ffc07a','錠前',a.y + a.r + 24);
      }
      if (b.escort) add(b.escort,'#89ffec','青い小鳥');
      if (b.canRescue) {
        const r = b.rescues.find(o => b.trackId === o.heroId && !o.done) || nearest(b.rescues.filter(o => !o.done));
        if (r) add(r,'#a4ffea',Battle.HEROES[r.heroId].name,r.y + 75);
      }
      if (b.focus?.guard?.hp > 0) add(b.focus.guard,'#ffcb8e','番兵');
    }
    add(nearest(b.chests),'#ffe078','宝箱');
    const spots = [];

    const padX = Math.max(58, width * 0.06);
    const padY = Math.min(height * .31, Math.max(width < 700 ? 185 : 112, height * 0.18));
    for (const tg of targets) {
      const sx = width / 2 + (tg.x - camX) * scale;
      const sy = height / 2 + (tg.y - camY) * scale;
      if (sx > 36 && sx < width - 36 && sy > padY - 32 && sy < height - padY + 38) continue;
      const ang = Math.atan2(sy - height / 2, sx - width / 2);
      const maxX = width / 2 - padX, maxY = height / 2 - padY;
      const cos = Math.cos(ang), sin = Math.sin(ang);
      const tX = Math.abs(cos) > 1e-4 ? maxX / Math.abs(cos) : Infinity;
      const tY = Math.abs(sin) > 1e-4 ? maxY / Math.abs(sin) : Infinity;
      const d = Math.min(tX, tY);
      const px = width / 2 + cos * d;
      let py = height / 2 + sin * d;
      if (px > width - (width < 680 ? 130 : 190) && py < (width < 680 ? 184 : 222) && height > 460) py = width < 680 ? 200 : 230;
      for (const pos of spots) if (Math.abs(px-pos.x) < 102 && Math.abs(py-pos.y) < 42) py = pos.y + (pos.y > height/2 ? -45 : 45);
      spots.push({x:px,y:py});
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      poly([14, 0, -8, -9, -4, 0, -8, 9], tg.color, '#fff6df', 1.6);
      ctx.restore();
      // Its own name is already readable, clear of the status bars, so the arrow is enough.
      const nameY = height / 2 + (tg.nameY - camY) * scale;
      if (tg.nameY != null && sx > 0 && sx < width && nameY > padY && nameY < height - 12) continue;
      const meters = Math.round(Math.hypot(tg.x - b.player.x, tg.y - b.player.y) / 10);
      label(`${tg.label} ${meters}m`, px, py + 23, tg.color, width < 700 ? 12 : 14);
    }
  }

  function drawMinimap(b) {
    const mobile = width < 680;
    const mw = height < 470 ? 90 : mobile ? 100 : 152;
    const mh = Math.round(mw * Battle.WORLD.y / Battle.WORLD.x);
    const mx = width - mw - (mobile ? 12 : 24);
    const my = height < 470 ? 58 : mobile ? 83 : 104;
    const W = Battle.WORLD;
    const mapX = x => mx + (x + W.x) / (2 * W.x) * mw;
    const mapY = y => my + (y + W.y) / (2 * W.y) * mh;

    ctx.save();
    ctx.fillStyle = '#090717cc';
    ctx.strokeStyle = '#d4aa72b8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(mx, my, mw, mh, 6);
    ctx.fill();
    ctx.stroke();

    // Zones
    for (const z of Battle.ZONES) {
      disc(mapX(z.x), mapY(z.y), z.r / (2 * W.x) * mw * 0.72, z.accent + '22');
    }
    // Shrines
    for (const s of b.shrines) {
      if (s.used) continue;
      disc(mapX(s.x), mapY(s.y), 3, '#7ce8ff');
    }
    // Rescues
    for (const r of b.rescues) {
      if (r.done || b.boss || b.squad.length >= 5) continue;
      const rx = mapX(r.x), ry = mapY(r.y);
      disc(rx, ry, 4.2, b.canRescue ? Battle.HEROES[r.heroId].color : '#8c7d9b');
      arc(rx, ry, 5.5, b.canRescue ? '#fff5df' : '#98879f', 1);
      if (b.trackId === r.heroId) arc(rx,ry,8.5,'#73ffdb',1.6);
    }
    // Altars
    for (const a of b.altars) {
      if (a.done) continue;
      const ax = mapX(a.x), ay = mapY(a.y);
      poly([ax, ay - 5, ax + 5, ay, ax, ay + 5, ax - 5, ay], b.canSeal ? '#ff3860' : '#51263a', b.canSeal ? '#ffe7a6' : '#b88d8a', 1.2);
    }
    if (b.escort) {
      star(mapX(b.escort.x),mapY(b.escort.y),9,'#71ffee');
      arc(mapX(b.escort.x),mapY(b.escort.y),7,'#acfff2',1.4);
    }
    // Chests
    for (const c of b.chests) {
      ctx.fillStyle = '#ffdf6b';
      ctx.fillRect(mapX(c.x) - 3, mapY(c.y) - 3, 6, 6);
    }
    // Mini-bosses & Boss
    for (const e of b.enemies) {
      if (e.type === 'miniboss') disc(mapX(e.x), mapY(e.y), 4.5, '#d06bff');
    }
    if (b.boss) {
      const bx = mapX(b.boss.x), by = mapY(b.boss.y);
      disc(bx, by, 6, '#ff264e');
      arc(bx, by, 8, '#ffe699', 1.4);
    }
    if (b.trackId != null && !b.boss) {
      const target = b.rescues.find(r => !r.done && r.heroId === b.trackId);
      if (target) {
        ctx.setLineDash([3,4]);
        poly([mapX(b.player.x),mapY(b.player.y),mapX(target.x),mapY(target.y)],null,'#88ffd6',1.3);
        ctx.setLineDash([]);
      }
    }
    // Squad & leader
    for (let i = 0; i < b.squad.length; i++) {
      const m = b.squad[i];
      disc(mapX(m.x), mapY(m.y), i === b.leaderIndex ? 4 : 2.5, i === b.leaderIndex ? '#fff6c7' : '#6be4ff');
    }
    ctx.restore();
  }

  function resetCamera(b) {
    camX = b.player.x;
    camY = b.player.y;
    camInit = true;
  }

  function draw(b, options, lastHit = -1) {
    const t = options.calm ? 0 : b.time;
    const shake = options.calm ? 0 : Math.max(0, 1 - 7 * (t - lastHit)) * 5;
    if (!camInit || Math.hypot(b.player.x - camX, b.player.y - camY) > 600) {
      camX = b.player.x;
      camY = b.player.y;
      camInit = true;
    } else {
      camX += (b.player.x - camX) * 0.16;
      camY += (b.player.y - camY) * 0.16;
    }
    const maxCamX = Math.max(0, Battle.WORLD.x - viewW + 90);
    const maxCamY = Math.max(0, Battle.WORLD.y - viewH + 90);
    camX = Math.max(-maxCamX, Math.min(maxCamX, camX));
    camY = Math.max(-maxCamY, Math.min(maxCamY, camY));

    ctx.save();
    ctx.translate(width * .5 + shake * Math.cos(t * 140), height * .5 + shake * Math.sin(t * 96));
    ctx.scale(scale, scale);
    ctx.translate(-camX, -camY);

    fxLevel = options.fxLevel ?? 1;
    drawGround(t);
    for (const s of b.shrines) drawShrine(s, t);
    for (const a of b.altars) drawAltar(a, t, b);
    for (const r of b.rescues) drawRescue(r, t, b);
    drawBird(b.escort,t);
    for (const br of b.braziers) drawBrazier(br, t);
    for (const g of b.gems) drawGem(g, t);
    for (const c of b.chests) drawChest(c, t);
    const fade = owner => {
      if (owner == null || owner === b.player.heroId) return 1;
      return fxLevel === 2 ? 1 : fxLevel === 0 ? .34 : .86;
    };
    for (const f of b.effects) {
      if (f.type === 'charm' || f.type === 'firezone' || f.type === 'ghost') drawEffect(f,b,fade(f.heroId));
    }
    drawLinks(b, t);
    for (const e of b.enemies) drawEnemy(e, t);
    for (const m of b.squad) {
      ctx.globalAlpha = fade(m.heroId);
      for (const bl of m.blades) drawBlade(bl);
      ctx.globalAlpha = 1;
    }
    for (const s of b.shots) if (s.type !== 'enemy') drawProjectile(s,fade(s.heroId));
    for (const f of b.effects) {
      if (['damage','warning','charm','firezone','ghost'].includes(f.type)) continue;
      if (fxLevel === 0 && (f.type === 'spark' || f.type === 'hit' || f.type === 'death')) continue;
      drawEffect(f,b,fade(f.heroId));
    }
    if (b.boss) drawBossShield(b.boss, t);
    if (options.numbers) for (const f of b.effects) {
      if (f.type === 'damage' && (f.critical || fxLevel === 2 || f.heroId === b.player.heroId)) drawEffect(f, b);
    }
    for (const f of b.effects) if (f.type === 'warning') drawEffect(f, b);
    for (const m of b.squad) if (m !== b.player) drawMember(m, false, b, t);
    drawMember(b.player, true, b, t);
    for (const m of b.squad) if (m !== b.player) drawAllyTag(m, t);
    for (const s of b.shots) if (s.type === 'enemy') drawProjectile(s);
    ctx.restore();

    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
    if (shake > 0) {
      ctx.fillStyle = `rgba(255,20,50,${shake * .025})`;
      ctx.fillRect(0, 0, width, height);
    }
    drawOffscreenPointers(b);
    drawMinimap(b);
  }

  let demo = null;
  // Run the actual automatic weapon and hit logic in a small, soundless training ground.
  function showcase(element, id, lv, now, calm = false) {
    const isClose = [0,2,7].includes(id);
    if (!demo || demo.id !== id || demo.lv !== lv) {
      const sim = new Battle(id, 593);
      sim.enemies = [];
      sim.braziers = [];
      sim.player.weaponLv = lv;
      sim.player.timer = 0;
      const positions = isClose ? [[100,0],[-98,-40],[-80,73],[100,-64],[152,59]]
        : [[192,0],[235,-65],[277,47],[352,0],[411,-50],[433,62]];
      for (const [x,y] of positions) {
        const foe = sim._spawn('bat',x,y);
        foe.fixedX = x; foe.fixedY = y;
        foe.hp = foe.maxHp = 1e8;
      }
      demo = { sim, id, lv, last: now, frames: 11 };
    }
    const {sim} = demo;
    const dt = Math.max(0, Math.min(.05,(now-demo.last)/1000));
    demo.last = now;
    if (!calm) demo.frames += dt * 48;
    while (demo.frames >= 1) {
      demo.frames--;
      sim.time = ++sim.ticks / 60;
      for (const foe of sim.enemies) {
        foe.x = foe.fixedX; foe.y = foe.fixedY;
        for (const key of ['flash','iceTimer','chill','burn']) foe[key] = Math.max(0,foe[key]-1/60);
      }
      sim._ageEffects();
      sim._attack(sim.player);
      sim._projectiles();
      sim.events.length = 0;
    }
    const original = ctx;
    const pw = Math.max(1, Math.round(element.clientWidth*dpr));
    const ph = Math.max(1, Math.round(element.clientHeight*dpr));
    if (element.width !== pw || element.height !== ph) { element.width = pw; element.height = ph; }
    ctx = element.getContext('2d');
    previewing = true;
    ctx.save();
    try {
      const w = element.width, h = element.height;
      ctx.clearRect(0,0,w,h);
      ctx.translate(w * (isClose ? .5 : .185),h*.52);
      const s = Math.min(w / (isClose ? 450 : 600), h / (isClose ? 260 : 227));
      ctx.scale(s,s);
      const t = sim.time;
      for (const e of sim.enemies) drawEnemy(e,t);
      for (const f of sim.effects) if (f.type !== 'damage') drawEffect(f,sim);
      for (const bl of sim.player.blades) drawBlade(bl);
      for (const shot of sim.shots) drawProjectile(shot);
      drawMember(sim.player,true,sim,t);
    } finally {
      ctx.restore(); ctx = original; previewing = false;
    }
  }

  globalThis.Renderer = { resize, draw, petals, resetCamera, showcase };
})();
