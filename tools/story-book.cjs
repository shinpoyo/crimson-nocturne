// 物語の全文を、読みもの（docs/story/*.md）として書き出す。本文を直したら `npm run story`。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const scripts = ['data', 'battle', 'bonds', 'script', 'cast', ...Array.from({ length: 9 }, (_, i) => 'route-' + i),
  'finale', 'episodes', 'episodes-2', 'episodes-3', 'story'];
for (const name of scripts) require(path.join(root, 'src', name + '.js'));
const { GameData, StoryData, Bonds, Finale } = globalThis;
const heroes = GameData.HEROES;
const files = ['rize', 'rose', 'serena', 'alicia', 'mimi', 'tsubaki', 'fiona', 'lulu', 'kohaku'];
// 本の中で、相棒をつとめる人。ゲームでは、最初に助けた人が相棒になる。
const partners = [1, 8, 5, 4, 7, 6, 3, 2, 0];
const names = { boss: '王', rita: 'リタ', bird: '小鳥' };
const papers = { letter: '手紙', notebook: '手帳', note: '書き置き', invite: '招待状', scribble: 'リタの字' };

function line(l) {
  const text = papers[l.speaker] ? `〔${papers[l.speaker]}〕${l.text.replaceAll('\n', '  \n')}`
    : l.name || l.speaker !== null ? `**${l.name || heroes[l.speaker]?.name || names[l.speaker]}**「${l.text}」` : l.text;
  return (l.place ? `*― ${l.place} ―*\n\n` : '') + text;
}

function body(lines) {
  return lines.map(l => l.choice ? l.choice.map(c =>
    `> ◆ ${c.label.split('　｜　')[0]}\n>\n` + c.reply.map(r => '> ' + line(r).replaceAll('\n\n', '\n>\n> ')).join('\n>\n')
  ).join('\n\n') : line(l)).join('\n\n');
}

const section = (scene, level = '##') => `${level} ${scene.chapter.split('　').pop()}　${scene.title}\n\n` +
  (scene.setting ? `*― ${scene.setting} ―*\n\n` : '') + body(scene.lines) + '\n';

const out = path.join(root, 'docs', 'story');
fs.mkdirSync(out, { recursive: true });
let total = 0;
function write(name, text) {
  total += text.replace(/[\s*>#◆―〔〕]/g, '').length;
  fs.writeFileSync(path.join(out, name + '.md'), text);
}

const index = ['# 紅月のノクターン　物語の本', '',
  'ゲームの中の物語を、そのまま書き出したものです。本文は `src/route-*.js`・`src/cast.js`・`src/finale.js`・`src/episodes*.js` にあります。', '',
  'ゲームでは、最初に助けた人が相棒になり、相棒の台詞は人によって変わります。この本では、ひとりずつ決めてあります。', '',
  '| 主人公 | 題 | この本の相棒 |', '| --- | --- | --- |'];

heroes.forEach((h, a) => {
  const p = StoryData.PROFILES[a], b = partners[a], team = [a, b, partners[b] === a ? (b + 1) % 9 : partners[b]];
  index.push(`| ${h.name} | [${p.title}](${a + 1}-${files[a]}.md) | ${heroes[b].name} |`);
  const endings = Object.keys(StoryData.ENDINGS);
  // 朝の場面は三つの結末で同じなので、ちがうところだけを先にならべる。
  const epilogues = endings.map(e => StoryData.buildEpilogue(a, b, team, e));
  const tail = epilogues[0].lines.findLastIndex((l, i) => {
    const other = epilogues[1].lines[i - epilogues[0].lines.length + epilogues[1].lines.length];
    return JSON.stringify(l) !== JSON.stringify(other);
  }) + 1;
  const same = epilogues[0].lines.length - tail;
  write(`${a + 1}-${files[a]}`, [
    `# ${p.title}`, `${h.name}の物語`, `> ${p.blurb}`,
    section(StoryData.buildPrologue(a)), section(StoryData.buildRescue(a, b, true)),
    section(StoryData.buildSong(a, 0)), section(StoryData.buildAltarStory(1, a, b)),
    section(StoryData.buildSong(a, 1)), section(StoryData.buildAltarStory(2, a, b)),
    section(StoryData.buildSong(a, 2)), section(StoryData.buildBossScene(a, b, team, 3)),
    `## 終章　${epilogues[0].title}`,
    ...endings.map((e, i) => `### 結末「${StoryData.ENDINGS[e]}」\n\n${body(epilogues[i].lines.slice(0, epilogues[i].lines.length - same))}`),
    '### そして、朝', body(epilogues[0].lines.slice(tail)),
    '## ほかの人を助けたとき',
    ...heroes.filter(x => x.id !== a && x.id !== b).map(x => {
      const meet = StoryData.buildRescue(a, x.id, false);
      return `### ${x.name}\n\n${body(meet.lines)}`;
    })
  ].join('\n\n') + '\n');
});

write('finale', [`# 最終章　${Finale.title}`, ...Finale.chapters.map((_, n) => section(StoryData.buildFinale(n)))].join('\n\n') + '\n');
write('episodes', ['# 絆物語', ...heroes.map((h, a) =>
  `## ${h.name}\n\n` + [0, 1, 2].map(n => section(StoryData.buildBondScene(a, n), '###')).join('\n'))].join('\n\n') + '\n');
write('partners', ['# 相棒の台詞とふたりの掛け合い', ...heroes.map((h, b) => {
  const a = (b + 1) % 9, P = globalThis.Cast.PARTNERS[b];
  return `## ${h.name}\n\n` + Object.entries(P).map(([k, v]) => `**${k}**\n\n` + body(globalThis.Script.parse(v, { a, b }))).join('\n\n');
}), '## ふたりの掛け合い', ...heroes.flatMap((x, a) => heroes.slice(a + 1).map(y => {
  const pair = Bonds.get(a, y.id);
  return `**${pair.name}**（${x.name}・${y.name}）　` + pair.lines.map(l => `${heroes[l.id].name}「${l.text}」`).join('　');
}))].join('\n\n') + '\n');
index.push('', '- [最終章　' + Finale.title + '](finale.md)', '- [絆物語　27話](episodes.md)', '- [相棒の台詞・ふたりの掛け合い](partners.md)', '');
fs.writeFileSync(path.join(out, 'README.md'), index.join('\n'));
console.log('docs/story', total.toLocaleString('ja-JP'), '字');
