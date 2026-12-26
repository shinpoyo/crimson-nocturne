// 物語の棚。選んだ主人公の物語、リタの一日、最終章をならべる。main.js が、どこまで読んだかを渡す。
(() => {
  'use strict';

  const heroes = GameData.HEROES;
  const { PROFILES, VISITS, ENDINGS, CHAPTERS, FINALE, chapterTitle } = StoryData;
  const avatar = i => assetPath(`assets/avatar-${i}.webp`);
  // 第三幕のおわりの選択肢と、おなじ呼び名にしておく。
  const HOW = {
    release: h => `王さまと戦うまえに、「${h.name}が鳴らす朝」を選ぶ`,
    answer: () => '王さまと戦うまえに、「王さまと歩く朝」を選ぶ',
    duet: () => '小鳥の声を三回とも聞いてから、「小鳥がとどける朝」を選ぶ'
  };

  function strip(selected, view) {
    return `<div class="gal-strip">${heroes.map(h => {
      const open = view.isUnlocked(h.id), read = view.isCleared(h.id);
      const state = !open ? '（未解放）' : read ? '（読了）' : '';
      return `<button class="gal-thumb${open ? '' : ' locked'}${read ? ' read' : ''}" data-action="gal-hero" data-id="${h.id}"
        aria-pressed="${h.id === selected}" style="--tint:${h.color}" title="${h.name}${state}"><img src="${avatar(h.id)}" alt="${h.name}${state}"></button>`;
    }).join('')}</div>`;
  }

  function route(a, view) {
    const h = heroes[a], p = PROFILES[a], r = view.routeOf(a);
    if (!view.isUnlocked(a)) {
      return `<section class="route locked" style="--tint:${h.color}">
        <header class="route-head"><small>${h.name}の物語</small><h3>${p.title}</h3><p>${p.blurb}</p></header>
        <p class="route-lock">まだ、鎖につかまっています。<br>戦いの中で${h.name}を助けると、主人公に選んで読めるようになります。</p>
      </section>`;
    }
    const chapters = CHAPTERS.map(c => {
      const cast = r.chapters[c.id], open = !!cast;
      const title = open || c.id !== 'rescue' ? chapterTitle(a, c.id, cast?.partner) : 'ひとりめの仲間';
      return `<button class="gal-chapter${open ? '' : ' locked'}" data-action="play-main" data-chapter="${c.id}" ${open ? '' : 'disabled'}>
        <span class="ch-num">${c.num}</span>
        <div class="ch-info"><strong>${open ? title : '？？？'}</strong></div>
        <span class="ep-state">${open ? '読む' : 'まだ'}</span>
      </button>`;
    }).join('');
    const met = Object.keys(r.met).map(Number);
    const faces = heroes.filter(x => x.id !== a).map(x => {
      const open = met.includes(x.id);
      return `<button class="met-face${open ? '' : ' locked'}" data-action="play-meet" data-id="${x.id}" ${open ? '' : 'disabled'}
        style="--tint:${x.color}" title="${open ? x.name + 'を助けたときの話' : 'まだ助けていない'}"><img src="${avatar(x.id)}" alt="${x.name}"></button>`;
    }).join('');
    const birds = ['ひとつめ', 'ふたつめ', 'みっつめ'].map((name, n) =>
      `<button class="bird-voice" data-action="play-bird" data-id="${n}" ${n < r.songs ? '' : 'disabled'}>${n < r.songs ? name : '？'}</button>`).join('');
    const endings = Object.entries(ENDINGS).map(([key, name]) => {
      const open = !!r.endings[key];
      return `<button class="ending-entry" data-action="ending" data-ending="${key}" ${open ? '' : 'disabled'}>
        <span>${open ? name : 'まだ見ていない結末'}</span><small>${HOW[key](h)}</small></button>`;
    }).join('');
    const any = Object.keys(r.chapters).length > 0;
    return `<section class="route" style="--tint:${h.color}">
      <header class="route-head">
        <small>${h.name}の物語</small><h3>${p.title}</h3><p>${p.blurb}</p>
        ${any ? '<button class="route-play" data-action="play-route">はじめから、つづけて読む</button>'
          : `<button class="route-play" data-action="next-hero" data-id="${a}">${h.name}で出かける</button>`}
      </header>
      <div class="route-chapters">${chapters}</div>
      <div class="route-extras">
        <div><b>仲間を助けたとき</b><div class="met-faces">${faces}</div></div>
        <div><b>小鳥の声</b><div class="bird-voices">${birds}</div></div>
      </div>
      <div class="ending-entries">${endings}</div>
    </section>`;
  }

  function deliveries(view) {
    const count = heroes.filter(h => view.isCleared(h.id)).length;
    const rows = VISITS.map(v => {
      const got = view.isCleared(v.hero);
      return `<li class="${got ? 'got' : ''}" style="--tint:${heroes[v.hero].color}">
        <time>${v.time}</time><img src="${avatar(v.hero)}" alt="${heroes[v.hero].name}">
        <span><b>${v.place}</b><small>${got ? v.gift : '？？？'}</small></span></li>`;
    }).join('');
    const open = count === heroes.length;
    const parts = FINALE.chapters.map((name, n) =>
      `<button class="gal-chapter" data-action="play-finale" data-id="${n}"><span class="ch-num">${n + 1}</span>
        <div class="ch-info"><strong>${name}</strong></div><span class="ep-state">${n < view.finale ? '既読' : '読む'}</span></button>`).join('');
    const finale = `<section class="finale-card${open ? ' open' : ''}">
        <small>最終章</small><h3>${FINALE.title}</h3>
        ${open ? `<button class="route-play" data-action="play-finale" data-id="0" data-all="1">はじめから、つづけて読む</button>${parts}`
          : '<p>九つぜんぶとどくと、読めるようになります。</p>'}
      </section>`;
    return `<aside class="deliveries">
      ${open ? finale : ''}
      <h3>リタの、さいごの一日</h3>
      <p>一年まえのお祭りの日、リタは九人をたずねました。<br>物語をひとつ読みおえると、預けものがひとつ、王さまにとどきます。<b>${count} / 9</b></p>
      <ol>${rows}</ol>
      ${open ? '' : finale}
    </aside>`;
  }

  globalThis.Archive = {
    story: (a, view) => `<div class="story-view">${strip(a, view)}<div class="story-columns">${route(a, view)}${deliveries(view)}</div></div>`
  };
})();
