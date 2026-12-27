(() => {
  'use strict';

  const $ = s => document.querySelector(s);
  const { icon, decorate, corner } = Ornaments;
  const game = $('#game'), panel = $('#dialog'), overlay = $('#overlay');
  const heroes = Battle.HEROES;
  const relicMap = Object.fromEntries(Battle.RELICS.map(r => [r.id, r]));
  const BOND_THRESHOLDS = [0, 30, 80, 160, 280];
  const PICTURE_RANK = 2; // この絆ランクで、図鑑のイラストが開く
  const bondRankOf = exp => {
    let rank = 1;
    for (let i = 1; i < BOND_THRESHOLDS.length; i++) if (exp >= BOND_THRESHOLDS[i]) rank = i + 1;
    return rank;
  };

  const storageKey = 'nocturne-v6';
  const saved = {
    music: 65,
    effects: 65,
    mute: false,
    numbers: true,
    autoBurst: false,
    easy: false,
    calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
    lead: 0,
    unlockedHeroes: [0],
    fxLevel: 1,
    runs: 0,
    clears: 0,
    records: heroes.map(() => ({ plays: 0, wins: 0, best: 0, time: 0 })),
    bondExp: heroes.map(() => 0)
  };
  const isRecord = value => !!value && typeof value === 'object' && !Array.isArray(value);
  try {
    const raw = JSON.parse(['v6', 'v5', 'v4', 'v3'].map(v => localStorage.getItem('nocturne-' + v)).find(Boolean) || 'null');
    if (isRecord(raw)) {
      // Anything a story version stored stays in the save untouched. This version never reads it.
      Object.assign(saved, raw);
      if (raw.lead == null && Array.isArray(raw.pair)) saved.lead = raw.pair[0];
      if (!Number.isInteger(saved.lead) || !heroes[saved.lead]) saved.lead = 0;
      delete saved.pair;
      saved.easy = saved.easy === true;
      if (!Array.isArray(saved.records) || saved.records.length !== heroes.length) {
        saved.records = heroes.map((_, i) => saved.records?.[i] || { plays: 0, wins: 0, best: 0, time: 0 });
      }
      if (!Array.isArray(saved.bondExp) || saved.bondExp.length !== heroes.length) {
        saved.bondExp = heroes.map((_, i) => Number(saved.bondExp?.[i]) || 0);
      }
      const unlocked = new Set([0]);
      if (Array.isArray(raw.unlockedHeroes)) raw.unlockedHeroes.forEach(id => unlocked.add(id));
      else {
        for (const id of Object.keys(raw.rescued || {})) unlocked.add(Number(id));
        saved.records.forEach((r, i) => { if (r?.plays > 0) unlocked.add(i); });
        saved.bondExp.forEach((e, i) => { if (e > 0) unlocked.add(i); });
      }
      saved.unlockedHeroes = [...unlocked].filter(id => Number.isInteger(id) && heroes[id]).sort((a, b) => a - b);
      if (!saved.unlockedHeroes.includes(saved.lead)) saved.lead = 0;
      if (raw.runs == null && Array.isArray(raw.pair)) {
        // Previous runs were counted against two starters. Retain their progress but
        // compare times on the new nine-bell course separately.
        saved.runs = Math.round(saved.records.reduce((n,r) => n + r.plays, 0) / 2);
        saved.clears = Math.round(saved.records.reduce((n,r) => n + r.wins, 0) / 2);
        saved.records = saved.records.map(r => ({...r, previousTime: r.time, time: 0}));
      }
    }
  } catch {}
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(saved)); } catch {}
  }

  let screen = 'title', modal = '', battle, returnFocus, prev = performance.now();
  let demoLv = 1, previewHero = saved.lead, galleryHero = 0, galleryOrigin = 'title';
  let noticeUntil = 0, rescueUntil = 0, chatterUntil = 0;
  let stick = null, lastHit = -1, lastPaint = 0, slowUntil = 0;
  let lastSquadKey = '', lastObjectiveKey = '', lastRelicKey = '', lastFormKey = '';
  let newUnlocks = [], startRanks = [], endAt = 0;
  const isUnlocked = id => saved.unlockedHeroes.includes(id);

  function unlockHero(id) {
    if (!heroes[id] || isUnlocked(id)) return false;
    saved.unlockedHeroes.push(id);
    saved.unlockedHeroes.sort((a, b) => a - b);
    if (!newUnlocks.includes(id)) newUnlocks.push(id);
    save();
    return true;
  }
  const seenFinishers = new Set();
  const keys = new Set();
  const ui = $('#interface');
  const heroSelect = $('#heroes');
  const galleryEl = $('#gallery');
  const mute = $('[data-action=mute]');
  const full = $('[data-action=full]');
  const two = n => Math.floor(n).toString().padStart(2, '0');
  const time = n => `${two(n / 60)}:${two(n % 60)}`;
  const heroPic = i => assetPath(`assets/hero-${i}.webp`);
  const avatar = i => assetPath(`assets/avatar-${i}.webp`);
  const spritePic = i => assetPath(`assets/actors/${i}.png`);
  const picture = i => assetPath(`assets/memory-${i}.webp`);

  document.documentElement.style.setProperty('--court', `url("${new URL(assetPath('assets/court.webp'), document.baseURI).href}")`);
  decorate(ui);
  $('#trim').innerHTML = corner.repeat(4);

  $('#cast').innerHTML = heroes.map((hero, i) => `
    <button data-action="select" data-id="${i}" class="hero" style="--tint:${hero.color}">
      <img src="${avatar(i)}" alt="${hero.name}">
      <span class="role"></span>
      <span class="tag"><strong>${hero.name}</strong></span>
    </button>`).join('');

  const memberCard = $('#formation .member');
  const demoCanvas = $('#showcase');
  const demoButtons = [...document.querySelectorAll('#kit [data-action=demo]')];
  const castButtons = [...document.querySelectorAll('#cast .hero')];
  const modeButtons = [...document.querySelectorAll('.mode button')];
  const formButtons = [...document.querySelectorAll('#formations button')];

  function addBondExp(heroId, amount) {
    if (!heroes[heroId] || amount <= 0) return;
    saved.bondExp[heroId] += amount;
    save();
  }

  function renderFormation() {
    const hero = heroes[previewHero] || heroes[0], p = Cast[hero.id];
    const unlocked = isUnlocked(hero.id);
    const rank = bondRankOf(saved.bondExp[hero.id]);
    const tint = hero.color;
    memberCard.style.setProperty('--tint', tint);
    memberCard.classList.toggle('locked', !unlocked);
    memberCard.innerHTML = `
      <img src="${heroPic(hero.id)}" alt="${hero.name}">
      ${unlocked ? `<span class="rank-pill">絆 Lv.${rank}</span>` : '<span class="lock-seal"><b>未解放</b><small>助けると、選べるようになる</small></span>'}
      <span class="identity">
        <span class="weapon">${hero.title}</span>
        <strong>${hero.name}</strong>
        <small>${unlocked ? p.tagline : '鎖につかまっている'}</small>
      </span>`;
    castButtons.forEach((btn, i) => {
      const open = isUnlocked(i);
      const selected = previewHero === i;
      btn.classList.toggle('locked', !open);
      btn.dataset.slot = selected ? '0' : '';
      btn.setAttribute('aria-pressed', String(selected));
      btn.querySelector('.role').textContent = !open ? '未解放' : saved.lead === i ? '主人公' : '';
    });
    const kit = $('#kit');
    kit.style.setProperty('--tint', tint);
    kit.classList.toggle('locked', !unlocked);
    $('.showcase-lock').hidden = unlocked;
    for (const btn of demoButtons) {
      btn.disabled = !unlocked;
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.id) === demoLv));
    }
    $('#ability').innerHTML = unlocked ? `
      <strong>${icon(hero.weapon)}<span>${demoLv === 4 ? hero.evolvedName : hero.skill}</span><em class="attack-tag">${hero.attackTag}</em></strong>
      <p>${demoLv === 4 ? hero.tiers[3].replace('【覚醒】', '') : hero.description}</p>
      <div>${icon('heart')} HP ${hero.hp + 20 + (rank - 1) * 3}<span>${hero.leaderName}</span></div>
      <p>${hero.leaderDesc}</p>` : `
      <strong>${icon(hero.weapon)}<span>${hero.skill}</span><em class="attack-tag">${hero.attackTag}</em></strong>
      <p>${hero.description}</p>
      <p>ほかの主人公で出撃して、地図（M）で${hero.name}を選び、助けにいきましょう。一度助ければ、いつでも選べます。</p>`;
    const count = saved.unlockedHeroes.length;
    $('.departure-note').innerHTML = `<b>錠前を3つ開けて、ボスのノクティスを倒そう</b><span>${count < heroes.length
      ? '戦いの中で助けた仲間は、つぎから主人公に選べます' : '9人全員、主人公に選べます'}</span>`;
    $('.estimate').textContent = `選べる主人公　${count} / ${heroes.length}人　　／　　1回 10〜15分`;
    for (const btn of modeButtons) btn.setAttribute('aria-pressed', String((btn.dataset.id === '1') === saved.easy));
    const startBtn = $('#heroes [data-action=start]');
    startBtn.disabled = !unlocked;
    startBtn.innerHTML = unlocked ? `${icon('swords')}出撃する` : '助けると、選べます';
    if (unlocked) Renderer.showcase(demoCanvas, hero.id, demoLv, performance.now(), saved.calm);
  }

  function selectHero(i) {
    if (!heroes[i]) return;
    previewHero = i;
    if (isUnlocked(i)) {
      saved.lead = i;
      save();
    }
    renderFormation();
  }

  // 難しさは、いつ変えてもいい。戦いの途中なら、その場で効く。
  function setEasy(on) {
    saved.easy = on;
    if (battle) battle.easy = on;
    if (screen === 'heroes') renderFormation();
    save();
  }

  // --- キャラクター図鑑 ---
  function renderGallery() {
    const h = heroes[galleryHero], p = Cast[galleryHero];
    const unlocked = isUnlocked(h.id);
    const exp = saved.bondExp[h.id], rank = bondRankOf(exp);
    const from = BOND_THRESHOLDS[rank - 1], to = BOND_THRESHOLDS[rank];
    const ratio = !unlocked ? 0 : to ? (exp - from) / (to - from) : 1;
    const drawn = unlocked && rank >= PICTURE_RANK;
    const bonus = `HP +${(rank - 1) * 3} ／ 攻撃力 +${Number(((rank - 1) * .8).toFixed(1))}%`;
    $('#gal-body').innerHTML = `
      <div class="gal-hero-view" style="--tint:${h.color};--face:${p.face}%">
        <div class="gal-portrait${unlocked ? '' : ' locked'}">
          <img src="${heroPic(h.id)}" alt="${h.name}">
          ${unlocked ? '' : '<span class="lock-seal"><b>未解放</b><small>助けると、選べるようになる</small></span>'}
          <div class="gal-quote"><strong>${h.name}</strong><span>${h.title}</span><p>${unlocked ? p.tagline : '鎖につかまっている'}</p></div>
        </div>
        <div class="gal-detail">
          <div class="gal-strip">${heroes.map(x => `
            <button class="gal-thumb${isUnlocked(x.id) ? '' : ' locked'}" data-action="gal-hero" data-id="${x.id}" aria-pressed="${x === h}" style="--tint:${x.color}" title="${x.name}${isUnlocked(x.id) ? '' : '（未解放）'}">
              <img src="${avatar(x.id)}" alt="${x.name}">
            </button>`).join('')}</div>
          <div class="gal-profile">
            ${unlocked ? `<div class="gal-tags"><span>年齢：${p.age}</span><span>種族：${p.race}</span><span>身長：${p.height}</span></div>
            <div class="gal-meta-grid">
              <div><b>好きなもの</b>${p.likes}</div>
              <div><b>苦手なもの</b>${p.dislikes}</div>
            </div>` : ''}
            <div class="gal-weapon"><strong>${icon(h.weapon)}${h.skill}</strong><em class="attack-tag">${h.attackTag}</em></div>
            <ol class="gal-tiers">${h.tiers.map((text, i) => `<li${i === 3 ? ' class="awake"' : ''}><b>${i === 3 ? '覚醒' : 'Lv.' + (i + 1)}</b><span>${
              i === 3 ? `<strong>${h.evolvedName}</strong>${text.replace('【覚醒】', '')}` : text}</span></li>`).join('')}</ol>
            <p class="gal-leader"><b>先頭に立つと</b>【${h.leaderName}】${h.leaderDesc}</p>
          </div>
          <div class="gal-bond-box">
            <div class="gal-bond-head">
              <strong>${icon('heart')}${unlocked ? `絆ランク Lv.${rank} / 5` : '未解放'}</strong>
              <span>${!unlocked ? '戦いの中で助けると、絆を深められる' : rank > 1 ? `ずっとつづく力：${bonus}` : 'いっしょに戦うと、絆が深まる'}</span>
            </div>
            <div class="gal-bond-bar"><i style="transform:scaleX(${ratio})"></i></div>
            <button class="gal-picture${drawn ? '' : ' locked'}" data-action="picture" data-id="${h.id}" ${drawn ? '' : 'disabled'}>
              <img src="${picture(h.id)}" alt="">
              <span>${drawn ? `${icon('full')}大きく見る` : `絆 Lv.${PICTURE_RANK} で、イラストが見られる`}</span>
            </button>
          </div>
        </div>
      </div>`;
  }

  function openGallery(origin = 'title', heroId = null) {
    galleryOrigin = origin;
    if (Number.isInteger(heroId) && heroes[heroId]) galleryHero = heroId;
    navigate('gallery');
    renderGallery();
  }

  function openPicture(id) {
    if (!heroes[id] || !isUnlocked(id) || bondRankOf(saved.bondExp[id]) < PICTURE_RANK) return;
    dialog('picture', heroes[id].name, 'Illustration', `<img class="picture" src="${picture(id)}" alt="${heroes[id].name}のイラスト">`);
  }

  function refreshAudio() {
    const quiet = saved.mute || !(saved.music || saved.effects);
    mute.innerHTML = icon(quiet ? 'muted' : 'audio');
    mute.setAttribute('aria-label', mute.title = quiet ? '音を出す' : 'ミュート');
    Sounds.setVolume(saved.mute ? 0 : saved.music / 100, saved.mute ? 0 : saved.effects / 100);
    game.classList.toggle('calm', saved.calm);
    if (battle) battle.autoBurst = saved.autoBurst;
  }
  refreshAudio();
  full.hidden = !document.fullscreenEnabled;
  document.addEventListener('fullscreenchange', () => {
    full.innerHTML = icon(document.fullscreenElement ? 'exit' : 'full');
    full.setAttribute('aria-label', full.title = document.fullscreenElement ? '全画面を解除' : '全画面');
    resize();
  });
  panel.addEventListener('input', e => {
    const el = e.target;
    if (el.type === 'range') {
      saved[el.name] = Number(el.value);
      el.nextElementSibling.value = el.value + '%';
      panel.querySelector('[name=mute]').checked = saved.mute = false;
    } else if (el.type === 'checkbox') saved[el.name] = el.checked;
    else if (el.name === 'fxLevel') saved.fxLevel = Number(el.value);
    else if (el.name === 'easy') setEasy(el.value === '1');
    refreshAudio();
    save();
  });
  panel.addEventListener('change', e => { if (e.target.name === 'effects') Sounds.play('select'); });

  function options() {
    const slider = (key, name) => `<label class="row">${name}<input name="${key}" type="range" min="0" max="100" value="${saved[key]}"><output>${saved[key]}%</output></label>`;
    const check = (key, name) => `<label class="row">${name}<input name="${key}" type="checkbox" ${saved[key] ? 'checked' : ''}></label>`;
    const select = (key, name, labels) => `<label class="row">${name}<select name="${key}">${labels.map((n, i) =>
      `<option value="${i}" ${Number(saved[key]) === i ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
    dialog('options', '設定', 'Settings', select('easy', '難しさ', ['ふつう', 'やさしい']) +
      '<p class="row-note">「やさしい」は、受けるダメージが半分。<span>倒れても、立ち上がれます。</span><span>戦いの途中でも、変えられます。</span></p>' +
      slider('music', 'BGM 音量') + slider('effects', '効果音量') +
      check('mute', 'ミュート') + check('numbers', 'ダメージ数値を表示') +
      select('fxLevel', '仲間の攻撃演出', ['控えめ', '標準', 'くっきり']) +
      check('autoBurst', '連携奥義を自動で発動する') + check('calm', '画面のゆれと演出をひかえめにする'));
  }

  function help() {
    dialog('help', '遊び方', 'How to play', `<div class="how">
      ${icon('dash')}<p><b>矢印 / WASD / ドラッグ</b>で移動。攻撃は自動。赤い円が出たら逃げて、<b>Space</b>でダッシュ。<b>F</b>の奥義は、敵の弾も消せる。</p>
      ${icon('heart')}<p><b>地図（M）</b>で助けたい人を選び、緑の円の中で鎖を3本切る。助けた人はいっしょに戦ってくれて、<b>つぎから主人公に選べる</b>。</p>
      ${icon('thread')}<p><b>1・4・7分</b>に仲間の枠がふえて、最大5人。<b>2・5・8分</b>に青い小鳥が来る。3回追いつくと、宝箱がもらえる。</p>
      ${icon('altar')}<p><b>3・6・9分</b>に来る鍵番を倒して、鍵をもらう。錠前は、<b>仲間とふたり</b>なら開けられる。三つ開けると<b>ボスのノクティス</b>が来る。倒せば勝ち。結界は、光の糸かダッシュで切れる。</p>
      ${icon('spread')}<p><b>Q 並走</b>は横にならんで守りが固い。<b>E 展開</b>は錠前や結界を囲む。<b>R 突撃</b>は速く、攻撃も速い。<b>Tab / 1〜5</b>で先頭を交代。</p>
      ${icon('crown')}<p>いっしょに戦うほど<b>絆</b>が深まって、ずっと強くなる。絆 Lv.${PICTURE_RANK} になると、図鑑でイラストが見られる。</p>
    </div><p class="hint">Esc・P で一時停止<br>カードは 1〜3 のキーでも選べる<br><span>むずかしいときは、設定で「やさしい」に。</span><span>倒れても、立ち上がれる</span></p>`);
  }

  function records() {
    const pictures = heroes.filter(h => isUnlocked(h.id) && bondRankOf(saved.bondExp[h.id]) >= PICTURE_RANK).length;
    dialog('records', '戦績', 'Battle Records', `<div class="metrics">
      <div>主人公<b>${saved.unlockedHeroes.length} / 9</b></div>
      <div>出撃<b>${saved.runs}</b></div>
      <div>勝利<b>${saved.clears}</b></div>
      <div>イラスト<b>${pictures} / 9</b></div>
    </div><div class="record-list">${saved.records.map((r, i) => `<div class="record">
      <img src="${avatar(i)}" alt="">
      <span class="record-name" style="--tint:${heroes[i].color}">${heroes[i].name}<small class="rec-lv">${isUnlocked(i) ? `絆Lv.${bondRankOf(saved.bondExp[i])}` : '未解放'}</small></span>
      <div>${!isUnlocked(i) ? 'まだ助けていない' : r.plays ? `いちばん多く倒した数 ${r.best}<br>${r.time ? `いちばん早い勝利 ${time(r.time)}` : r.wins ? '勝利あり（前の版）' : 'まだ勝っていない'}` : '記録なし'}</div>
    </div>`).join('')}</div>`);
  }

  function metrics() {
    return `<div class="metrics">
      <div>${{ won: 'クリア時間', lost: '戦った時間' }[battle.state] || '経過時間'}<b>${time(battle.time)}</b></div>
      <div>倒した数<b>${battle.kills}</b></div>
      <div>最大コンボ<b>${battle.maxCombo}</b></div>
      <div>パーティ<b>${battle.squad.length}人</b></div>
    </div>`;
  }

  function buildRelicsHtml() {
    const owned = Object.entries(battle.relics).filter(([, lv]) => lv > 0);
    if (!owned.length) return '';
    return `<div class="powers">${owned.map(([id, lv]) => {
      const r = relicMap[id];
      return `<span class="power" style="--tint:${r.color}" title="${r.name} Lv.${lv}：${r.desc}">${icon(r.icon)}<b>${lv}</b></span>`;
    }).join('')}</div>`;
  }

  function button(action, symbol, label, kind = 'secondary') {
    return `<button class="${kind}" data-action="${action}" data-icon="${symbol}">${label}</button>`;
  }

  function performanceList() {
    const total = battle.squad.reduce((n, m) => n + m.damage, battle.teamDamage) || 1;
    return `<div class="contributions">${battle.squad.map(m => {
      const h = heroes[m.heroId], share = Math.round(m.damage / total * 100);
      return `<div class="contributor" style="--tint:${h.color}">
        <img src="${avatar(h.id)}" alt="">
        <div><b>${h.name}　${m.weaponLv === 4 ? h.evolvedName : h.skill + ' Lv.' + m.weaponLv}<em>${h.attackTag}</em></b>
        <small>${h.description}</small><span><i style="width:${share}%"></i></span></div>
        <strong>${share}%<small>${m.kills} 体</small></strong>
      </div>`;
    }).join('')}<p>与えたダメージの割合　／　光の糸・奥義・宝物など ${Math.round(battle.teamDamage / total * 100)}%</p></div>`;
  }

  function openMap() {
    if (!battle || battle.state !== 'playing') return;
    const W = Battle.WORLD;
    const pos = o => `left:${50 + 50*o.x/W.x}%;top:${50 + 50*o.y/W.y}%`;
    const pin = (o, cls, name, char) => `<i class="pin ${cls}" title="${name}" style="${pos(o)}">${char}</i>`;
    const b = battle;
    const rescues = b.squad.length < 5 && !b.boss ? b.rescues.filter(r => !r.done) : [];
    const tracked = rescues.find(r => r.heroId === b.trackId);
    const hint = b.boss ? 'ノクティスの結界は、光の糸かダッシュで切れる' : b.squad.length >= 5 ? 'パーティは5人でいっぱい。錠前を開けて、ボスを倒そう' :
      b.canRescue ? '助けたい人を選ぶと、矢印で案内します' : `仲間の枠は、つぎは ${[1,4,7].find(i => i > b.bell)} 分にふえる。先に行き先を選んでおけます`;
    const map = `<p class="map-hint">${hint}</p><div class="world-map">
      ${Battle.ZONES.map(z=>`<span class="map-zone" style="${pos(z)};--tint:${z.accent}">${z.name}</span>`).join('')}
      ${b.shrines.filter(s=>!s.used).map(s=>pin(s,'shrine','ほこら','†')).join('')}
      ${b.altars.map(a=>pin(a, 'altar' + (a.done?' done':''),a.reward, a.done ? '✓' : '◆')).join('')}
      ${b.chests.map(c=>pin(c,'treasure','宝箱','▣')).join('')}
      ${b.escort?pin(b.escort,'bird','青い小鳥','✦'):''}
      ${b.guard?pin(b.guard,'king',b.guard.name,'♜'):''}
      ${b.boss?pin(b.boss,'king','ノクティス','♛'):''}
      ${rescues.map(r=>{
        const h = heroes[r.heroId], locked = !isUnlocked(h.id);
        return `<button class="pin ally${locked ? ' new-unlock' : ''}" aria-pressed="${tracked === r}" data-action="track" data-id="${h.id}" style="${pos(r)};--tint:${h.color}" title="${h.name}・${h.skill}${locked ? '（助けると、主人公に選べる）' : ''}"><img src="${avatar(h.id)}" alt="">${locked ? '<em>未解放</em>' : ''}<b>${h.name}</b></button>`;
      }).join('')}
      ${pin(b.player,'me','現在地','▲')}
    </div><p class="map-legend"><span>▲ 現在地</span><span>◆ 錠前 ${b.altarsCleared}/3</span><span>† ほこら</span><span>▣ 宝箱</span></p>
    <div class="map-brief">${tracked ? `${heroes[tracked.heroId].name}へ案内中　／　${heroes[tracked.heroId].skill}（${heroes[tracked.heroId].attackTag}）${!isUnlocked(tracked.heroId) ? '　★助けると、主人公に選べる' : ''}` : `助けた人 ${b.squad.length-1}/4　　鍵 ${b.keys}　　小鳥 ${b.songs}/3`}</div>
    <div class="actions"><div class="pair">${button('untrack','thread','自動案内','')}${button('resume','play','もどる','')}</div></div>`;
    dialog('map','地図','Map',map);
  }

  function pause() {
    if (battle.state !== 'playing') return;
    dialog('pause', '一時停止', 'Pause', metrics() + performanceList() + buildRelicsHtml() + `<div class="actions">
      ${button('resume', 'play', 'つづける', 'primary')}
      ${button('map', 'altar', '地図をひらく')}
      <div class="pair">${button('options', 'gear', '設定', '')}${button('help', 'book', '遊び方', '')}</div>
      ${button('retry', 'retry', 'やり直す')}
      <div class="pair">${button('heroes', 'swords', '主人公選択', '')}${button('title', 'home', 'タイトルへ', '')}</div></div>`);
  }

  function openChoiceModal() {
    const isChest = battle.choiceSource === 'chest';
    const cards = battle.choices.map((c, i) => `
      <button class="choice rarity-${c.rarity}" data-action="upgrade" data-id="${i}" style="--tint:${c.color}">
        ${c.kind === 'weapon' ? `<img class="card-face" src="${avatar(c.heroId)}" alt="">` : icon(c.icon)}
        <span class="card-badge">${c.badge}</span>
        <strong>${c.name}</strong>
        <p>${c.description}</p>
        <kbd>${i + 1}</kbd>
      </button>`).join('');
    dialog('choice', isChest ? '宝箱' : 'レベルアップ', isChest ? 'Treasure' : `Level ${battle.level}`,
      `<p class="summary">${isChest ? 'ひとつ選んで、もっていこう' : '強くするものを、ひとつ選ぼう'}</p><div id="choices">${cards}</div>`);
  }

  function openShrineModal() {
    const cards = Battle.SHRINE_PACTS.map((p, i) => `
      <button class="choice pact" data-action="shrine" data-id="${i}" style="--tint:${p.color}">
        ${icon(p.icon)}
        <span class="card-badge">ほこら</span>
        <strong>${p.name}</strong>
        <p class="pact-up">${p.up}</p>
        <p class="pact-down">${p.down}</p>
        <kbd>${i + 1}</kbd>
      </button>`).join('');
    dialog('shrine', '道ばたのほこら', 'Wayside Shrine',
      `<p class="summary">お願いごとは、ひとつだけ</p>
      <div id="choices">${cards}</div>
      <div class="actions">${button('skip-shrine', 'close', 'なにも頼まない')}</div>`);
  }

  function end() {
    const win = battle.state === 'won';
    const record = saved.records[battle.heroId];
    saved.runs++;
    record.plays++;
    record.best = Math.max(record.best, battle.kills);
    if (win) {
      saved.clears++;
      record.wins++;
      record.time = Math.min(record.time || Infinity, battle.time);
    }
    // いっしょに戦った全員の絆が深まる。知らせは、出撃したときのランクと比べて出す。
    const team = battle.squad.map(m => m.heroId);
    for (const id of team) {
      addBondExp(id, (win ? (id === battle.heroId ? 45 : 35) : 18) + Math.min(20, Math.floor(battle.kills / 15)));
    }
    const rankUps = team.filter(id => bondRankOf(saved.bondExp[id]) > startRanks[id]);
    const drawn = rankUps.filter(id => startRanks[id] < PICTURE_RANK);
    save();

    const squadSprites = battle.squad.map(m =>
      `<img class="result-art" src="${spritePic(m.heroId)}" alt="${heroes[m.heroId].name}">`
    ).join('');
    const names = (ids, more = () => '') => ids.map((id, i) =>
      `<i>${heroes[id].name}${more(id)}${i < ids.length - 1 ? '・' : ''}</i>`).join('');
    const unlockNote = newUnlocks.length
      ? `<p class="unlock-note">${icon('swords')}<span>${names(newUnlocks)}を、主人公に選べるようになりました！</span></p>` : '';
    const rankNote = rankUps.length
      ? `<p class="rank-up-note">${icon('heart')}<span>絆が深まった：${names(rankUps, id => `（Lv.${bondRankOf(saved.bondExp[id])}）`)}</span></p>` : '';
    const drawnNote = drawn.length
      ? `<p class="unlock-note">${icon('full')}<span>${names(drawn)}のイラストが、図鑑で見られます</span></p>` : '';
    const hint = battle.squad.length < 2 ? '鎖は1本ずつ切れる。赤い円が見えたら、緑の円の外へ逃げても大丈夫。'
      : battle.boss ? '結界は、「展開」の光の糸か、ダッシュで切れる。奥義で、敵の弾を消そう。'
      : 'HPがへったら、地図の「†」のほこらへ。「ひとやすみ」で、HPが40%もどる。';
    dialog(battle.state, win ? 'ボスを倒した！' : 'ゲームオーバー', win ? 'Victory' : 'Defeat',
      `<div class="result-duo">${squadSprites}</div>
      ${metrics()}${unlockNote}${rankNote}${drawnNote}${win ? '' : `<p class="loss-note">${hint}</p>`}
      ${performanceList()}${buildRelicsHtml()}<div class="actions">
      ${button('retry', 'retry', 'もう一度', 'primary')}
      ${win ? '' : button('retry-easy', 'heart', 'やさしくして、もう一度') + '<p class="easy-note">受けるダメージが半分になり、倒れても立ち上がれます</p>'}
      <div class="pair">${button('gallery', 'heart', 'キャラクター', '')}${button('heroes', 'swords', '主人公選択', '')}</div>
      ${button('title', 'home', 'タイトルへ')}</div>`);
  }

  function dialog(view, title, en, content) {
    if (!modal) returnFocus = document.activeElement;
    modal = panel.dataset.view = view;
    const canClose = ['options', 'help', 'records', 'pause', 'map', 'picture'].includes(view);
    panel.innerHTML = `${canClose ? '<button data-action="close" class="dismiss" data-icon="close" aria-label="閉じる"></button>' : ''}
      <h2 id="heading"><small>${en}</small><span class="decorated">${title}</span></h2>${content}`;
    decorate(panel);
    overlay.hidden = false;
    ui.inert = true;
    panel.focus({ preventScroll: true });
    panel.scrollTop = 0;
    Sounds.setMode(['won', 'lost'].includes(view) ? 'end' : screen === 'battle' ? 'pause' : 'menu');
    if (view !== 'choice' && view !== 'shrine') clearMovement();
  }

  function hideModal() {
    overlay.hidden = true;
    ui.inert = false;
    modal = '';
    panel.innerHTML = '';
    if (screen !== 'battle') returnFocus?.focus?.({ preventScroll: true });
    returnFocus = null;
    Sounds.setMode(screen === 'battle' ? 'battle' : 'menu');
    prev = performance.now();
  }

  function close() {
    if (['choice', 'shrine', 'lost', 'won'].includes(modal)) return;
    if (screen === 'battle' && modal !== 'pause' && modal !== 'map') pause();
    else hideModal();
  }

  function navigate(next) {
    screen = game.dataset.screen = next;
    hideModal();
    clearMovement();
    $('#title').hidden = next !== 'title';
    heroSelect.hidden = next !== 'heroes';
    galleryEl.hidden = next !== 'gallery';
    $('#hud').hidden = $('#field').hidden = next !== 'battle';
    if (next !== 'battle') battle = null;
    if (next === 'heroes') {
      previewHero = isUnlocked(saved.lead) ? saved.lead : 0;
      renderFormation();
      castButtons[previewHero]?.focus({ preventScroll: true });
    }
    resize();
  }

  const hud = {
    squadBar: $('#squad-bar'),
    hpFill: $('.hp i'),
    hpText: $('.hp b'),
    xpFill: $('.xp i'),
    lvl: $('#lvl'),
    combo: $('#combo'),
    auraLine: $('#aura-line'),
    zone: $('#zone'),
    stage: $('#stage'),
    altars: $('#altars'),
    channel: $('#channel'),
    channelText: $('#channel b'),
    channelFill: $('#channel i'),
    boss: $('#boss'),
    bossFill: $('#boss i'),
    bossText: $('#boss b'),
    clock: $('#clock'),
    count: $('#count'),
    notice: $('#notice'),
    rescueBanner: $('#rescue-banner'),
    chatter: $('#chatter'),
    finisher: $('#finisher'),
    finisherImgs: [...document.querySelectorAll('#finisher img')],
    finisherText: $('#finisher span'),
    instructions: $('#instructions'),
    guide: $('#guide'),
    tip: $('#tip'),
    stick: $('#stick'),
    relics: $('#relics'),
    dash: $('#dash'),
    dashCount: $('#dash b'),
    burst: $('#burst'),
    burstCount: $('#burst b')
  };
  hud.count.innerHTML = icon('skull') + '<b>0</b>';

  function notify(message, seconds = 2.8) {
    hud.notice.textContent = message;
    hud.notice.hidden = false;
    noticeUntil = battle.time + seconds;
    hud.notice.classList.add('show');
  }

  function showChatter(who, text, seconds = 4.2) {
    const h = heroes[who];
    if (!h || !text) return;
    if (battle.time < rescueUntil) return;
    hud.chatter.hidden = false;
    hud.chatter.style.setProperty('--tint', h.color);
    hud.chatter.querySelector('img').src = avatar(who);
    hud.chatter.querySelector('b').textContent = h.name;
    hud.chatter.querySelector('b').style.color = h.color;
    hud.chatter.querySelector('p').textContent = text;
    chatterUntil = battle.time + seconds;
    hud.chatter.classList.add('show');
  }

  function showRescueBanner(info, unlockedNow = false) {
    hud.chatter.classList.remove('show');
    hud.rescueBanner.hidden = false;
    hud.rescueBanner.style.setProperty('--tint', info.color);
    hud.rescueBanner.querySelector('img').src = avatar(info.heroId);
    hud.rescueBanner.querySelector('strong').textContent = `${info.name}が、仲間になった！（${battle.squad.length} / 5）`;
    if (unlockedNow) hud.rescueBanner.querySelector('strong').insertAdjacentHTML('beforeend', '<em>★主人公に選べます</em>');
    hud.rescueBanner.querySelector('p').textContent = info.line;
    rescueUntil = battle.time + 4.4;
    hud.rescueBanner.classList.add('show');
  }

  // 二人の顔がならぶ切り抜き。連携奥義とボスの登場で使う。
  function cutIn(kind, left, right, title) {
    if (saved.calm) return;
    hud.finisher.classList.remove('active');
    void hud.finisher.offsetWidth;
    hud.finisher.dataset.kind = kind;
    [left, right].forEach((side, i) => {
      hud.finisherImgs[i].src = side.pic;
      hud.finisherImgs[i].style.setProperty('--face', side.face + '%');
    });
    hud.finisherText.innerHTML = title;
    hud.finisher.style.setProperty('--lead', left.color);
    hud.finisher.style.setProperty('--partner', right.color);
    slowUntil = performance.now() + 420;
    hud.finisher.classList.add('active');
  }
  const faceOf = id => ({ pic: heroPic(id), face: Cast[id].face, color: heroes[id].color });
  const bossFace = { pic: assetPath('assets/portrait-noctis.webp'), face: 27, color: '#8f2bd6' };

  // おなじ二人の切り抜きは、一回の戦いで一度だけ。
  function triggerFinisher() {
    if (battle.state === 'won' || !battle.partner) return;
    const pair = [battle.player.heroId, battle.partner.heroId], key = pair.slice().sort().join('-');
    if (seenFinishers.has(key)) return;
    seenFinishers.add(key);
    cutIn('duo', ...pair.map(faceOf), `<b>連携奥義</b>${heroes[pair[0]].name} × ${heroes[pair[1]].name}`);
  }
  hud.finisher.addEventListener('animationend', e => e.currentTarget.classList.remove('active'));

  function start() {
    if (screen === 'heroes' && !isUnlocked(previewHero)) return;
    newUnlocks = [];
    seenFinishers.clear();
    battle = new Battle(saved.lead);
    battle.autoBurst = saved.autoBurst;
    battle.easy = saved.easy;
    startRanks = saved.bondExp.map(bondRankOf);
    battle.applyBonds(startRanks);
    endAt = 0;
    lastHit = -1;
    slowUntil = 0;
    noticeUntil = rescueUntil = chatterUntil = 0;
    lastSquadKey = '';
    lastObjectiveKey = '';
    lastRelicKey = '';
    lastFormKey = '';
    hud.finisher.classList.remove('active');
    hud.rescueBanner.hidden = true;
    hud.rescueBanner.classList.remove('show');
    hud.chatter.hidden = true;
    hud.chatter.classList.remove('show');
    navigate('battle');
    Renderer.resetCamera(battle);
    Sounds.play('start');
    notify('鎖につかまった仲間を、助けにいこう', 3.6);
    draw();
  }

  function getMoveInput() {
    const held = (a, b) => Number(keys.has(a) || keys.has(b));
    return [
      stick?.dx ?? (held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft')),
      stick?.dy ?? (held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp'))
    ];
  }

  function doDash() {
    if (modal || !battle) return;
    const [dx, dy] = getMoveInput();
    if (battle.dash(dx, dy)) draw();
  }

  function doBurst() {
    if (modal || !battle) return;
    if (battle.burst()) draw();
  }

  function chooseCard(i) {
    if (!battle || !battle.choose(i)) return;
    hideModal();
    draw();
  }

  function chooseShrine(i) {
    if (!battle || !battle.chooseShrine(i)) return;
    hideModal();
    draw();
    if (battle.state === 'choice') openChoiceModal();
  }

  function skipShrine() {
    if (!battle || !battle.skipShrine()) return;
    hideModal();
    draw();
  }

  function updateHudState() {
    const write = (el, val) => { if (el.textContent !== String(val)) el.textContent = val; };

    const squadKey = `${battle.leaderIndex}|` + battle.squad.map(m => `${m.heroId}:${m.weaponLv}`).join(',');
    if (lastSquadKey !== squadKey) {
      lastSquadKey = squadKey;
      hud.squadBar.innerHTML = battle.squad.map((m, idx) => {
        const h = heroes[m.heroId];
        const active = idx === battle.leaderIndex;
        const lvTag = m.weaponLv >= 4 ? '★' : `Lv${m.weaponLv}`;
        return `<button class="sq-unit${active ? ' lead' : ''}" data-action="leader" data-id="${idx}" style="--tint:${h.color}" title="${h.name}・${h.skill}　${h.description}">
          <img src="${avatar(m.heroId)}" alt="${h.name}">
          <span class="sq-lv">${lvTag}</span><span class="weapon-mark">${icon(h.weapon)}</span>
          <kbd>${idx + 1}</kbd>
        </button>`;
      }).join('');
    }
    const leadHero = battle.leaderHero;
    write(hud.auraLine, battle.overdrive > 0
      ? `★ みんなで全力！　あと ${Math.ceil(battle.overdrive)}秒`
      : `${leadHero.name}　${leadHero.skill}　／　${leadHero.leaderName}`);
    hud.auraLine.classList.toggle('od', battle.overdrive > 0);

    write(hud.zone, battle.boss ? `ボス戦　・　結界 ${battle.boss.phase} / 3` : battle.zone.name);
    const boss = battle.boss, guard = battle.guard, focus = battle.focus;
    const bossBar = boss || guard;
    const shielded = boss && boss.shield > 0;
    const rescue = focus?.heroId != null;
    const tick = Math.ceil(battle.nextBell);
    hud.altars.hidden = !!bossBar || !!focus;
    hud.boss.hidden = !bossBar;
    hud.channel.hidden = !focus;
    if (bossBar) {
      hud.boss.classList.toggle('shielded', !!shielded);
      const ratio = shielded ? boss.shield : bossBar.hp / bossBar.maxHp;
      hud.bossFill.style.transform = `scaleX(${Math.max(0, Math.min(1,ratio))})`;
      write(hud.bossText, `${shielded ? '結界' : bossBar.name}　${Math.ceil(ratio*100)}%`);
    }
    if (focus) {
      const hurt = rescue && focus.hurtUntil > battle.time;
      const blocked = rescue && focus.guard?.hp > 0;
      hud.channel.classList.toggle('interrupted', !!hurt);
      hud.channel.classList.toggle('rescuing', rescue);
      const target = rescue ? heroes[focus.heroId].name + '　鎖 ' + focus.chains + '/3' : '錠前　' + focus.reward;
      write(hud.channelText, `${target}　${hurt ? 'いたっ！ すこし戻った' : blocked ? '番兵を倒そう' : Math.floor(focus.progress*100)+'%'}`);
      hud.channelFill.style.transform = `scaleX(${focus.progress})`;
    }
    if (boss) {
      write(hud.stage, shielded ? 'ノクティスの結界を破る' : 'ノクティス　' + (boss.pattern || ''));
    } else if (guard) {
      write(hud.stage,'鍵番を倒して、鍵をもらう');
    } else if (battle.escort && !focus) {
      write(hud.stage, `小鳥を追いかける　${battle.escort.notes}/3　あと ${Math.ceil(battle.escort.until-battle.time)}秒`);
    } else {
      const clock = battle.nextBell > 0 ? `${battle.nextEvent}まで ${tick}秒` : '錠前へ向かおう';
      write(hud.stage, `錠前 ${battle.altarsCleared}/3　${clock}`);
    }
    if (!hud.altars.hidden) {
      const key = `${battle.bell}-${battle.keys}-${battle.squad.length}`;
      if (lastObjectiveKey !== key) {
        lastObjectiveKey = key;
        hud.altars.innerHTML = `<span>仲間 ${battle.squad.length} / ${battle.capacity}</span>` +
          Array.from({length:9}, (_,i) => `<span class="pip${i < battle.bell ? ' done' : i === battle.bell ? ' active' : ''}"></span>`).join('') +
          `<span>鍵 ${battle.keys}</span>`;
      }
    }
    const guide = (line, tip) => {
      hud.instructions.hidden = false;
      write(hud.guide, line);
      write(hud.tip, tip);
    };
    hud.instructions.hidden = true;
    if (shielded) {
      guide(battle.partner ? '「展開」で、ノクティスを光の糸にはさむ' : 'ダッシュで結界を切る', 'ノクティスに向かってダッシュしても、結界はけずれる');
    } else if (rescue) {
      const guardAlive = focus.guard?.hp > 0;
      const hit = focus.hurtUntil > battle.time;
      guide(hit ? 'あたると、すこし戻る　切った鎖は、切れたまま' : guardAlive ? '番兵を倒すと、最後の鎖が切れる' : '緑の円の中にいると、鎖が切れていく',
        hit ? 'あぶないときは、円の外へ逃げて大丈夫' : guardAlive ? '攻撃は自動　近くで動きつづけよう' : '赤い円が出たら、よける');
    } else if (focus) {
      guide('円の中で、錠前を開ける', '「展開」で錠前を光の糸にはさむと、早く開く');
    } else if (battle.canSeal) {
      guide('鍵がある　錠前を開けにいこう', '金色の矢印の先へ　／　錠前ごとに、もらえる力がちがう');
    } else if (battle.keys > 0 && battle.squad.length < 2) {
      guide('錠前は大きくて、ひとりでは回らない', '先に、だれかを助けよう');
    } else if (battle.canRescue && !guard && !battle.escort) {
      const h = heroes[battle.trackId];
      if (h) guide(h.name + 'を助けにいく', `${h.skill}　${h.description}`);
      else if (battle.time < 25 || !battle.partner) guide('地図で助けたい人を選び、緑の円へ', '矢印・WASD・ドラッグで移動　／　攻撃は自動');
      else if (battle.nextBell >= 48) guide('もうひとり、助けられる', '地図で、行き先を選ぼう');
    }
    const squadButtons = hud.squadBar.children;
    for (let i = 0; i < squadButtons.length; i++) {
      squadButtons[i].classList.toggle('casting', battle.squad[i].cast > .12);
    }

    if (lastFormKey !== battle.formation) {
      lastFormKey = battle.formation;
      for (const btn of formButtons) {
        btn.setAttribute('aria-pressed', String(btn.dataset.mode === battle.formation));
      }
    }

    const relicKey = Object.entries(battle.relics).filter(([, lv]) => lv > 0).map(([k, v]) => k + v).join(',');
    if (lastRelicKey !== relicKey) {
      lastRelicKey = relicKey;
      hud.relics.innerHTML = buildRelicsHtml();
    }
  }

  function draw() {
    Renderer.draw(battle, saved, lastHit);
    const pct = (el, v) => { el.style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`; };
    const write = (el, val) => { if (el.textContent !== String(val)) el.textContent = val; };
    pct(hud.hpFill, battle.hp / battle.maxHp);
    pct(hud.xpFill, battle.xp / battle.nextXp);
    write(hud.hpText, `${Math.ceil(battle.hp)} / ${battle.maxHp}`);
    write(hud.lvl, `Lv.${battle.level}`);
    hud.combo.hidden = battle.combo < 3;
    if (battle.combo >= 3) write(hud.combo, `${battle.combo} HIT`);
    write(hud.clock, time(battle.time));
    write(hud.count.lastElementChild, battle.kills);

    hud.dash.style.setProperty('--cd', (battle.dashCooldown / battle.dashMax) + 'turn');
    hud.dash.classList.toggle('ready', battle.dashCooldown === 0);
    write(hud.dashCount, battle.dashCooldown > 0 ? Math.ceil(battle.dashCooldown) : '');

    const ready = battle.charge >= 1 - 1e-9;
    hud.burst.style.setProperty('--fill', Math.min(1, battle.charge) + 'turn');
    hud.burst.classList.toggle('ready', ready);
    write(hud.burstCount, ready ? '満' : Math.floor(battle.charge * 100) + '%');

    updateHudState();

    if (battle.time > noticeUntil && hud.notice.classList.contains('show')) hud.notice.classList.remove('show');
    if (battle.time > rescueUntil && hud.rescueBanner.classList.contains('show')) hud.rescueBanner.classList.remove('show');
    if (battle.time > chatterUntil && hud.chatter.classList.contains('show')) hud.chatter.classList.remove('show');
  }

  function act(action, i, el) {
    if (!['dash', 'burst'].includes(action)) {
      Sounds.play(['select', 'demo', 'mode', 'formation', 'leader', 'gal-hero'].includes(action) ? 'select' : 'click');
    }
    switch (action) {
      case 'heroes': case 'title': navigate(action); break;
      case 'gallery': openGallery(screen === 'battle' ? 'title' : screen, saved.lead); break;
      case 'profile': openGallery('heroes', previewHero); break;
      case 'gallery-back': navigate(galleryOrigin); break;
      case 'gal-hero': galleryHero = i; renderGallery(); break;
      case 'picture': openPicture(i); break;
      case 'demo': demoLv = i === 4 ? 4 : 1; renderFormation(); break;
      case 'mode': setEasy(i === 1); break;
      case 'map': openMap(); break;
      case 'track':
        if (battle && heroes[i]) {
          battle.trackId = i;
          hideModal();
          notify(`${heroes[i].name}を助けにいこう`, 2.4);
          draw();
        }
        break;
      case 'untrack': if (battle) { battle.trackId = null; hideModal(); draw(); } break;
      case 'select': selectHero(i); break;
      case 'start': case 'retry': start(); break;
      case 'retry-easy': setEasy(true); start(); break;
      case 'dash': doDash(); break;
      case 'burst': doBurst(); break;
      case 'formation': if (battle && el?.dataset.mode) { battle.setFormation(el.dataset.mode); draw(); } break;
      case 'leader': if (battle && battle.switchLeader(i)) draw(); break;
      case 'upgrade': chooseCard(i); break;
      case 'shrine': chooseShrine(i); break;
      case 'skip-shrine': skipShrine(); break;
      case 'pause': pause(); break;
      case 'close': case 'resume': close(); break;
      case 'options': options(); break;
      case 'help': help(); break;
      case 'records': records(); break;
      case 'mute':
        if (!saved.music && !saved.effects) {
          saved.music = saved.effects = 65;
          saved.mute = false;
        } else saved.mute = !saved.mute;
        refreshAudio();
        save();
        break;
      case 'full':
        (document.fullscreenElement ? document.exitFullscreen() : game.requestFullscreen())
          .catch(() => { full.hidden = true; });
        break;
    }
  }

  // Battle HUD tactical controls trigger immediately on pointerdown for zero-latency touch & mouse feel.
  const instantActions = new Set(['formation', 'dash', 'burst', 'leader']);
  $('#hud').addEventListener('pointerdown', e => {
    if (modal || e.button !== 0) return;
    const target = e.target.closest('button[data-action]');
    if (!target || !instantActions.has(target.dataset.action)) return;
    e.preventDefault();
    e.stopPropagation();
    act(target.dataset.action, Number(target.dataset.id), target);
  });

  game.addEventListener('click', e => {
    const target = e.target.closest('button[data-action]');
    if (target) {
      if (e.detail > 0 && instantActions.has(target.dataset.action)) return;
      act(target.dataset.action, Number(target.dataset.id), target);
    } else if (e.target === overlay && modal !== 'pause') close();
  });
  addEventListener('pointerdown', Sounds.unlock, { capture: true });
  addEventListener('keydown', e => {
    Sounds.unlock();
    const code = e.code;
    const digit = Number(e.key) - 1;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.repeat) {
      if (['Space', 'Enter', 'Tab'].includes(code)) e.preventDefault();
      return;
    }
    if (modal) {
      if (code === 'Escape') {
        if (modal === 'shrine') skipShrine();
        else close();
      } else if (modal === 'choice' && digit >= 0 && digit <= 2) act('upgrade', digit);
      else if (modal === 'shrine' && digit >= 0 && digit <= 2) act('shrine', digit);
      else if (modal === 'pause' && code === 'KeyP') close();
      else if (modal === 'map' && code === 'KeyM') close();
      else if (modal === 'pause' && code === 'KeyM') openMap();
      return;
    }
    if (screen === 'battle') {
      if (code === 'Escape' || code === 'KeyP') pause();
      else if (code === 'KeyM') openMap();
      else if (code === 'Space') { e.preventDefault(); doDash(); }
      else if (code === 'KeyF') { e.preventDefault(); doBurst(); }
      else if (code === 'KeyQ') { battle.setFormation('trail'); draw(); }
      else if (code === 'KeyE') { battle.setFormation('spread'); draw(); }
      else if (code === 'KeyR') { battle.setFormation('vanguard'); draw(); }
      else if (code === 'ShiftLeft' || code === 'ShiftRight') { battle.cycleFormation(); draw(); }
      else if (code === 'Tab') { e.preventDefault(); battle.switchLeader(); draw(); }
      else if (digit >= 0 && digit < battle.squad.length) { battle.switchLeader(digit); draw(); }
      else keys.add(code);
    } else if (screen === 'gallery') {
      if (code === 'Escape') navigate(galleryOrigin);
    } else if (screen === 'heroes') {
      if (code === 'Escape') navigate('title');
      else if (digit >= 0 && digit < heroes.length) {
        e.preventDefault();
        act('select', digit);
        castButtons[digit]?.focus();
      } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(code)) {
        e.preventDefault();
        const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[code];
        const next = (previewHero + delta + heroes.length) % heroes.length;
        act('select', next);
        castButtons[next]?.focus();
      } else if (code === 'KeyQ' || code === 'KeyE') {
        if (isUnlocked(previewHero)) act('demo', demoLv === 1 ? 4 : 1);
      } else if (code === 'Enter' && (!e.target.closest('button') || e.target.matches('.hero, .member'))) {
        e.preventDefault();
        start();
      }
    } else if (code === 'Enter' && !e.target.closest('button')) act('heroes');
  });
  addEventListener('keyup', e => keys.delete(e.code));

  const field = $('#field');
  function clearMovement() {
    keys.clear();
    stick = null;
    hud.stick.hidden = true;
  }
  field.addEventListener('pointerdown', e => {
    if (modal || stick || e.button !== 0) return;
    field.setPointerCapture(e.pointerId);
    stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    hud.stick.style.left = e.clientX + 'px';
    hud.stick.style.top = e.clientY + 'px';
    hud.stick.firstElementChild.style.transform = '';
    hud.stick.hidden = false;
  });
  field.addEventListener('pointermove', e => {
    if (stick?.id !== e.pointerId) return;
    const x = e.clientX - stick.x, y = e.clientY - stick.y;
    const scale = Math.max(37, Math.hypot(x, y));
    stick.dx = x / scale;
    stick.dy = y / scale;
    hud.stick.firstElementChild.style.transform = `translate(${stick.dx * 37}px,${stick.dy * 37}px)`;
  });
  function releaseStick(e) {
    if (stick?.id === e.pointerId) {
      stick = null;
      hud.stick.hidden = true;
    }
  }
  field.addEventListener('pointerup', releaseStick);
  field.addEventListener('pointercancel', releaseStick);
  field.addEventListener('lostpointercapture', releaseStick);
  function autoPause() {
    clearMovement();
    if (screen === 'battle' && !modal) pause();
  }
  addEventListener('blur', autoPause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });

  function resize() {
    Renderer.resize();
    if (battle) draw();
    else Renderer.petals(performance.now() / 1000, saved.calm);
  }
  addEventListener('resize', resize);
  resize();

  function handleBattleEvent(event) {
    Sounds.play(event);
    const b = battle, lead = b.player.heroId;
    switch (event) {
      case 'hurt': lastHit = b.time; break;
      case 'burst': triggerFinisher(); break;
      case 'rise': {
        notify('もう一度、立ち上がった　HPがもどった', 2.6);
        // 一度めは自分で起きる。二度めは、仲間が手を貸す。
        const mates = b.squad.filter(m => m !== b.player);
        const helper = b.falls % 2 === 0 ? mates[(b.falls / 2 - 1) % mates.length]?.heroId : null;
        if (helper != null) showChatter(helper, Cast[helper].lend);
        else showChatter(lead, Cast[lead].rise);
        break;
      }
      case 'rescue': {
        const info = b.lastRescue;
        const unlockedNow = unlockHero(info.heroId);
        addBondExp(info.heroId, 15);
        b.trackId = null;
        showRescueBanner(info, unlockedNow);
        break;
      }
      case 'awaken': {
        const id = b.lastAwaken;
        showChatter(id, Cast[id].awaken, 3.8);
        notify(`${heroes[id].name}　覚醒「${heroes[id].evolvedName}」`, 2.4);
        break;
      }
      case 'raid': notify(`${b.lastRaid}が来た　囲まれないように`, 2.4); break;
      case 'bell':
        if (b.bell % 3 === 1) notify('仲間の枠がふえた　もうひとり、助けられる');
        break;
      case 'chain': if (b.focus?.chains === 1) notify('鎖が1本切れた　円の外に出ても、切れたまま', 2); break;
      case 'jailer': notify('番兵が来た　倒すまで、最後の鎖は切れない'); break;
      case 'bird': notify('青い小鳥だ　3回追いつくと、宝箱がもらえる', 3.5); break;
      case 'flew': notify('小鳥は、飛んでいってしまった', 2); break;
      case 'song': notify('小鳥に追いついた！　宝箱がある'); break;
      case 'miniboss': notify(`鍵番の「${b.lastMiniboss}」が来た`, 2.6); break;
      case 'key': notify(b.squad.length > 1 ? '鍵を手に入れた　錠前を、ひとつ開けられる' : '鍵を手に入れた　錠前は、ふたりいれば開けられる', 3); break;
      case 'seal': if (!b.boss) notify(`錠前が開いた　${b.lastAltar.reward}`, 2.8); break;
      case 'boss':
        cutIn('boss', faceOf(lead), bossFace, '<b>ボス登場</b>ノクティス');
        showChatter(lead, Cast[lead].boss, 4.6);
        notify('結界を破って、ノクティスを倒そう', 3);
        break;
      case 'phase': notify(b.boss.phase === 2 ? 'ふたつめの結界' : 'さいごの結界', 3); break;
      case 'break': notify('結界が割れた　いまのうちに攻撃！', 2); break;
      case 'won': notify('ノクティスを倒した！'); break;
    }
  }

  function frame(now) {
    const dt = Math.min(.1, (now - prev) / 1000);
    prev = now;
    if (battle && !modal) {
      const [dx, dy] = getMoveInput();
      battle.step(now < slowUntil ? dt * .28 : dt, dx, dy);
      for (const event of battle.events.splice(0)) handleBattleEvent(event);
      draw();
      if (battle.state === 'choice') openChoiceModal();
      else if (battle.state === 'shrine') openShrineModal();
      else if (battle.state !== 'playing') {
        // 決着がついたら、最後の一撃を見せてから結果を出す。
        endAt ||= now + (battle.state === 'won' ? 1700 : 700);
        battle.settle(dt);
        if (now >= endAt) end();
      }
    } else if (!battle && now - lastPaint > 32) {
      Renderer.petals(now / 1000, saved.calm);
      if (screen === 'heroes' && isUnlocked(previewHero)) Renderer.showcase(demoCanvas, previewHero, demoLv, now, saved.calm);
      lastPaint = now;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
