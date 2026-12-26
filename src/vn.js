(() => {
  'use strict';

  const heroes = GameData.HEROES;
  const illustrations = {
    ...Object.fromEntries(heroes.map(h => ['memory-' + h.id, ['assets/memory-' + h.id + '.webp', h.name + 'の回想']])),
    noctis: ['assets/noctis.webp', '鐘楼で片翼の小鳥を握る夜王ノクティス'],
    rita: ['assets/rita.webp', '鐘守リタと、作りかけの小鳥'],
    dawn: ['assets/dawn.webp', '朝日に向かって飛び立つ小鳥']
  };
  const speakers = {
    boss: ['ノクティス', '夜の王', '#ff7791'],
    rita: ['リタ', '鐘守・時計職人', '#7aeadd'],
    bird: ['小鳥の声', '録音', '#9ffff4'],
    letter: ['手紙', '', '#f8dfaa']
  };
  const root = document.querySelector('#vn');
  const el = selector => root.querySelector(selector);
  const left = el('.vn-portrait.left'), right = el('.vn-portrait.right'), art = el('.vn-cg');
  const box = el('.vn-box'), text = el('.vn-text'), next = el('.vn-next');
  const choices = el('.vn-choices'), log = el('.vn-history'), autoButton = el('[data-vn=auto]');
  let active = false, auto = false, instant = false, queue, idx, result, onFinish, history;
  let leftId, rightId, fullText, shown, ticker = 0, nextTimer = 0, focusBefore;

  function stopTimers() {
    clearInterval(ticker);
    clearTimeout(nextTimer);
    ticker = nextTimer = 0;
  }

  function nameOf(entry) {
    const h = heroes[entry.speaker];
    return h ? [h.name, h.title, h.color] :
      speakers[entry.speaker] || [entry.name || '', '', '#f8d29b'];
  }

  function setPortrait(node,id) {
    node.hidden = !heroes[id];
    if (node.hidden) return;
    if (node.dataset.hero !== String(id)) {
      node.dataset.hero = String(id);
      node.querySelector('img').src = assetPath(`assets/hero-${id}.webp`);
      node.querySelector('img').alt = heroes[id].name;
      node.style.setProperty('--tint',heroes[id].color);
    }
  }

  function stage(entry) {
    const sp = entry.speaker;
    const cg = entry.cg || (sp === 'boss' ? 'noctis' : sp === 'rita' ? 'rita' : '');
    const illustration = illustrations[cg];
    art.hidden = !illustration;
    root.classList.toggle('illustrated',!!illustration);
    if (illustration && art.dataset.cg !== cg) {
      art.dataset.cg = cg;
      art.querySelector('img').src = assetPath(illustration[0]);
      art.querySelector('img').alt = illustration[1];
    }
    if (Number.isInteger(sp) && sp !== leftId && sp !== rightId) {
      rightId = sp;
      setPortrait(right,rightId);
    }
    root.classList.toggle('solo', rightId == null);
    left.classList.toggle('speaking', sp === leftId || (rightId == null && !Number.isInteger(sp)));
    right.classList.toggle('speaking', Number.isInteger(sp) && sp === rightId);
    const [name,role,color] = nameOf(entry);
    el('.vn-name').textContent = name;
    el('.vn-name').style.color = color;
    el('.vn-role').textContent = role;
    el('.vn-head').hidden = !name;
    box.style.setProperty('--tint',color);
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

  function completeLine() {
    stopTimers();
    shown = fullText.length;
    text.textContent = fullText;
    next.hidden = false;
    scheduleAdvance();
  }

  function showEntry() {
    stopTimers();
    choices.hidden = true;
    choices.replaceChildren();
    if (idx >= queue.length) { finish(); return; }
    el('.vn-step').textContent = `${idx+1} / ${queue.length}`;
    const e = queue[idx];
    if (e.choice) {
      next.hidden = true;
      choices.hidden = false;
      choices.innerHTML = e.choice.map((c,i) => {
        const [main, perk] = c.label.split('　｜　');
        const body = perk
          ? `<span class="choice-body"><span>${main}</span><em class="choice-perk">${perk}</em></span>`
          : `<span>${c.label}</span>`;
        return `<button type="button" data-choice="${i}"><kbd>${i+1}</kbd>${body}</button>`;
      }).join('');
      choices.firstElementChild?.focus({preventScroll:true});
      return;
    }
    stage(e);
    fullText = e.text;
    history.push({ name: nameOf(e)[0], text: fullText });
    if (instant) { completeLine(); return; }
    shown = 0;
    text.textContent = '';
    next.hidden = true;
    ticker = setInterval(() => {
      shown = Math.min(fullText.length,shown + 1);
      text.textContent = fullText.slice(0,shown);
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
    history.push({name:'選択', text:c.label});
    queue.splice(idx,1,...(c.reply || []));
    root.focus({preventScroll:true});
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
      (choices.hidden ? root : choices.firstElementChild).focus({preventScroll:true});
      return;
    }
    setAuto(false);
    if (choices.hidden && shown < fullText.length) completeLine();
    const list = log.querySelector('div');
    list.replaceChildren();
    for (const line of history) {
      const p = document.createElement('p'), name = document.createElement('b');
      name.textContent = line.name;
      p.append(name,document.createTextNode(line.text));
      list.appendChild(p);
    }
    log.hidden = false;
    list.scrollTop = list.scrollHeight;
    el('[data-vn=back]').focus({preventScroll:true});
  }

  function finish() {
    stopTimers();
    active = false;
    root.hidden = log.hidden = choices.hidden = true;
    choices.replaceChildren();
    document.getElementById('interface').inert = false;
    const cb = onFinish;
    onFinish = null;
    focusBefore?.focus?.({preventScroll:true});
    cb?.(result);
  }

  function skip() {
    if (!active || !log.hidden) return;
    Sounds.play('click');
    finish();
  }

  function play(scene, options = {}) {
    if (!scene?.lines?.length) {
      options.onFinish?.({perk:null,choiceIndex:-1,flag:null});
      return;
    }
    focusBefore = document.activeElement;
    document.getElementById('interface').inert = true;
    active = true;
    instant = !!options.calm;
    auto = false;
    autoButton.textContent = '自動';
    autoButton.setAttribute('aria-pressed','false');
    queue = scene.lines.slice();
    idx = 0;
    history = [];
    result = {perk:null,choiceIndex:-1,flag:null};
    onFinish = options.onFinish;
    leftId = scene.left ?? null;
    rightId = scene.right ?? null;
    el('.vn-chapter').textContent = scene.chapter || '';
    el('.vn-title').textContent = scene.title || '';
    el('.vn-setting').textContent = scene.setting || '';
    el('.vn-setting').hidden = !scene.setting;
    setPortrait(left,leftId);
    setPortrait(right,rightId);
    root.hidden = false;
    log.hidden = true;
    root.focus({preventScroll:true});
    showEntry();
  }

  function handleKey(e) {
    if (!active) return false;
    const code = e.code, digit = Number(e.key)-1;
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return true;
    if (code === 'KeyL' || (code === 'Escape' && !log.hidden)) { e.preventDefault(); toggleLog(); return true; }
    if (!log.hidden) return true;
    if (code === 'Escape') { e.preventDefault(); skip(); }
    else if (code === 'KeyA') { e.preventDefault(); setAuto(!auto); }
    else if (!choices.hidden) {
      if (digit >= 0 && digit < choices.children.length) { e.preventDefault(); choose(digit); }
    } else if (code === 'Space' || code === 'Enter') {
      if (e.target.closest('button') && code === 'Enter') return true;
      e.preventDefault(); advance();
    }
    return true;
  }

  root.addEventListener('click',e => {
    const control = e.target.closest('button');
    if (control) {
      if (control.dataset.choice != null) choose(Number(control.dataset.choice));
      else if (control.dataset.vn === 'skip') skip();
      else if (control.dataset.vn === 'auto' && log.hidden) setAuto(!auto);
      else if (['log','back'].includes(control.dataset.vn)) toggleLog();
      return;
    }
    if (log.hidden && choices.hidden && !e.target.closest('.vn-top')) advance();
  });
  globalThis.VN = { play, skip, advance, handleKey, suspendAuto: () => setAuto(false), get active() { return active; } };
})();
