// 台本（route-*.js・cast.js・finale.js・episodes.js）から、会話の場面を組み立てる。
(() => {
  'use strict';

  const { PARTNERS } = Cast;
  // 主人公が決めぜりふを言うのは戦闘中。紹介文は cast.js にある。
  const PROFILES = Cast.PROFILES.map(p => ({ ...p, title: Routes[p.id].title, blurb: Routes[p.id].blurb, ...Routes[p.id].battle }));
  // リタが九人をたずねた順番。朝ごはんの思い出話も、この順に出てくる。
  const VISITS = [
    { hero: 4, time: '4:30', place: 'お城の台所', gift: '寝たふりの、感想' },
    { hero: 1, time: '7:00', place: '天文台', gift: '日曜日の天気予報' },
    { hero: 5, time: '9:00', place: '桜のお社', gift: '仲直りの結び方' },
    { hero: 6, time: '10:30', place: '森の見張り台', gift: '手紙が一通' },
    { hero: 3, time: '12:00', place: 'お城の武器庫', gift: 'あやまる練習' },
    { hero: 2, time: '13:30', place: '町の救護所', gift: 'さいごの、ひとこと' },
    { hero: 0, time: '15:00', place: '薔薇館の庭', gift: 'お茶の約束' },
    { hero: 8, time: '17:00', place: '祭り通り', gift: '焼きそば、二人前' },
    { hero: 7, time: '18:00', place: '夜市のはずれ', gift: '朝寝坊の夢、ひとつ' }
  ];
  const ENDINGS = { release: 'いってらっしゃい', answer: '三百十二段', duet: 'おかえり' };
  const CHAPTERS = [
    { id: 'prologue', num: '序章' },
    { id: 'rescue', num: '出会い' },
    { id: 'altar1', num: '第一幕' },
    { id: 'altar2', num: '第二幕' },
    { id: 'boss', num: '第三幕' },
    { id: 'epilogue', num: '終章' }
  ];
  const chapterOf = id => CHAPTERS.find(c => c.id === id);

  // 相棒がまだいないときに読み返しても、話がつながるようにする。
  const someone = (a, b) => Number.isInteger(b) && b !== a ? b : (a + 1) % PROFILES.length;

  function chapterTitle(a, id, b) {
    const names = Routes[a].names;
    if (id === 'rescue') return Number.isInteger(b) ? GameData.HEROES[b].name + 'を助ける' : 'ひとりめの仲間';
    return names[{ prologue: 0, altar1: 1, altar2: 2, boss: 3, epilogue: 4 }[id]];
  }

  function scene(a, b, id, text, slots) {
    return {
      id: `${id}-${a}`, hero: a,
      chapter: `${GameData.HEROES[a].name}編　${chapterOf(id).num}`,
      title: chapterTitle(a, id, b),
      setting: '', left: a, right: b ?? null,
      lines: Script.parse(text, { a, b, slots })
    };
  }

  function buildPrologue(a) {
    return scene(a, null, 'prologue', Routes[a].prologue);
  }

  function buildRescue(a, b, first) {
    const route = Routes[a], p = PARTNERS[b];
    return scene(a, b, 'rescue', route.meet[b] + (first ? route.first : p.soup), p);
  }

  function buildAltarStory(num, a, partner) {
    const route = Routes[a], b = someone(a, partner), p = PARTNERS[b];
    return scene(a, b, 'altar' + num, route['lock' + num], { ...p, react: route.react[b], push: route.push[b] });
  }

  function buildBossScene(a, partner, team, songs) {
    const b = someone(a, partner), p = PARTNERS[b];
    const members = (team || []).filter(id => id !== a);
    if (!members.length) members.push(b);
    const stand = members.flatMap(id => Script.parse(PARTNERS[id].stand, { a, b: id }));
    const built = scene(a, b, 'boss', Routes[a].boss, { ...p, stand });
    // 小鳥の声を聞かせる選択は、三回とも追いついたときだけ。
    for (const line of built.lines) {
      if (line.choice) line.choice = line.choice.filter(c => c.flag !== 'duet' || songs >= 3);
    }
    return built;
  }

  function buildEpilogue(a, partner, team, decision) {
    const b = someone(a, partner), route = Routes[a];
    const key = ENDINGS[decision] ? decision : 'release';
    // 朝ごはんには全員が来ている。いっしょに戦った仲間から、三人以上が話す。
    const order = VISITS.map(v => v.hero).filter(id => id !== a);
    const talkers = new Set((team || []).filter(id => id !== a));
    for (const id of order) if (talkers.size < 3) talkers.add(id);
    const hours = order.filter(id => talkers.has(id)).flatMap(id => Script.parse(PARTNERS[id].hours, { a, b: id }));
    const built = scene(a, b, 'epilogue', route[key] + route.morning + route.last, { hours });
    return { ...built, ending: key };
  }

  function buildSong(a, n) {
    const text = Routes[a].birds[n];
    if (!text) return null;
    return {
      id: `song-${a}-${n}`, hero: a, chapter: `${GameData.HEROES[a].name}編　小鳥の声`,
      title: ['ひとつめ', 'ふたつめ', 'みっつめ'][n], setting: '', left: a, right: null,
      lines: Script.parse(text, { a, b: null })
    };
  }

  const FINALE = { title: Finale.title, chapters: Finale.chapters.map(c => c.title) };
  function buildFinale(n) {
    const part = Finale.chapters[n];
    if (!part) return null;
    return {
      id: 'finale-' + n, chapter: `最終章　${n + 1} / ${Finale.chapters.length}`, title: part.title,
      setting: part.setting, left: part.left, right: null,
      lines: Script.parse(part.text, { a: null, b: null })
    };
  }

  function buildBondScene(heroId, epIndex) {
    const ep = Episodes[heroId]?.[epIndex];
    if (!ep) return null;
    return {
      id: `bond-${heroId}-${ep.ep}`, chapter: `${GameData.HEROES[heroId].name}　第${ep.ep}話`,
      title: ep.title, setting: ep.setting, left: heroId, right: null,
      lines: Script.parse(ep.text, { a: heroId, b: ep.guest })
    };
  }

  globalThis.StoryData = {
    PROFILES, VISITS, ENDINGS, CHAPTERS, FINALE, BOND_EPISODES: Episodes, chapterTitle,
    buildPrologue, buildRescue, buildAltarStory, buildBossScene, buildEpilogue, buildSong, buildFinale, buildBondScene
  };
})();
