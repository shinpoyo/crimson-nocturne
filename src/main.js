(() => {
  'use strict';

  const $ = s => document.querySelector(s);
  const { icon, decorate, corner } = Ornaments;
  const game = $('#game'), panel = $('#dialog'), overlay = $('#overlay');
  const heroes = Battle.HEROES;
  const relicMap = Object.fromEntries(Battle.RELICS.map(r => [r.id, r]));
  const BOND_THRESHOLDS = [0, 30, 80, 160, 280];
  const bondRankOf = exp => {
    let rank = 1;
    for (let i = 1; i < BOND_THRESHOLDS.length; i++) if (exp >= BOND_THRESHOLDS[i]) rank = i + 1;
    return rank;
  };

  const storageKey = 'nocturne-v5';
  const saved = {
    music: 65,
    effects: 65,
    mute: false,
    numbers: true,
    autoBurst: false,
    storyEvents: true,
    calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
    lead: 0,
    unlockedHeroes: [0],
    fxLevel: 1,
    chapterCasts: {},
    rescued: {},
    endings: {},
    runs: 0,
    clears: 0,
    records: heroes.map(() => ({ plays: 0, wins: 0, best: 0, time: 0 })),
    bonds: {},
    bondExp: heroes.map(() => 0),
    readEpisodes: {},
    unlockedChapters: { prologue: true }
  };
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey) || localStorage.getItem('nocturne-v4') || localStorage.getItem('nocturne-v3'));
    if (raw && typeof raw === 'object') {
      Object.assign(saved, raw);
      if (raw.lead == null && Array.isArray(raw.pair)) saved.lead = raw.pair[0];
      if (!Number.isInteger(saved.lead) || !heroes[saved.lead]) saved.lead = 0;
      delete saved.pair;
      if (!Array.isArray(saved.records) || saved.records.length !== heroes.length) {
        saved.records = heroes.map((_, i) => saved.records?.[i] || { plays: 0, wins: 0, best: 0, time: 0 });
      }
      if (!Array.isArray(saved.bondExp) || saved.bondExp.length !== heroes.length) {
        saved.bondExp = heroes.map((_, i) => Number(saved.bondExp?.[i]) || 0);
      }
      if (!saved.bonds || typeof saved.bonds !== 'object') saved.bonds = {};
      for (const key of ['endings','rescued','chapterCasts']) {
        if (!saved[key] || typeof saved[key] !== 'object' || Array.isArray(saved[key])) saved[key] = {};
      }
      const validHero = id => Number.isInteger(id) && !!heroes[id];
      // The cast, the promise and the bird count belong to each chapter of the run it came from.
      for (const casts of [saved.chapterCasts, saved.endings]) {
        for (const [key, cast] of Object.entries(casts)) {
          if (!validHero(cast?.hero) || (cast.partner != null && !validHero(cast.partner))) delete casts[key];
          else if (!Array.isArray(cast.team)) cast.team = [cast.hero];
        }
      }
      for (const [id, hero] of Object.entries(saved.rescued)) {
        if (!validHero(Number(id)) || !validHero(hero) || hero === Number(id)) delete saved.rescued[id];
      }
      if (!Array.isArray(saved.unlockedHeroes)) {
        const set = new Set([0]);
        for (const id of Object.keys(saved.rescued)) if (validHero(Number(id))) set.add(Number(id));
        saved.records.forEach((r, i) => { if (r?.plays > 0) set.add(i); });
        saved.bondExp.forEach((e, i) => { if (e > 0) set.add(i); });
        saved.unlockedHeroes = [...set].sort((a, b) => a - b);
      } else {
        const set = new Set([0]);
        for (const id of saved.unlockedHeroes) if (validHero(id)) set.add(id);
        saved.unlockedHeroes = [...set].sort((a, b) => a - b);
      }
      if (!saved.unlockedHeroes.includes(saved.lead)) saved.lead = 0;
      if (!saved.readEpisodes || typeof saved.readEpisodes !== 'object') saved.readEpisodes = {};
      if (!saved.unlockedChapters || typeof saved.unlockedChapters !== 'object') saved.unlockedChapters = { prologue: true };
      saved.unlockedChapters.prologue = true;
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
  let demoLv = 1, previewHero = saved.lead, galleryHero = 0, galleryTab = 'heroes', galleryOrigin = 'title';
  let noticeUntil = 0, rescueUntil = 0, chatterUntil = 0;
  let stick = null, lastHit = -1, lastPaint = 0, slowUntil = 0;
  let lastSquadKey = '', lastObjectiveKey = '', lastRelicKey = '', lastFormKey = '';
  let runPerk = null, decision = null, rescuePromise = null;
  let newUnlocks = [];
  const isUnlocked = id => saved.unlockedHeroes.includes(id);
  function unlockHero(id) {
    if (!heroes[id] || isUnlocked(id)) return false;
    saved.unlockedHeroes.push(id);
    saved.unlockedHeroes.sort((a, b) => a - b);
    if (!newUnlocks.includes(id)) newUnlocks.push(id);
    save();
    return true;
  }
  const pendingScenes = [];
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
  const formButtons = [...document.querySelectorAll('#formations button')];
  const galTabs = [...document.querySelectorAll('.gal-tabs button')];

  function addBondExp(heroId, amount) {
    if (!heroes[heroId] || amount <= 0) return false;
    const before = bondRankOf(saved.bondExp[heroId]);
    saved.bondExp[heroId] += amount;
    const after = bondRankOf(saved.bondExp[heroId]);
    save();
    return after > before;
  }

  function renderFormation() {
    const hero = heroes[previewHero] || heroes[0], p = StoryData.PROFILES[hero.id];
    const unlocked = isUnlocked(hero.id);
    const rank = bondRankOf(saved.bondExp[hero.id]);
    const tint = hero.color;
    memberCard.style.setProperty('--tint', tint);
    memberCard.classList.toggle('locked', !unlocked);
    memberCard.innerHTML = `
      <img src="${heroPic(hero.id)}" alt="${hero.name}">
      ${unlocked ? `<span class="rank-pill">絆 Lv.${rank}</span>` : '<span class="lock-seal"><b>未解放</b><small>戦場で救出して解放</small></span>'}
      <span class="identity">
        <span class="weapon">${hero.title}</span>
        <strong>${hero.name}</strong>
        <small>${unlocked ? p.tagline : '古城領の戦場で鎖を断ち切ると主人公として選べる'}</small>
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
      <p>現在は紅月の鎖に囚われています。解放済みの主人公で出撃し、地図（M）で${hero.name}を選んで救出すると解放されます。</p>
      <div>${icon('heart')} 解放条件<span>戦場で救出</span></div>
      <p>救出すると主人公選択・試し撃ち・個別物語がすべて解放されます。</p>`;
    $('.departure-note').innerHTML = `<b>解放済み ${saved.unlockedHeroes.length} / ${heroes.length}人</b>　1人で出撃し、戦場で救出した仲間が主人公として解放されます。`;
    const startBtn = $('#heroes [data-action=start]');
    startBtn.disabled = !unlocked;
    startBtn.innerHTML = unlocked ? `${icon('swords')}出撃する` : '戦場で救出して解放';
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

  function storyCast(chapterId) {
    return saved.chapterCasts[chapterId] || {hero:saved.lead, partner:null, team:[saved.lead], songs:0};
  }

  // --- Heroine Gallery & Story Archive ---
  function renderGallery() {
    for (const t of galTabs) {
      t.setAttribute('aria-selected', String(t.dataset.tab === galleryTab));
    }
    const body = $('#gal-body');
    if (galleryTab === 'heroes') {
      const h = heroes[galleryHero];
      const p = StoryData.PROFILES[galleryHero];
      const unlocked = isUnlocked(galleryHero);
      const exp = saved.bondExp[galleryHero];
      const rank = bondRankOf(exp);
      const nextFloor = BOND_THRESHOLDS[rank - 1];
      const nextCap = BOND_THRESHOLDS[rank] ?? BOND_THRESHOLDS[BOND_THRESHOLDS.length - 1];
      const ratio = rank >= 5 ? 1 : Math.min(1, (exp - nextFloor) / Math.max(1, nextCap - nextFloor));
      const eps = StoryData.BOND_EPISODES[galleryHero] || [];
      const hpBonus = (rank - 1) * 3;
      const powBonus = Number(((rank - 1) * .8).toFixed(1));
      body.innerHTML = `
        <div class="gal-hero-view" style="--tint:${h.color}">
          <div class="gal-portrait${unlocked ? '' : ' locked'}">
            <img src="${heroPic(h.id)}" alt="${h.name}">
            ${unlocked ? '' : '<span class="lock-seal"><b>未解放</b><small>戦場で救出して解放</small></span>'}
            <div class="gal-quote"><strong>${h.name}</strong><span>${h.title}</span><p>${unlocked ? p.tagline : '古城領の戦場で救出すると解放'}</p></div>
          </div>
          <div class="gal-detail">
            <div class="gal-strip">${heroes.map((x, idx) => `
              <button class="gal-thumb${isUnlocked(idx) ? '' : ' locked'}" data-action="gal-hero" data-id="${idx}" aria-pressed="${idx === galleryHero}" style="--tint:${x.color}" title="${x.name}${isUnlocked(idx) ? '' : '（未解放）'}">
                <img src="${avatar(idx)}" alt="${x.name}">
              </button>`).join('')}</div>
            <div class="gal-profile">
              ${unlocked ? `<div class="gal-tags">
                <span>年齢：${p.age}</span><span>種族：${p.race}</span><span>身長：${p.height}</span>
              </div>
              <p class="gal-bio">${p.bio}</p>
              <div class="gal-meta-grid">
                <div><b>好きなもの</b>${p.likes}</div>
                <div><b>苦手なもの</b>${p.dislikes}</div>
                <div><b>固有武器 → 覚醒</b>${h.skill} → ${h.evolvedName}</div>
                <div><b>リーダー特性</b>【${h.leaderName}】${h.leaderDesc}</div>
              </div>` : `<div class="gal-tags"><span>解放済み ${saved.unlockedHeroes.length} / ${heroes.length}人</span><span>攻撃タイプ：${h.attackTag}</span></div>
              <p class="gal-bio">${h.name}は紅月の鎖に囚われています。古城領の戦場で救出すると、主人公として選べるようになり、詳細なプロフィールと個別絆物語が解放されます。</p>`}
            </div>
            <div class="gal-bond-box">
              <div class="gal-bond-head">
                <strong>${icon('heart')}${unlocked ? `絆ランク Lv.${rank} / 5` : '未解放ヒロイン'}</strong>
                <span>${!unlocked ? 'まずは戦場で救出しよう' : rank > 1 ? `永続ボーナス：HP +${hpBonus} ／ 攻撃力 +${powBonus}%` : '一緒に出撃・救出・閲覧で絆ランクUP！'}</span>
              </div>
              <div class="gal-bond-bar"><i style="transform:scaleX(${unlocked ? ratio : 0})"></i></div>
              <div class="gal-episodes">${eps.map((ep, idx) => {
                const open = unlocked && rank >= ep.rank;
                const read = !!saved.readEpisodes[`bond-${h.id}-${ep.ep}`];
                return `<button class="gal-ep${open ? '' : ' locked'}" data-action="play-bond" data-hero="${h.id}" data-ep="${idx}" ${open ? '' : 'disabled'}>
                  <span class="ep-num">第${ep.ep}話</span>
                  <div class="ep-info"><strong>${unlocked ? ep.title : '？？？'}</strong><small>${!unlocked ? '戦場で救出して解放' : open ? ep.setting : `絆ランク Lv.${ep.rank} で解放`}</small></div>
                  <span class="ep-state">${!open ? '未解放' : read ? '既読' : 'NEW'}</span>
                </button>`;
              }).join('')}</div>
            </div>
          </div>
        </div>`;
    } else if (galleryTab === 'story') {
      const endings = Object.entries(StoryData.ENDINGS).map(([key,name]) => {
        const active = !!saved.endings[key];
        const desc = key === 'duet' ? '青い小鳥を3回追い切って夜王と対峙する' : '夜王との選択で変化';
        return `<button class="ending-entry" data-action="ending" data-ending="${key}" ${active ? '' : 'disabled'}>
          <span>${active ? name : '未読の結末'}</span><small>${active ? heroes[saved.endings[key].hero].name + 'の結末を再生' : desc}</small></button>`;
      }).join('');
      body.innerHTML = `
        <p class="gal-note">章ごとに最後に訪れたときの主人公と読み返せます　／　結末 <b>${Object.keys(saved.endings).length} / 3</b></p>
        <div class="gal-chapters">
        <div class="ending-entries">${endings}</div>
        ${StoryData.MAIN_CHAPTERS.map(ch => {
          const {hero:a, partner:b} = storyCast(ch.id);
          const castName = heroes[a].name + (b == null ? '' : '・' + heroes[b].name);
          const open = !!saved.unlockedChapters[ch.id] && (ch.id !== 'rescue' || b != null);
          return `<button class="gal-chapter${open ? '' : ' locked'}" data-action="play-main" data-chapter="${ch.id}" ${open ? '' : 'disabled'}>
            <span class="ch-num">${ch.num}</span>
            <div class="ch-info"><strong>${ch.title}</strong><p>${open ? castName + '　' + ch.desc : '探索を進めて解放されます'}</p></div>
            <span class="ep-state">${open ? '再生 ▶' : '未解放'}</span>
          </button>`;
        }).join('')}</div>`;
    } else {
      const pairList = [];
      for (let a = 0; a < heroes.length; a++) {
        for (let b = a + 1; b < heroes.length; b++) {
          const bond = Bonds.get(a, b);
          pairList.push({ a, b, bond, open: !!saved.bonds[bond.key] });
        }
      }
      const unlockedCount = pairList.filter(x => x.open).length;
      body.innerHTML = `
        <p class="gal-note">解放済みペア掛け合い：<b>${unlockedCount} / 36</b>（主人公と最初に救った相棒で夜王を倒すと解放）</p>
        <div class="gal-pairs">${pairList.map(({ a, b, bond, open }) => `
          <div class="gal-pair${open ? ' open' : ''}">
            <div class="gp-head">
              <div class="gp-faces"><img src="${avatar(a)}" alt="${heroes[a].name}"><img src="${avatar(b)}" alt="${heroes[b].name}"></div>
              <div><strong>${bond.name}</strong><small>${heroes[a].name} × ${heroes[b].name}</small></div>
            </div>
            ${open ? `<div class="gp-lines">${bond.lines.map(l =>
              `<p><b style="color:${heroes[l.id].color}">${heroes[l.id].name}</b>「${l.text}」</p>`
            ).join('')}</div>` : `<p class="gp-locked">${heroes[a].name}と${heroes[b].name}のペアでクリアして解放</p>`}
          </div>`).join('')}</div>`;
    }
  }

  function openGallery(origin = 'title', heroId = null, tab = 'heroes') {
    galleryOrigin = origin;
    if (Number.isInteger(heroId) && heroes[heroId]) galleryHero = heroId;
    galleryTab = tab;
    navigate('gallery');
    renderGallery();
  }

  function playBondEpisode(heroId, epIndex) {
    const scene = StoryData.buildBondScene(heroId, epIndex);
    if (!scene) return;
    Sounds.setMode('pause');
    VN.play(scene, {
      calm: saved.calm,
      onFinish() {
        if (!saved.readEpisodes[scene.id]) {
          saved.readEpisodes[scene.id] = true;
          addBondExp(heroId, 15);
        }
        save();
        Sounds.setMode('menu');
        if (screen === 'gallery') renderGallery();
      }
    });
  }

  function playMainChapter(chapterId, cast = storyCast(chapterId)) {
    const {hero:a, partner:b, team, songs, decision:ending, promise, perk} = cast;
    let scene = null;
    if (chapterId === 'prologue') scene = StoryData.buildPrologue(a);
    else if (chapterId === 'rescue' && b != null) scene = StoryData.buildRescue(a, b, true);
    else if (chapterId === 'altar1') scene = StoryData.buildAltarStory(1, a, b, songs, promise);
    else if (chapterId === 'altar2') scene = StoryData.buildAltarStory(2, a, b, songs, promise);
    else if (chapterId === 'boss') scene = StoryData.buildBossScene(a, b, team, songs, promise);
    else if (chapterId === 'epilogue') scene = StoryData.buildEpilogue(a, b, team, songs, ending, promise, perk);
    if (!scene) return;
    Sounds.setMode('pause');
    VN.play(scene, {
      calm: saved.calm,
      onFinish() { Sounds.setMode('menu'); }
    });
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
    refreshAudio();
    save();
  });
  panel.addEventListener('change', e => { if (e.target.name === 'effects') Sounds.play('select'); });

  function options() {
    const slider = (key, name) => `<label class="row">${name}<input name="${key}" type="range" min="0" max="100" value="${saved[key]}"><output>${saved[key]}%</output></label>`;
    const check = (key, name) => `<label class="row">${name}<input name="${key}" type="checkbox" ${saved[key] ? 'checked' : ''}></label>`;
    dialog('options', '設定', 'Settings', slider('music', 'BGM 音量') + slider('effects', '効果音量') +
      check('mute', 'ミュート') + check('numbers', 'ダメージ数値を表示') +
      `<label class="row">仲間の攻撃演出<select name="fxLevel">${['控えめ','標準','くっきり'].map((n,i)=>`<option value="${i}" ${saved.fxLevel===i?'selected':''}>${n}</option>`).join('')}</select></label>` +
      check('storyEvents', '道中・救出・夜王戦の会話を再生') +
      check('autoBurst', '連携奥義を自動で発動する') + check('calm', '画面の揺れと演出を抑える'));
  }

  function help() {
    dialog('help', '九つの鐘と夜明け', 'How to play', `<div class="how">
      ${icon('dash')}<p><b>矢印 / WASD / ドラッグ</b>で移動。攻撃は自動。赤い予告を避け、<b>Space</b>でダッシュ。奥義は<b>F</b>で敵弾を消す。</p>
      ${icon('heart')}<p><b>地図（M）</b>で助けたい仲間を選び、緑の円内で鎖を3本切る。救出した仲間はパーティに加わり、<b>次から主人公として解放</b>される。</p>
      ${icon('thread')}<p>鐘は毎分鳴る。<b>1・4・7分</b>で救出枠が増え、最大5人。<b>2・5・8分</b>に現れる青い小鳥を3回追うと宝箱と記憶を得る。</p>
      ${icon('altar')}<p><b>3・6・9分</b>に来る鐘守を倒し、鍵で祭壇を1基ずつ解放。3基目で夜王ノクティスと対決。結界は光の糸かダッシュで切る。</p>
      ${icon('spread')}<p><b>Q 並走</b>は左右に並んで前線を張り防御アップ、<b>E 展開</b>は祭壇・結界を囲む。<b>R 突撃</b>は前方にV字展開して連射。<b>Tab / 1〜5</b>で先頭交代。</p>
    </div><p class="hint">Esc・P で一時停止　／　カード・選択肢は 1〜3 でも決定</p>`);
  }

  function records() {
    const bondCount = Object.keys(saved.bonds).length;
    const epRead = Object.keys(saved.readEpisodes).length;
    dialog('records', '戦績', 'Battle Records', `<div class="metrics">
      <div>主人公解放<b>${saved.unlockedHeroes.length} / 9</b></div>
      <div>出撃回数<b>${saved.runs}</b></div>
      <div>クリア回数<b>${saved.clears}</b></div>
      <div>絆物語<b>${epRead} / 27</b></div>
    </div><div class="record-list">${saved.records.map((r, i) => `<div class="record">
      <img src="${avatar(i)}" alt="">
      <span class="record-name" style="--tint:${heroes[i].color}">${heroes[i].name}<small class="rec-lv">${isUnlocked(i) ? `絆Lv.${bondRankOf(saved.bondExp[i])}` : '未解放'}</small></span>
      <div>${!isUnlocked(i) ? '戦場で救出して解放' : r.plays ? `最多撃破 ${r.best} 体<br>${r.time ? `最速クリア ${time(r.time)}` : r.wins ? '旧版クリア済' : '未クリア'}` : '記録なし'}</div>
    </div>`).join('')}</div>`);
  }

  function metrics() {
    return `<div class="metrics">
      <div>${battle.state === 'won' ? 'クリア時間' : '探索時間'}<b>${time(battle.time)}</b></div>
      <div>撃破数<b>${battle.kills}</b></div>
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
    }).join('')}<p>与ダメージの割合　／　光の糸・奥義・聖遺物など ${Math.round(battle.teamDamage / total * 100)}%</p></div>`;
  }

  function openMap() {
    if (!battle || battle.state !== 'playing' || VN.active) return;
    const W = Battle.WORLD;
    const pos = o => `left:${50 + 50*o.x/W.x}%;top:${50 + 50*o.y/W.y}%`;
    const pin = (o, cls, name, char) => `<i class="pin ${cls}" title="${name}" style="${pos(o)}">${char}</i>`;
    const b = battle;
    const rescues = b.squad.length < 5 && !b.boss ? b.rescues.filter(r => !r.done) : [];
    const tracked = rescues.find(r => r.heroId === b.trackId);
    const hint = b.boss ? '夜王の結界は糸かダッシュで切れる' : b.squad.length >= 5 ? '仲間は5人。残る鎖も夜明けに切れる' :
      b.canRescue ? '助けたい仲間を選ぶと、矢印で案内します' : `次の救出枠は ${[1,4,7].find(i => i > b.bell)} 分。先に行き先を選べます`;
    const map = `<p class="map-hint">${hint}</p><div class="world-map">
      ${Battle.ZONES.map(z=>`<span class="map-zone" style="${pos(z)};--tint:${z.accent}">${z.name}</span>`).join('')}
      ${b.shrines.filter(s=>!s.used).map(s=>pin(s,'shrine','契約の石碑','†')).join('')}
      ${b.altars.map(a=>pin(a, 'altar' + (a.done?' done':''),a.reward, a.done ? '✓' : '◆')).join('')}
      ${b.chests.map(c=>pin(c,'treasure','宝箱','▣')).join('')}
      ${b.escort?pin(b.escort,'bird','青い小鳥','✦'):''}
      ${b.guard?pin(b.guard,'king',b.guard.name,'♜'):''}
      ${b.boss?pin(b.boss,'king','ノクティス','♛'):''}
      ${rescues.map(r=>{
        const h = heroes[r.heroId], locked = !isUnlocked(h.id);
        return `<button class="pin ally${locked ? ' new-unlock' : ''}" aria-pressed="${tracked === r}" data-action="track" data-id="${h.id}" style="${pos(r)};--tint:${h.color}" title="${h.name}・${h.skill}${locked ? '（救出で主人公解放）' : ''}"><img src="${avatar(h.id)}" alt="">${locked ? '<em>未解放</em>' : ''}<b>${h.name}</b></button>`;
      }).join('')}
      ${pin(b.player,'me','現在地','▲')}
    </div><p class="map-legend"><span>▲ 現在地</span><span>◆ 祭壇 ${b.altarsCleared}/3</span><span>† 契約</span><span>▣ 宝箱</span></p>
    <div class="map-brief">${tracked ? `${heroes[tracked.heroId].name}へ案内中　／　${heroes[tracked.heroId].skill}（${heroes[tracked.heroId].attackTag}）${!isUnlocked(tracked.heroId) ? '　★救出で主人公解放' : ''}` : `救出 ${b.squad.length-1}/4　　鍵 ${b.keys}　　小鳥の記憶 ${b.songs}/3`}</div>
    <div class="actions"><div class="pair">${button('untrack','thread','自動案内','')}${button('resume','play','探索へ戻る','')}</div></div>`;
    dialog('map','古城領地図','Field Map',map);
  }

  function pause() {
    if (battle.state !== 'playing') return;
    dialog('pause', '一時停止', 'Pause', metrics() + performanceList() + buildRelicsHtml() + `<div class="actions">
      ${button('resume', 'play', '探索を再開', 'primary')}
      ${button('map', 'altar', '地図と救出先を確認')}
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
    dialog('choice', isChest ? '聖遺物宝箱' : 'レベルアップ', isChest ? 'Relic Chest' : `Level ${battle.level}`,
      `<p class="summary">${isChest ? '秘宝の力をひとつ選択' : 'パーティ強化カードをひとつ選択'}</p><div id="choices">${cards}</div>`);
  }

  function openShrineModal() {
    const cards = Battle.SHRINE_PACTS.map((p, i) => `
      <button class="choice pact" data-action="shrine" data-id="${i}" style="--tint:${p.color}">
        ${icon(p.icon)}
        <span class="card-badge">契約</span>
        <strong>${p.name}</strong>
        <p class="pact-up">${p.up}</p>
        <p class="pact-down">${p.down}</p>
        <kbd>${i + 1}</kbd>
      </button>`).join('');
    dialog('shrine', '運命の契約石碑', 'Contract Shrine',
      `<p class="summary">代償と引き換えに強大な力を得るか、安全に祝福を受けよう</p>
      <div id="choices">${cards}</div>
      <div class="actions">${button('skip-shrine', 'close', '契約せず立ち去る')}</div>`);
  }

  function showEndDialog(rankUps) {
    const win = battle.state === 'won';
    const bond = battle.partnerId == null ? null : Bonds.get(battle.heroId, battle.partnerId);
    const squadSprites = battle.squad.map(m =>
      `<img class="result-art" src="${spritePic(m.heroId)}" alt="${heroes[m.heroId].name}">`
    ).join('');
    const unlockNote = newUnlocks.length
      ? `<p class="unlock-note">${icon('swords')}主人公解放：${newUnlocks.map(id => heroes[id].name).join('・')} が次回の出撃から選べます！</p>`
      : '';
    const rankNote = rankUps.length
      ? `<p class="rank-up-note">${icon('heart')}絆ランクUP：${rankUps.map(id => `${heroes[id].name}（Lv.${bondRankOf(saved.bondExp[id])}）`).join('・')}！ 物語・図鑑で新エピソード解放！</p>`
      : '';
    const banter = win && bond ? `<div class="banter">
      <div class="banter-title">${icon('thread')}連携奥義「${bond.name}」</div>
      ${bond.lines.map(line => `<div class="line">
        <img src="${avatar(line.id)}" alt="">
        <div><b style="color:${heroes[line.id].color}">${heroes[line.id].name}</b><p>${line.text}</p></div>
      </div>`).join('')}
    </div>` : '';
    dialog(battle.state, win ? '紅月の制覇' : '力尽きた…', win ? 'Victory' : 'Game Over',
      `<div class="result-duo">${squadSprites}</div>
      ${metrics()}${unlockNote}${rankNote}${!win ? `<p class="loss-note">${battle.squad.length < 2 ? '鎖は1本ずつ切れる。赤い予告を見たら円の外へ逃げても大丈夫。' : battle.boss ? '結界は展開の糸かダッシュで切れる。奥義で敵弾を一掃しよう。' : '傷が増えたら地図の「†」へ。白夜の祝福でHPを回復できる。'}</p>` : ''}
      ${banter}${performanceList()}${buildRelicsHtml()}<div class="actions">
      ${button('retry', 'retry', 'もう一度', 'primary')}
      <div class="pair">${button('gallery', 'heart', '物語・図鑑', '')}${button('heroes', 'swords', '主人公選択', '')}</div>
      ${button('title', 'home', 'タイトルへ')}</div>`);
  }

  function end() {
    const win = battle.state === 'won';
    const pairIds = [battle.heroId, battle.partnerId];
    saved.runs++;
    if (win) saved.clears++;
    {
      const r = saved.records[battle.heroId];
      r.plays++;
      r.best = Math.max(r.best, battle.kills);
      if (win) {
        r.wins++;
        r.time = Math.min(r.time || Infinity, battle.time);
      }
    }
    const bond = battle.partnerId == null ? null : Bonds.get(battle.heroId, battle.partnerId);
    if (win) {
      rememberChapter('epilogue');
      saved.endings[decision || 'release'] = saved.chapterCasts.epilogue;
    }
    if (win && bond) {
      const prevBond = saved.bonds[bond.key];
      saved.bonds[bond.key] = {
        wins: (prevBond?.wins || 0) + 1,
        time: Math.min(prevBond?.time || Infinity, battle.time)
      };
    }
    // Award Bond EXP to every heroine in the active squad!
    const rankUps = [];
    const perkBonus = runPerk === 'bond' ? 20 : 0;
    for (const m of battle.squad) {
      const gain = (win ? (pairIds.includes(m.heroId) ? 45 : 35) : 18) + Math.min(20, Math.floor(battle.kills / 15)) + perkBonus;
      if (addBondExp(m.heroId, gain)) rankUps.push(m.heroId);
    }
    save();

    if (win && saved.storyEvents) {
      const epScene = StoryData.buildEpilogue(battle.heroId, battle.partnerId, battle.squad.map(m => m.heroId), battle.songs, decision, rescuePromise, runPerk);
      clearMovement();
      VN.play(epScene, {
        calm: saved.calm,
        onFinish() { showEndDialog(rankUps); }
      });
    } else {
      showEndDialog(rankUps);
    }
  }

  function dialog(view, title, en, content) {
    if (!modal) returnFocus = document.activeElement;
    modal = panel.dataset.view = view;
    const canClose = ['options', 'help', 'records', 'pause', 'map'].includes(view);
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

  function showChatter(heroId, text, seconds = 4.2) {
    const h = heroes[heroId];
    if (!h || !text) return;
    if (battle.time < rescueUntil) return;
    hud.chatter.hidden = false;
    hud.chatter.style.setProperty('--tint', h.color);
    hud.chatter.querySelector('img').src = avatar(heroId);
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
    hud.rescueBanner.querySelector('strong').textContent = `${unlockedNow ? '★主人公解放！ ' : ''}${info.name} がパーティに加わった！（${battle.squad.length} / 5）`;
    hud.rescueBanner.querySelector('p').textContent = info.line;
    rescueUntil = battle.time + 4.4;
    hud.rescueBanner.classList.add('show');
  }

  function triggerFinisher() {
    if (saved.calm || battle.state === 'won' || !battle.partner) return;
    const leadId = battle.player.heroId, partnerId = battle.partner.heroId;
    const bond = Bonds.get(leadId, partnerId);
    if (seenFinishers.has(bond.key)) {
      if (noticeUntil <= battle.time) notify(`連携奥義　${bond.name}`, 1.35);
      return;
    }
    seenFinishers.add(bond.key);
    hud.finisher.classList.remove('active');
    void hud.finisher.offsetWidth;
    hud.finisherImgs[0].src = heroPic(leadId);
    hud.finisherImgs[1].src = heroPic(partnerId);
    hud.finisherText.innerHTML = `<b>連携奥義</b>${bond.name}`;
    hud.finisher.style.setProperty('--lead', heroes[leadId].color);
    hud.finisher.style.setProperty('--partner', heroes[partnerId].color);
    slowUntil = performance.now() + 420;
    hud.finisher.classList.add('active');
  }
  hud.finisher.addEventListener('animationend', e => e.currentTarget.classList.remove('active'));

  function launchBattle(perk = null) {
    runPerk = perk;
    decision = rescuePromise = null;
    newUnlocks = [];
    pendingScenes.length = 0;
    seenFinishers.clear();
    battle = new Battle(saved.lead);
    battle.autoBurst = saved.autoBurst;
    battle.applyStoryBonus(saved.bondExp.map(bondRankOf), perk);
    rememberChapter('prologue');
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
    const perkLabel = perk === 'hp' ? '（初期HP+20）' : perk === 'power' ? '（攻撃+8%・奥義+25%）' : perk === 'bond' ? '（速度＆絆EXP UP）' : '';
    notify(`最初に救った仲間が、あなたの相棒に${perkLabel}`, 3.6);
    draw();
  }

  function start(skipPrologue = false) {
    if (!skipPrologue && screen === 'heroes' && !isUnlocked(previewHero)) return;
    if (!isUnlocked(saved.lead)) saved.lead = 0;
    if (!skipPrologue && saved.storyEvents) {
      const a = saved.lead;
      saved.unlockedChapters.prologue = true;
      save();
      clearMovement();
      VN.play(StoryData.buildPrologue(a), {
        calm: saved.calm,
        onFinish(res) { launchBattle(res?.perk || null); }
      });
      return;
    }
    launchBattle(skipPrologue ? runPerk : null);
  }

  function getMoveInput() {
    const held = (a, b) => Number(keys.has(a) || keys.has(b));
    return [
      stick?.dx ?? (held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft')),
      stick?.dy ?? (held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp'))
    ];
  }

  function doDash() {
    if (modal || VN.active || !battle) return;
    const [dx, dy] = getMoveInput();
    if (battle.dash(dx, dy)) draw();
  }

  function doBurst() {
    if (modal || VN.active || !battle) return;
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
      ? `★ オーバードライブ発動中 (${Math.ceil(battle.overdrive)}s)`
      : `${leadHero.name}　${leadHero.skill}　／　${leadHero.leaderName}`);
    hud.auraLine.classList.toggle('od', battle.overdrive > 0);

    write(hud.zone, battle.boss ? '最終幕　' + ['','葬鐘','逆さ時計','最後の羽'][battle.boss.phase] :
      `${battle.zone.name}　・　鐘 ${battle.bell}/9`);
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
      const target = rescue ? heroes[focus.heroId].name + '　鎖 ' + focus.chains + '/3' : '祭壇　' + focus.reward;
      write(hud.channelText, `${target}　${hurt ? '被弾で後退' : blocked ? '番兵を倒す' : Math.floor(focus.progress*100)+'%'}`);
      hud.channelFill.style.transform = `scaleX(${focus.progress})`;
    }
    if (boss) {
      write(hud.stage, shielded ? 'ノクティスの結界を破る' : '夜王ノクティス　' + (boss.pattern || ''));
    } else if (guard) {
      write(hud.stage,'鐘守を倒して鍵を奪う');
    } else if (battle.escort && !focus) {
      write(hud.stage, `小鳥を追う　${battle.escort.notes}/3　残り ${Math.ceil(battle.escort.until-battle.time)}秒`);
    } else {
      const clock = battle.nextBell > 0 ? `${battle.nextEvent}まで ${tick}秒` : '祭壇へ向かおう';
      write(hud.stage, `祭壇 ${battle.altarsCleared}/3　${clock}`);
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
      guide(battle.partner ? '展開で夜王を糸に挟む' : 'ダッシュで結界を切る', '夜王に向かってダッシュしても結界を削れる');
    } else if (rescue) {
      const guardAlive = focus.guard?.hp > 0;
      const hit = focus.hurtUntil > battle.time;
      guide(hit ? '被弾で中断　切った鎖は残ります' : guardAlive ? '鎖の番兵を倒して救出を終えよう' : '緑の円内で鎖を切る',
        hit ? '危ない時は円の外へ退いて立て直そう' : guardAlive ? '光の糸と自動攻撃で番兵を狙う' : '赤い予告を避ける　／　被弾でゲージが少し戻る');
    } else if (focus) {
      guide('祭壇の円内で攻撃を避ける', battle.partner ? '展開で祭壇を糸に挟むと解放が早まる' : '円の外に出ても進みは残る');
    } else if (battle.canSeal) {
      guide('鍵を使う祭壇を選ぼう', '金色の矢印の先へ　／　祭壇ごとに違う加護を得る');
    } else if (battle.canRescue && !guard && !battle.escort) {
      const h = heroes[battle.trackId];
      if (h) guide(h.name + 'を救出　' + h.skill, h.description);
      else if (battle.time < 25 || !battle.partner) guide('地図で仲間を選び、緑の円へ', '矢印・WASD・ドラッグで移動　／　攻撃は自動');
      else if (battle.nextBell >= 48) guide('新しい仲間を救出できる', '地図から救出先を選ぼう');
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
      Sounds.play(['select', 'demo', 'formation', 'leader', 'gal-hero', 'gal-tab'].includes(action) ? 'select' : 'click');
    }
    switch (action) {
      case 'heroes': case 'title': navigate(action); break;
      case 'gallery': openGallery(screen === 'battle' ? 'title' : screen, saved.lead, 'heroes'); break;
      case 'profile': openGallery('heroes', previewHero, 'heroes'); break;
      case 'gallery-back': navigate(galleryOrigin); break;
      case 'gal-tab': galleryTab = el?.dataset.tab || 'heroes'; renderGallery(); break;
      case 'gal-hero': galleryHero = i; renderGallery(); break;
      case 'play-bond': playBondEpisode(Number(el.dataset.hero), Number(el.dataset.ep)); break;
      case 'play-main': playMainChapter(el.dataset.chapter); break;
      case 'ending': playMainChapter('epilogue',saved.endings[el.dataset.ending]); break;
      case 'rescue-story': playMainChapter('rescue',{hero:saved.rescued[i],partner:i}); break;
      case 'demo': demoLv = i === 4 ? 4 : 1; renderFormation(); break;
      case 'map': openMap(); break;
      case 'track':
        if (battle && heroes[i]) {
          battle.trackId = i;
          hideModal();
          notify(`${heroes[i].name}のもとへ　${heroes[i].skill}`, 2.4);
          draw();
        }
        break;
      case 'untrack': if (battle) { battle.trackId = null; hideModal(); draw(); } break;
      case 'select': selectHero(i); break;
      case 'start': start(false); break;
      case 'retry': start(true); break;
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
    if (VN.active || modal || e.button !== 0) return;
    const target = e.target.closest('button[data-action]');
    if (!target || !instantActions.has(target.dataset.action)) return;
    e.preventDefault();
    e.stopPropagation();
    act(target.dataset.action, Number(target.dataset.id), target);
  });

  game.addEventListener('click', e => {
    if (VN.active) return;
    const target = e.target.closest('button[data-action]');
    if (target) {
      if (e.detail > 0 && instantActions.has(target.dataset.action)) return;
      act(target.dataset.action, Number(target.dataset.id), target);
    } else if (e.target === overlay && modal !== 'pause') close();
  });
  addEventListener('pointerdown', Sounds.unlock, { capture: true });
  addEventListener('keydown', e => {
    Sounds.unlock();
    if (VN.active) {
      VN.handleKey(e);
      return;
    }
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
        if (isUnlocked(previewHero)) start(false);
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
    if (modal || VN.active || stick || e.button !== 0) return;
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
    if (screen === 'battle' && !modal && !VN.active) pause();
    if (VN.active) VN.suspendAuto?.();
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

  function handleZoneChatter(zoneId) {
    for (const m of battle.squad) {
      const line = StoryData.PROFILES[m.heroId]?.zoneLines?.[zoneId];
      if (line) { showChatter(m.heroId, line, 4.4); return; }
    }
  }

  function runStory() {
    return { hero: battle.heroId, partner: battle.partnerId, songs: battle.songs,
      team: battle.squad.map(m => m.heroId), decision, promise: rescuePromise, perk: runPerk };
  }

  function rememberChapter(id) {
    saved.unlockedChapters[id] = true;
    saved.chapterCasts[id] = runStory();
    save();
  }

  function enqueue(scene, after) {
    if (saved.storyEvents && scene) pendingScenes.push({scene, after});
  }

  function nextScene() {
    if (!pendingScenes.length || VN.active) return;
    const {scene, after} = pendingScenes.shift();
    clearMovement();
    Sounds.setMode('pause');
    VN.play(scene, {
      calm: saved.calm,
      onFinish(result) {
        after?.(result);
        prev = performance.now();
        Sounds.setMode('battle');
        nextScene();
      }
    });
  }

  function handleBattleEvent(event) {
    Sounds.play(event);
    const b = battle, a = b.heroId;
    switch (event) {
      case 'hurt': lastHit = b.time; break;
      case 'burst': triggerFinisher(); break;
      case 'rescue': {
        const info = b.lastRescue;
        const unlockedNow = unlockHero(info.heroId);
        addBondExp(info.heroId, 15);
        b.trackId = null;
        const first = b.squad.length === 2;
        saved.rescued[info.heroId] = a;
        if (first) rememberChapter('rescue');
        else save();
        enqueue(StoryData.buildRescue(a, info.heroId, first), result => {
          if (!first) return;
          rescuePromise = result.flag || null;
          rememberChapter('rescue');
        });
        showRescueBanner(info, unlockedNow);
        break;
      }
      case 'zone': if (b.lastZoneEntered) handleZoneChatter(b.lastZoneEntered); break;
      case 'awaken': {
        const id = b.lastAwaken;
        showChatter(id, StoryData.PROFILES[id].awakenLine, 3.8);
        notify(`${heroes[id].name}　${heroes[id].evolvedName} 覚醒`, 2.4);
        break;
      }
      case 'raid': notify(`${b.lastRaid}　包囲に注意`, 2.4); break;
      case 'bell':
        if (b.bell % 3 === 1) notify(`第${b.bell}鐘　救出枠が増えた　仲間を探そう`);
        break;
      case 'chain': if (b.focus?.chains === 1) notify('鎖が1本切れた　円の外に出ても切れたまま', 2); break;
      case 'jailer': notify('番兵が現れた　倒すまで最後の鎖は切れない'); break;
      case 'bird': notify('青い小鳥を3回追うと、失われた声が戻る', 3.5); break;
      case 'flew': notify('小鳥は鐘楼へ飛び去った',2); break;
      case 'song':
        showChatter(a, StoryData.songLines[b.songs - 1], 5);
        notify('小鳥の記憶　' + b.songs + ' / 3　宝箱を発見');
        break;
      case 'miniboss': notify(`鐘守「${b.lastMiniboss}」襲来`, 2.6); break;
      case 'key': notify('鐘守の鍵を入手　祭壇をひとつ解放できる', 3); break;
      case 'seal': {
        const n = b.altarsCleared;
        if (n === 1 || n === 2) {
          rememberChapter('altar' + n);
          enqueue(StoryData.buildAltarStory(n, a, b.partnerId, b.songs, rescuePromise));
          notify(`祭壇を解放　${b.lastAltar.reward}`, 2.8);
        }
        break;
      }
      case 'boss': {
        rememberChapter('boss');
        enqueue(StoryData.buildBossScene(a, b.partnerId, b.squad.map(m => m.heroId), b.songs, rescuePromise), result => {
          decision = result.flag || 'release';
          rememberChapter('boss');
        });
        notify('九つ目の鐘　夜王ノクティス', 3);
        break;
      }
      case 'phase':
        notify(b.boss.phase === 2 ? '第二の結界　「まだ、諦めきれないんだ……！」' : '最後の結界　「頼む、私の迷いを断ち切ってくれ！」', 3);
        break;
      case 'break': notify('結界が割れた　夜王に攻撃が届く', 2); break;
    }
  }

  function frame(now) {
    const dt = Math.min(.1, (now - prev) / 1000);
    prev = now;
    if (battle && !modal && !VN.active) {
      const [dx, dy] = getMoveInput();
      battle.step(now < slowUntil ? dt * .28 : dt, dx, dy);
      for (const event of battle.events.splice(0)) handleBattleEvent(event);
      draw();
      if (battle.state !== 'lost' && battle.state !== 'won') nextScene();
      if (!VN.active) {
        if (battle.state === 'choice') openChoiceModal();
        else if (battle.state === 'shrine') openShrineModal();
        else if (battle.state === 'won' || battle.state === 'lost') end();
      }
    } else if (!battle && now - lastPaint > 32) {
      Renderer.petals(now / 1000, saved.calm);
      if (screen === 'heroes' && !VN.active && isUnlocked(previewHero)) Renderer.showcase(demoCanvas, previewHero, demoLv, now, saved.calm);
      lastPaint = now;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
