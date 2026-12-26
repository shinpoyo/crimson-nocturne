# 紅月のノクターン 素材記録（Ver. 6.0.0）

画像はすべて新規生成したオリジナル素材を使用し、外部サービスへの実行時アクセスは行わない。戦闘用スプライトの記録は [既存3人＋敵](../assets/actors/prompts.md) および [追加6人](../assets/actors/new-prompts.md) にある。

| 素材 | ゲーム内の保存先 | 構図・特徴 |
| --- | --- | --- |
| タイトル背景 | [duo.webp](../assets/duo.webp) | 紅月の夜に並び立つリゼとアリシア（左側余白あり） |
| 透過ロゴ | [logo.webp](../assets/logo.webp) | 紅薔薇と三日月をあしらったゴシック体ロゴ |
| リゼ | [立ち絵](../assets/hero-0.webp)・[顔](../assets/avatar-0.webp)・[回想](../assets/memory-0.webp) | 見返り大剣立ち絵／回想「宛名のないお茶会」（未開封の招待状と二人分の苺ケーキ） |
| ロゼ | [立ち絵](../assets/hero-1.webp)・[顔](../assets/avatar-1.webp)・[回想](../assets/memory-1.webp) | 俯瞰・杖乗り星雲立ち絵／回想「晴れの星図」（雨に濡れた星図の裏に描かれた雨傘） |
| セレナ | [立ち絵](../assets/hero-2.webp)・[顔](../assets/avatar-2.webp)・[回想](../assets/memory-2.webp) | 正面シンメトリー聖堂立ち絵／回想「凍った蜂蜜」（錫のカップに張った氷と初めて見せる怒り） |
| アリシア | [立ち絵](../assets/hero-3.webp)・[顔](../assets/avatar-3.webp)・[回想](../assets/memory-3.webp) | 煽り雷剣突進立ち絵／回想「副官殿の負傷」（雷鳴の夜、縫い直した兎のぬいぐるみを抱きしめる） |
| ミミ | [立ち絵](../assets/hero-4.webp)・[顔](../assets/avatar-4.webp)・[回想](../assets/memory-4.webp) | 正面猫耳メイド立ち絵／回想「空の給仕帳」（休日の誰もいない廊下で仕事を探してしまう） |
| 椿 | [立ち絵](../assets/hero-5.webp)・[顔](../assets/avatar-5.webp)・[回想](../assets/memory-5.webp) | 神楽舞・夕暮れ神社立ち絵／回想「外れたおみくじ」（占いに頼らず自分の手で選ぶ場面） |
| フィオナ | [立ち絵](../assets/hero-6.webp)・[顔](../assets/avatar-6.webp)・[回想](../assets/memory-6.webp) | 横顔弓引き・翠の森立ち絵／回想「近すぎる手紙」（遠くは射抜けても手元の妹の手紙がぼやける） |
| ルル | [立ち絵](../assets/hero-7.webp)・[顔](../assets/avatar-7.webp)・[回想](../assets/memory-7.webp) | 宙浮き大鎌・紫魔法陣立ち絵／回想「星の継ぎ当て」（傷めた翼の先を自分で縫った星模様） |
| コハク | [立ち絵](../assets/hero-8.webp)・[顔](../assets/avatar-8.webp)・[回想](../assets/memory-8.webp) | 背中振り返り提灯通り立ち絵／回想「最後の一灯」（客の帰った通りでひとり提灯の火と拍手を演じる） |
| 夜王ノクティス | [対面絵](../assets/noctis.webp)・[戦闘絵](../assets/actors/noctis.webp) | 鐘楼と紅月の前で機械仕掛けの青い片翼小鳥を掌に乗せる夜王の対面CG＆高解像度戦闘用全身絵 |
| リタ（回想） | [rita.webp](../assets/rita.webp) | 鐘楼の作業場で油に汚れた手を広げ、作りかけの機械小鳥を見せる時計職人の娘リタ |
| 会話用の立ち絵 | [ノクティス](../assets/portrait-noctis.webp)・[リタ](../assets/portrait-rita.webp) | 上の対面絵と回想絵から切り出した、会話画面の左右に立つ姿 |
| 夜明けの終章 | [dawn.webp](../assets/dawn.webp) | ひび割れた大鐘と朝焼けの街へ向かって、夜王の掌から飛び立つ青い片翼の機械小鳥 |
| 文字 | [見出し](../assets/fonts/shippori.woff2)・[物語の本文](../assets/fonts/shippori-text.woff2) | しっぽり明朝の太さ800と600。使う文字だけを `npm.cmd run font` で抜き出す |
| 石畳 | [court.webp](../assets/court.webp) | 俯瞰シームレス石畳テクスチャ |
| 背景の小物 | [石柱](../assets/prop-0.webp)・[墓石](../assets/prop-1.webp)・[灯火](../assets/prop-2.webp)・[薔薇](../assets/prop-3.webp) | 古城領地内のゴシック装飾4種 |
| 戦闘キャラクター13体＋夜王 | [actors](../assets/actors/) | ヒロイン9人＋通常敵4種（PNG）＋夜王ノクティス高解像度全身絵（WebP） |

## 立ち絵・回想CG・夜王ビジュアルの整備履歴

- **Ver. 2.0.0（立ち絵の構図刷新）**: リゼ（[hero-0.webp](../assets/hero-0.webp)）を画風基準とし、ロゼ〜コハクの8人を1人ずつ個別の 9:16 縦イラストとして再生成。カメラアングル・向き・ポーズ・背景ライティングを全員で差別化し、`576×1024` 立ち絵と `176×176` 顔中心アバターを作成。
- **Ver. 5.0.0（ノクティス＆物語CG12枚追加）**: 会話でも戦闘でもドット絵拡大だった夜王ノクティスを新規の高解像度イラスト（[noctis.webp](../assets/noctis.webp)・[actors/noctis.webp](../assets/actors/noctis.webp)）へ差し替え。さらにリタ回想（[rita.webp](../assets/rita.webp)）、夜明け終章（[dawn.webp](../assets/dawn.webp)）、および9人分の弱み・ギャップ回想CG（`memory-0.webp`〜`memory-8.webp`）を追加し、旧ドット絵 `actors/boss.png` は単体HTMLバンドル対象から除外した。
- **Ver. 6.0.0（物語の作り替え）**: 新しい絵は描かず、ノクティスとリタの会話用立ち絵を既存の絵から切り出した。回想の絵は、主人公本人の第一幕と、リゼ・フィオナ・ルル・コハクの絆物語で使う。表の「回想」の題は、絵を作ったときの仮の題。
