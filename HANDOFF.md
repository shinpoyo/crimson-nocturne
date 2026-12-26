# 紅月のノクターン v6.0.0 引き継ぎ

[起動・操作方法](README.md)　[物語の設計書](docs/story-bible.md)　[物語の本](docs/story/README.md)　[試遊記録](docs/playtest.md)　[素材記録](docs/art.md)

## v6.0.0 の変更点

- **物語を全面的に作り替えた。** 「朝を止めた王さまと、四十分遅刻した主人公」の一晩を、9人がそれぞれの声で語る。以前の本編・絆物語・掛け合い・戦闘中の台詞は残していない。書くときの決まりと日付は [設計書](docs/story-bible.md) に合わせる。
- **本文と仕組みを分けた。** 本文は `src/route-0.js`〜`route-8.js`・`cast.js`・`finale.js`・`episodes*.js`・`bonds.js`。書き方は [script.js](src/script.js) の冒頭、場面の組み立ては [story.js](src/story.js)。
- **会話画面**（[vn.js](src/vn.js)・[story.css](src/story.css)）：地の文・台詞・紙の文を見分けられる表示、文節での改行、動かない文字送り、選択肢で止まるスキップ、王とリタの立ち絵。
- **物語図鑑**（[archive.js](src/archive.js)）：章・出会い・小鳥の声・三つの結末・リタの一日・最終章。9人ぶん読みおえると最終章が開く。
- **言葉をやさしくした。** 祭壇→錠前、鐘守の敵→鍵番、石碑→ほこら、聖遺物→宝物、契約→お願いごと。錠前は、ふたりいないと開けられない。
- **「やさしい」難易度を足した。** 受けるダメージが半分で、倒れても立ち上がる。物語だけを読みたい人も、朝まで行ける。「ふつう」の数値は変えていない。
  - 戦闘：[battle.js](src/battle.js) の `easy`（いつ切りかえてもいい）・`_hurt`・`_rise`。割合は `EASY_DAMAGE` と `EASY_RISE`。
  - 画面：[main.js](src/main.js) の `setEasy`。主人公選択・設定・敗北画面の3か所から変えられる。
  - 起き上がるときの一言と、仲間が手を貸すときの一言は [cast.js](src/cast.js) の `rise` と `lend`。
- **保存データ**は `nocturne-v6`。v5・v4・v3 から、助けた人・戦績・絆を引き継ぎ、物語の既読だけ新しく始める。

## 直すときの手順

1. 日本語を変えたら `npm.cmd run font`（使う文字だけの明朝体を作りなおす）。
2. `npm.cmd run build`（単体版）、`npm.cmd run story`（物語の本）。
3. テスト。単体版でも画面テストを流す。

```powershell
npm.cmd run font
npm.cmd run build
npm.cmd run story
npm.cmd test
$env:GAME_HTML = 'dist/Crimson-Nocturne.html'
node --test tests/game.test.cjs
Remove-Item Env:GAME_HTML
```

強さを変えたら、`node tools/simulate.cjs casual all 11 2` で勝ち負けを測る。最後に `easy` を付けると「やさしい」になる。基準の数字は [試遊記録](docs/playtest.md)。

`tests/pilot.cjs` は、ブラウザの中で一晩を自動で遊び、会話を一ページずつ読む道具。物語の順番を確かめるときに使う。

## 状態

- 単体テスト17件、画面テスト8件（開発版・単体版とも）が合格。Windows の Chrome と Node.js 24 で確認。
- スマートフォン実機、Safari、Firefox、人による通しプレイは未確認。
- `main` へプッシュすると、[公開版（GitHub Pages）](https://shinpoyo.com/crimson-nocturne/) に反映される。
