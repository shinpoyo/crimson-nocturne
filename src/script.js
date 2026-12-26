/*
 * 台本の読みとり。物語の本文は、下の書き方でそのまま読める形にしておく。
 *
 *   地の文                    （主人公の一人称）
 *   リゼ「台詞」              名前は、九人のほか 王・リタ・小鳥・相棒・みんな・町の人・子ども・手帳 など
 *   絵：memory-0 / 絵：なし   ここから先の一枚絵
 *   場所：城の食堂            画面上の場所
 *   人：ミミ / 人：なし       右側に立つ人
 *   音：bell                  つぎの行といっしょに鳴らす
 *   ＋dinner                  ほかの台本を差しこむ（slots）
 *   ／                        おなじページの中で、行をかえる（手紙や手帳で使う）
 *   ＞ 選択肢 ｜ 効果 #hp     つづく「　」全角空白はじまりの行が、選んだあとの返事
 *   {A} {B}                   主人公・相棒の呼び名。話している人の呼び方になる
 */
(() => {
  'use strict';

  const names = GameData.HEROES.map(h => h.name);
  const extras = {
    王: 'boss', リタ: 'rita', 小鳥: 'bird', 手帳: 'notebook', 書き置き: 'note',
    招待状: 'invite', 手紙: 'letter', リタの字: 'scribble'
  };
  const CROWD = ['みんな', '町の人', '子ども'];
  const PERKS = ['hp', 'power', 'bond'];

  const nicknames = ['リゼっち', 'ロゼっち', 'セレっち', 'アリっち', 'ミミっち', 'つばきち', 'フィオっち', 'ルルっち', 'コハっち'];
  const suffix = { 1: 'ちゃん', 2: 'さん', 4: 'さま', 5: 'さん' };
  function call(from, to) {
    if (from === to || from == null) return names[to];
    return from === 8 ? nicknames[to] : names[to] + (suffix[from] || '');
  }

  function speech(raw, cast) {
    const m = raw.match(/^([^「」『』、。]{1,6})「(.*)」$/);
    if (!m) return { speaker: null, text: raw };
    const [, who, text] = m;
    if (who === '相棒') return { speaker: cast.b, text };
    if (CROWD.includes(who)) return { speaker: null, name: who, text };
    const hero = names.indexOf(who);
    if (hero >= 0) return { speaker: hero, text };
    return extras[who] ? { speaker: extras[who], text } : { speaker: null, text: raw };
  }

  function parse(source, cast = {}) {
    if (Array.isArray(source)) return source;
    const out = [], slots = cast.slots || {};
    let cg = '', sound = '', place = '', seat, option = null;
    const fill = (text, speaker) => {
      const from = Number.isInteger(speaker) ? speaker : cast.a;
      return text.replace(/\{([AB])\}/g, (_, key) => call(from, key === 'A' ? cast.a : cast.b));
    };
    const entry = raw => {
      const line = speech(raw, cast);
      line.text = fill(line.text, line.speaker).replaceAll('／', '\n');
      if (cg) line.cg = cg;
      if (sound) { line.sound = sound; sound = ''; }
      if (place) { line.place = place; place = ''; }
      if (seat !== undefined) { line.right = seat; seat = undefined; }
      return line;
    };
    const insert = (name, into) => {
      const inserted = parse(slots[name.trim()] || '', { ...cast, slots: {} });
      for (const item of inserted) into.push(cg && !item.choice && !item.cg ? { ...item, cg } : item);
    };
    for (const row of String(source || '').split('\n')) {
      const text = row.replace(/[ \t\r]+$/, '');
      if (!text || text.startsWith('//')) continue;
      const mark = text.match(/^(絵|音|場所|人)：(.+)$/);
      if (text.startsWith('　') && option) {
        const inner = text.slice(1), cue = inner.match(/^(絵|音)：(.+)$/);
        if (cue && cue[1] === '音') sound = cue[2];
        else if (cue) cg = cue[2] === 'なし' ? '' : cue[2];
        else if (inner.startsWith('＋')) insert(inner.slice(1), option.reply);
        else option.reply.push(entry(inner));
      } else if (text.startsWith('＞')) {
        const [, body, tag] = text.match(/^＞\s*(.*?)(?:\s*#(\w+))?$/);
        const [label, effect] = body.split(/\s*｜\s*/);
        option = { label: fill(label, cast.a) + (effect ? '　｜　' + effect : ''), reply: [] };
        if (tag) option[PERKS.includes(tag) ? 'perk' : 'flag'] = tag;
        const last = out[out.length - 1];
        if (last?.choice && !last.closed) last.choice.push(option);
        else out.push({ choice: [option] });
      } else {
        const last = out[out.length - 1];
        if (last?.choice) Object.defineProperty(last, 'closed', { value: true, enumerable: false });
        option = null;
        if (mark?.[1] === '絵') cg = mark[2] === 'なし' ? '' : mark[2];
        else if (mark?.[1] === '音') sound = mark[2];
        else if (mark?.[1] === '場所') place = mark[2];
        else if (mark?.[1] === '人') seat = mark[2] === 'なし' ? null : names.indexOf(mark[2]);
        else if (text.startsWith('＋')) insert(text.slice(1), out);
        else out.push(entry(text));
      }
    }
    return out;
  }

  const Routes = [];
  Routes.add = (id, chapters) => { Routes[id] = { ...Routes[id], ...chapters }; };

  globalThis.Script = { parse, call };
  globalThis.Routes = Routes;
})();
