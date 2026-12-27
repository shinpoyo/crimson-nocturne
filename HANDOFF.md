# 紅月のノクターン v7.0.0 引き継ぎ

[起動・操作方法](README.md)　[試遊記録](docs/playtest.md)　[素材記録](docs/art.md)

## v7.0.0 の変更点

- **物語をすべて外した。** 「出撃する」を押すと、すぐ戦いが始まる。戦いが止まるのは、レベルアップのカード・ほこら・地図・一時停止・結果だけ。
  - 消したもの：本編、出会いと小鳥の会話、結末、絆物語、掛け合い、最終章、会話画面、物語図鑑、物語の本と設計書、会話専用の絵4枚、本文用の書体。
  - もどすとき：v6.0.0 はコミット `dc0ede8` にすべてある。1ファイルなら `git checkout dc0ede8 -- src/route-0.js` のように取り出せる。
  - 出発前の会話の選択でもらえた力（最大HP +20 など）も、いっしょに無くなった。勝ちやすさは変わっていない（[試遊記録](docs/playtest.md)）。
- **残したもの**：助けた人から主人公に選べる仕組み、絆、連携奥義、9人のイラスト。戦いの途中の短いひとことは、仲間になったとき（[data.js](src/data.js) の `joinLine`）と、覚醒・ボス登場・「やさしい」で立ち上がるとき（[cast.js](src/cast.js) の `awaken`・`boss`・`rise`・`lend`）。
- **ボスの登場と、とどめのあとに短い演出を足した。**
  - 切り抜き：[main.js](src/main.js) の `cutIn`。連携奥義と同じもの。顔の位置は、[cast.js](src/cast.js) の `face`（立ち絵の中の、顔のまんなかの高さ）で合わせる。
  - 決着：[battle.js](src/battle.js) の `settle`。時間と記録は止めたまま、残りの光だけを動かし、勝ちは1.7秒、負けは0.7秒で結果を出す（[main.js](src/main.js) の `endAt`）。
- **キャラクター図鑑**：プロフィール・武器の成長・絆を1ページにまとめた（[main.js](src/main.js) の `renderGallery`）。イラストは絆 `PICTURE_RANK`（Lv.2）で開く。
- **保存データ**は `nocturne-v6` のまま。v3〜v6 の、助けた人・戦績・絆・設定を引き継ぐ。物語の既読は読まずに残してあるので、v6.0.0 にもどしても続きから読める。

## 直すときの手順

1. 日本語を変えたら `npm.cmd run font`（使う文字だけの明朝体を作りなおす）。
2. `npm.cmd run build`（単体版）。
3. テスト。単体版でも画面テストを流す。
4. 公開する版を上げるときは、[index.html](index.html) の `Ver.` と、読み込みの `?v=` を同じ番号にする。前の版を開いた人のブラウザには、ファイルが10分残る。番号が変わらないと、新しい画面に古いプログラムが混ざり、戦いを始められない。

```powershell
npm.cmd run font
npm.cmd run build
npm.cmd test
$env:GAME_HTML = 'dist/Crimson-Nocturne.html'
node --test tests/game.test.cjs
Remove-Item Env:GAME_HTML
```

画面テストで長いのは `a rescue never` と `one whole run` の2件。`--test-name-pattern` と `--test-skip-pattern` で分けて同時に流すと、開発版と単体版を合わせて30秒ほどで終わる。

強さを変えたら、`node tools/simulate.cjs casual all 11 2` で勝ち負けを測る。最後に `easy` を付けると「やさしい」になる。基準の数字は [試遊記録](docs/playtest.md)。

`tests/pilot.cjs` は、ブラウザの中で1回の戦いを自動で遊ぶ道具。通しで止まらないことを確かめるときに使う。

## 状態

- 単体テスト15件、画面テスト8件（開発版・単体版とも）が合格。Windows の Chrome と Node.js 24 で確認。
- スマートフォン実機、Safari、Firefox、人による通しプレイは未確認。
- `main` へプッシュすると、[公開版（GitHub Pages）](https://shinpoyo.com/crimson-nocturne/) に反映される。
