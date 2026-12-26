(() => {
  'use strict';

  const heroes = GameData.HEROES;
  const illustrations = {
    ...Object.fromEntries(heroes.map(h => ['memory-' + h.id, ['assets/memory-' + h.id + '.webp', h.name + 'の回想']])),
    noctis: ['assets/noctis.webp', '塔の下で、片羽の小鳥をにぎるノクティス'],
    rita: ['assets/rita.webp', '鐘守リタと、作りかけの小鳥'],
    dawn: ['assets/dawn.webp', '朝日に向かって飛び立つ小鳥']
  };
  const speakers = {
    boss: ['ノクティス', 'この町の王', '#d3b4ff'],
    rita: ['リタ', '塔の鐘守', '#7aeadd'],
    bird: ['小鳥', 'リタの声', '#9ffff4'],
    letter: ['手紙', '', '#f8dfaa'],
    notebook: ['手帳', 'リタの字', '#f8dfaa'],
    note: ['書き置き', '', '#f8dfaa'],
    invite: ['招待状', '', '#f8dfaa'],
    scribble: ['リタの字', '', '#f8dfaa']
  };
  const papers = ['letter', 'notebook', 'note', 'invite', 'scribble'];
  // 主人公と仲間のほかに、立ち絵を持つ人。
  const guests = { boss: 'assets/portrait-noctis.webp', rita: 'assets/portrait-rita.webp' };

  const root = document.querySelector('#vn');
  const el = selector => root.querySelector(selector);
  const left = el('.vn-portrait.left'), right = el('.vn-portrait.right'), art = el('.vn-cg');
  const box = el('.vn-box'), text = el('.vn-text'), next = el('.vn-next'), setting = el('.vn-setting');
  const choices = el('.vn-choices'), log = el('.vn-history'), autoButton = el('[data-vn=auto]');
  // まだ出ていない字も、見えないまま置いておく。文字送りの途中で、行が動かないように。
  const unread = document.createElement('span');
  unread.className = 'vn-unread';
  let active = false, auto = false, instant = false, replay = false, queue, idx, result, onFinish, history;
  let leftId, rightId, place, fullText, shown, ticker = 0, nextTimer = 0, focusBefore;

  function stopTimers() {
    clearInterval(ticker);
    clearTimeout(nextTimer);
    ticker = nextTimer = 0;
  }

  const seated = id => Number.isInteger(id) ? !!heroes[id] : Object.hasOwn(guests, id ?? '');

  function nameOf(entry) {
    const h = heroes[entry.speaker];
    return h ? [h.name, h.title, h.color] :
      speakers[entry.speaker] || [entry.name || '', '', '#f8d29b'];
  }

  function setPortrait(node, id) {
    node.hidden = !seated(id);
    if (node.hidden || node.dataset.hero === String(id)) return;
    const image = node.querySelector('img');
    node.dataset.hero = String(id);
    image.src = assetPath(guests[id] || `assets/hero-${id}.webp`);
    image.alt = heroes[id]?.name || speakers[id][0];
    node.style.setProperty('--tint', heroes[id]?.color || speakers[id][2]);
  }

  function setPlace(name) {
    if (setting.textContent === name) return;
    setting.textContent = name;
    setting.hidden = !name;
    setting.classList.remove('moved');
    void setting.offsetWidth;
    setting.classList.add('moved');
  }

  // 右の席に、だれが立つか。左は主人公の席。
  function seat(entry) {
    const sp = entry.speaker;
    if (entry.right !== undefined) rightId = entry.right;
    if (seated(sp) && sp !== leftId) rightId = sp;
    if (entry.place) place = entry.place;
  }

  function stage(entry) {
    const sp = entry.speaker, illustration = illustrations[entry.cg];
    seat(entry);
    setPlace(place);
    art.hidden = !illustration;
    root.classList.toggle('illustrated', !!illustration);
    if (illustration && art.dataset.cg !== entry.cg) {
      art.dataset.cg = entry.cg;
      art.querySelector('img').src = assetPath(illustration[0]);
      art.querySelector('img').alt = illustration[1];
    }
    setPortrait(right, rightId);
    // 地の文は、左に立つ主人公の心の声。
    const narrating = sp === null && !entry.name;
    root.classList.toggle('solo', !seated(rightId));
    left.classList.toggle('speaking', sp === leftId || narrating);
    right.classList.toggle('speaking', seated(sp) && sp === rightId && sp !== leftId);
    const [name, role, color] = nameOf(entry);
    el('.vn-name').textContent = name;
    el('.vn-name').style.color = color;
    el('.vn-role').textContent = role;
    el('.vn-head').hidden = !name;
    box.style.setProperty('--tint', color);
    root.dataset.voice = narrating ? 'narration' : papers.includes(sp) ? 'paper' : 'speech';
  }

  function scheduleAdvance() {
    clearTimeout(nextTimer);
    if (auto && active && log.hidden && choices.hidden && shown >= fullText.length) {
      nextTimer = setTimeout(advance, Math.max(1600, 560 + fullText.length * 74));
    }
  }

  function setAuto(value) {
    auto = !!value;
    autoButton.setAttribute('aria-pressed', String(auto));
    autoButton.textContent = auto ? '自動中' : '自動';
    scheduleAdvance();
  }

  function reveal(count) {
    shown = Math.min(fullText.length, count);
    unread.textContent = fullText.slice(shown);
    text.replaceChildren(fullText.slice(0, shown), unread);
  }

  function completeLine() {
    stopTimers();
    shown = fullText.length;
    text.textContent = fullText;
    next.hidden = false;
    scheduleAdvance();
  }

  function showChoices(options) {
    next.hidden = true;
    choices.hidden = false;
    choices.innerHTML = options.map((c, i) => {
      const [main, perk] = c.label.split('　｜　');
      const body = perk
        ? `<span class="choice-body"><span>${main}</span><em class="choice-perk">${perk}</em></span>`
        : `<span>${c.label}</span>`;
      return `<button type="button" data-choice="${i}"><kbd>${i + 1}</kbd>${body}</button>`;
    }).join('');
    choices.firstElementChild?.focus({ preventScroll: true });
  }

  // 声に出した言葉だけを、かぎかっこに入れる。
  // 文節の折り返しで割れやすい言葉は、見えないつなぎ文字で、ひとかたまりにしておく。
  const whole = /手のひら|寝たふり|もうちょっと|よろこんで|ちょうちょ結び|女の子|男の子|たまご焼き|秋祭り|夜ふかし/g;
  const keep = line => line.replace(whole, word => [...word].join('\u2060'));
  const spoken = e => keep(root.dataset.voice === 'speech' ? `「${e.text}」` : e.text);

  function showEntry() {
    stopTimers();
    choices.hidden = true;
    choices.replaceChildren();
    if (idx >= queue.length) { finish(); return; }
    el('.vn-step').textContent = `${idx + 1} / ${queue.length}`;
    el('.vn-progress').style.transform = `scaleX(${(idx + 1) / queue.length})`;
    const e = queue[idx];
    if (e.choice) { showChoices(e.choice); return; }
    stage(e);
    if (e.sound) Sounds.play(e.sound);
    fullText = spoken(e);
    history.push({ name: nameOf(e)[0], text: fullText });
    if (instant) { completeLine(); return; }
    reveal(0);
    next.hidden = true;
    ticker = setInterval(() => {
      reveal(shown + 1);
      if (shown === fullText.length) completeLine();
    }, 24);
  }

  function choose(i) {
    const c = queue[idx]?.choice?.[i];
    if (!active || !c || !log.hidden) return;
    Sounds.play('select');
    result.choiceIndex = i;
    if (c.perk) result.perk = c.perk;
    if (c.flag) result.flag = c.flag;
    history.push({ name: '選択', text: c.label });
    queue.splice(idx, 1, ...(c.reply || []));
    root.focus({ preventScroll: true });
    showEntry();
  }

  function advance() {
    if (!active || !choices.hidden || !log.hidden) return;
    if (shown < fullText.length) { completeLine(); return; }
    Sounds.play('select');
    idx++;
    showEntry();
  }

  function toggleLog() {
    if (!active) return;
    if (!log.hidden) {
      log.hidden = true;
      (choices.hidden ? root : choices.firstElementChild).focus({ preventScroll: true });
      return;
    }
    setAuto(false);
    if (choices.hidden && shown < fullText.length) completeLine();
    const list = log.querySelector('div');
    list.replaceChildren();
    for (const line of history) {
      const p = document.createElement('p'), name = document.createElement('b');
      name.textContent = line.name;
      p.append(name, document.createTextNode(line.text));
      list.appendChild(p);
    }
    log.hidden = false;
    list.scrollTop = list.scrollHeight;
    el('[data-vn=back]').focus({ preventScroll: true });
  }

  function finish() {
    stopTimers();
    active = false;
    root.hidden = log.hidden = choices.hidden = true;
    choices.replaceChildren();
    document.getElementById('interface').inert = false;
    const cb = onFinish;
    onFinish = null;
    focusBefore?.focus?.({ preventScroll: true });
    cb?.(result);
  }

  // 図鑑で読み返しているときだけ使う。つづきの章へは進まない。
  function close() {
    if (!active || !replay || !log.hidden) return;
    Sounds.play('click');
    result.closed = true;
    finish();
  }

  // 力や結末が決まる選択は、読みとばさずにそこで止まる。
  function skip() {
    if (!active || !log.hidden) return;
    const matters = queue.findIndex((e, i) => i >= idx && e.choice?.some(c => c.perk || c.flag));
    if (replay || matters < 0) {
      Sounds.play('click');
      finish();
    } else if (matters > idx) {
      Sounds.play('click');
      const passed = queue.slice(idx, idx = matters).filter(e => !e.choice);
      passed.forEach(seat);
      const before = passed.pop();
      if (before) {
        stage(before);
        text.textContent = fullText = spoken(before);
        shown = fullText.length;
      }
      showEntry();
    }
  }

  function play(scene, options = {}) {
    if (!scene?.lines?.length) {
      options.onFinish?.({ perk: null, choiceIndex: -1, flag: null });
      return;
    }
    focusBefore = document.activeElement;
    document.getElementById('interface').inert = true;
    active = true;
    instant = !!options.calm;
    replay = !!options.replay;
    el('[data-vn=close]').hidden = !replay;
    el('[data-vn=skip]').textContent = replay ? '次へ' : 'スキップ';
    auto = false;
    autoButton.textContent = '自動';
    autoButton.setAttribute('aria-pressed', 'false');
    queue = scene.lines.slice();
    idx = 0;
    history = [];
    result = { perk: null, choiceIndex: -1, flag: null };
    onFinish = options.onFinish;
    leftId = scene.left ?? null;
    rightId = scene.right ?? null;
    el('.vn-chapter').textContent = scene.chapter || '';
    el('.vn-title').textContent = scene.title || '';
    setPlace(place = scene.setting || '');
    setPortrait(left, leftId);
    setPortrait(right, rightId);
    root.hidden = false;
    log.hidden = true;
    root.focus({ preventScroll: true });
    showEntry();
  }

  function handleKey(e) {
    if (!active) return false;
    const code = e.code, digit = Number(e.key) - 1;
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return true;
    if (code === 'KeyL' || (code === 'Escape' && !log.hidden)) { e.preventDefault(); toggleLog(); return true; }
    if (!log.hidden) return true;
    if (code === 'Escape') { e.preventDefault(); replay ? close() : skip(); }
    else if (code === 'KeyA') { e.preventDefault(); setAuto(!auto); }
    else if (!choices.hidden) {
      if (digit >= 0 && digit < choices.children.length) { e.preventDefault(); choose(digit); }
    } else if (code === 'Space' || code === 'Enter') {
      if (e.target.closest('button') && code === 'Enter') return true;
      e.preventDefault(); advance();
    }
    return true;
  }

  root.addEventListener('click', e => {
    const control = e.target.closest('button');
    if (control) {
      if (control.dataset.choice != null) choose(Number(control.dataset.choice));
      else if (control.dataset.vn === 'skip') skip();
      else if (control.dataset.vn === 'close') close();
      else if (control.dataset.vn === 'auto' && log.hidden) setAuto(!auto);
      else if (['log', 'back'].includes(control.dataset.vn)) toggleLog();
      return;
    }
    if (log.hidden && choices.hidden && !e.target.closest('.vn-top')) advance();
  });
  globalThis.VN = { play, skip, advance, handleKey, suspendAuto: () => setAuto(false), get active() { return active; } };
})();
