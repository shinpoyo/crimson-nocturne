(() => {
  'use strict';

  const WORLD = { x: 1800, y: 1300 };

  const ZONES = [
    { id: 'cathedral', name: '紅月の大聖堂広場', x: 0, y: 0, r: 540, tint: '#6f42c11f', accent: '#f0b67f' },
    { id: 'observatory', name: '星詠みの庭園', x: -1020, y: -680, r: 640, tint: '#3b66f51d', accent: '#7fd0ff' },
    { id: 'labyrinth', name: '深紅の薔薇迷宮', x: 1040, y: -650, r: 640, tint: '#e0245420', accent: '#ff6987' },
    { id: 'graveyard', name: '古城の墓所', x: -1040, y: 690, r: 640, tint: '#19947b1d', accent: '#6effd3' },
    { id: 'shrine', name: '桜舞う宵宮の回廊', x: 1020, y: 680, r: 640, tint: '#ff70961e', accent: '#ffb2c4' }
  ];

  const FORMATIONS = {
    trail: {
      id: 'trail', name: '並走', key: 'Q', icon: 'trail',
      short: '左右に並んで前線を張る・被ダメージ −10%',
      speedMul: 1.0, hasteMul: 1.0, threadMul: 1.45, rangeMul: 1.0
    },
    spread: {
      id: 'spread', name: '包囲展開', key: 'E', icon: 'spread',
      short: '広く展開し祭壇・結界を囲む',
      speedMul: 0.94, hasteMul: 1, threadMul: 1.15, rangeMul: 1.12
    },
    vanguard: {
      id: 'vanguard', name: '突撃陣', key: 'R', icon: 'vanguard',
      short: '前方にV字展開し高速移動＆連射力アップ',
      speedMul: 1.13, hasteMul: 1.12, threadMul: 0.65, rangeMul: 0.88
    }
  };

  const HEROES = [
    {
      id: 0, name: 'リゼ', title: '紅月の吸血姫', color: '#ff4667', weapon: 'sword',
      hp: 130, speed: 245, skill: '紅蓮の剣',
      attackTag: '斬撃', description: '近くの敵へ向き直り、赤い半月でまとめて斬る',
      leaderName: '紅蓮の威圧', leaderDesc: '剣・鎌・氷刃と光の糸の威力 +20%',
      evolvedName: '紅月・真紅波',
      tiers: [
        '大剣で前方の敵を広く薙ぎ払う',
        '斬撃範囲が拡大し、威力が大きく上昇',
        '前後二連撃になり、敵を強く押し戻す',
        '【覚醒】斬撃と同時に貫通する巨大な真紅の衝撃波を放つ！'
      ],
      joinLine: 'もう、無茶するんだから！ ほら、背中は私に任せなさい！'
    },
    {
      id: 1, name: 'ロゼ', title: '星屑の魔女', color: '#eb7eff', weapon: 'bolt',
      hp: 95, speed: 255, skill: '魔弾の薔薇',
      attackTag: '追尾', description: '紫の星弾が弧を描き、離れた敵を追いかける',
      leaderName: '星詠みの加速', leaderDesc: '全員の攻撃速度 +12%、ダッシュ回復短縮',
      evolvedName: '星屑メテオ',
      tiers: [
        '敵を自動追尾する星の魔弾を二発放つ',
        '魔弾が四発に増え、弾速が上昇',
        '魔弾が着弾時に爆発し周囲を巻き込む',
        '【覚醒】六連星弾に加え、着弾点へ流星雨を降り注ぐ！'
      ],
      joinLine: 'まかせてー！ 外れちゃっても星弾が追いかけるからねっ！'
    },
    {
      id: 2, name: 'セレナ', title: '氷雪の修道女', color: '#64d9ff', weapon: 'ice',
      hp: 115, speed: 238, skill: '氷輪の刃',
      attackTag: '氷環', description: '水色の氷刃が輪を描く。刃の通り道で敵を減速',
      leaderName: '聖女の加護', leaderDesc: '被ダメージ −15%、10秒ごとにHPを2回復',
      evolvedName: '絶対零度・聖氷環',
      tiers: [
        '周囲を高速回転する四枚の氷刃を展開',
        '氷刃が六枚に増え、強い減速を与える',
        '回転速度と半径が拡大し接触敵を凍らせる',
        '【覚醒】内外二重の八枚氷輪で敵の足を止める！'
      ],
      joinLine: '危ないので私の氷の輪の内側へどうぞ。すぐお守りしますね。'
    },
    {
      id: 3, name: 'アリシア', title: '王家の雷騎士', color: '#ffdd65', weapon: 'lightning',
      hp: 125, speed: 240, skill: '王家の雷剣',
      attackTag: '連雷', description: '金色の稲妻が近くの敵から次の敵へ飛び移る',
      leaderName: '騎士団の号令', leaderDesc: '全員のクリティカル率 +14%、奥義ゲージ上昇 +20%',
      evolvedName: '天罰サンダーストーム',
      tiers: [
        '最大四体へ連鎖する黄金の雷撃を放つ',
        '連鎖数が六体に増え、連射速度が向上',
        '最大八体連鎖に加え、感電爆発を誘発する',
        '【覚醒】十体まで連鎖。三体ごとに上空から雷を落とす！'
      ],
      joinLine: '助かったわ！ よし、雷剣でばっちり援護してあげるからね！'
    },
    {
      id: 4, name: 'ミミ', title: '夜館の猫耳メイド', color: '#ffa6be', weapon: 'knife',
      hp: 100, speed: 278, skill: '猫爪ナイフ',
      attackTag: '投刃', description: '銀の短剣を扇状に投げる。近づけば全弾命中',
      leaderName: '黒猫の俊足', leaderDesc: 'パーティ移動速度 +16%、結晶回収範囲 +55%',
      evolvedName: '千本猫爪乱舞',
      tiers: [
        '三本の銀ナイフを扇状に素早く投げる',
        '五本に増加し、投擲間隔がさらに短縮',
        '命中したナイフが別の敵へ跳弾するようになる',
        '【覚醒】七本の貫通＋跳弾ナイフを怒涛の速度で乱れ打つ！'
      ],
      joinLine: 'ミミもお手伝いしますにゃ！ ナイフの早業、見ててくださいね！'
    },
    {
      id: 5, name: '椿', title: '桜花の退魔巫女', color: '#ff8c84', weapon: 'charm',
      hp: 110, speed: 245, skill: '桜花結界',
      attackTag: '結界', description: '敵の足元に桜の印を置き、円の内側を繰り返し祓う',
      leaderName: '神楽の霊域', leaderDesc: '全武器の範囲 +15%、祭壇と救出の解放速度 +10%',
      evolvedName: '満開・神楽大結界',
      tiers: [
        '敵の足元に桜の霊符結界を張り三度祓う',
        '結界が大型化し、範囲内の敵を減速させる',
        '二か所同時展開になり浄化回数が増加',
        '【覚醒】満開の桜吹雪大結界が連続浄化しパーティHPも癒やす！'
      ],
      joinLine: 'お待たせしましたわ。桜の結界でみなさんをお守りしますね。'
    },
    {
      id: 6, name: 'フィオナ', title: '翠風のエルフ弓手', color: '#6bffb0', weapon: 'arrow',
      hp: 100, speed: 262, skill: '翠風の弓',
      attackTag: '貫通', description: '緑の矢で一直線に貫く。敵を一列に誘い込もう',
      leaderName: '森風の炯眼', leaderDesc: '全員の攻撃威力 +15%、クリティカル倍率上昇',
      evolvedName: '星貫く翡翠の嵐',
      tiers: [
        '敵を貫通する超高速の翠光の矢を射る',
        '二本の同時射撃になり射程と威力が上昇',
        '貫通した敵の足元に翠風の衝撃を起こす',
        '【覚醒】三連の極太翠風レーザー矢が画面端まで貫き薙ぎ払う！'
      ],
      joinLine: 'ありがとう！ 足元はお願いね、遠くの敵は全部わたしが射抜くから！'
    },
    {
      id: 7, name: 'ルル', title: '宵闇の小悪魔', color: '#ba8bff', weapon: 'scythe',
      hp: 115, speed: 250, skill: '夢喰いの鎌',
      attackTag: '吸収', description: '紫の大鎌で全周を斬る。命中時に時々HPを吸収',
      leaderName: '小悪魔の契約', leaderDesc: '鎌の吸収量が倍増、HP半分以下で全員の威力 +18%',
      evolvedName: 'ナイトメア・リーパー',
      tiers: [
        '大鎌で周囲を広く薙ぎ払いHPを少し吸収',
        '鎌の射程が広がり、吸収回復量がアップ',
        '大鎌の周囲に飛び出す紫の残影鎌を追加',
        '【覚醒】巨大双鎌が全方位を連撃し、敵から魂を吸い取る！'
      ],
      joinLine: 'べ、別に嬉しくないし！ ほら、大鎌振るうから場所空けてよね！'
    },
    {
      id: 8, name: 'コハク', title: '蒼炎の妖狐', color: '#ffab45', weapon: 'fire',
      hp: 110, speed: 255, skill: '狐火あそび',
      attackTag: '狐火', description: '青い狐火が着弾点で弾け、巻き込んだ敵を燃やす',
      leaderName: '妖狐の祭囃子', leaderDesc: '狐火と結界の威力 +20%、コンボ維持時間延長',
      evolvedName: '九尾の蒼炎大爆発',
      tiers: [
        '着弾すると大きく弾ける蒼い狐火を灯す',
        '狐火が二発になり、爆発範囲が拡大',
        '爆発跡に燃え盛る蒼炎ゾーンが残留する',
        '【覚醒】大爆発のたびに四方へ子狐火が飛び散り連鎖爆発する！'
      ],
      joinLine: 'わーい、一緒に行こっ！ あたしの狐火、あったかくて頼もしいよ！'
    }
  ];

  const WEAPONS = {
    sword:     { range: 175, delay: 0.72, damage: 42 },
    bolt:      { range: 520, delay: 0.85, damage: 19, speed: 520, r: 9 },
    ice:       { damage: 30 },
    lightning: { range: 420, delay: 0.82, damage: 38 },
    knife:     { range: 380, delay: 0.62, damage: 22, speed: 650, r: 8 },
    charm:     { range: 420, delay: 1.12, damage: 21 },
    arrow:     { range: 630, delay: 0.74, damage: 45, speed: 850, r: 11 },
    scythe:    { range: 176, delay: 0.84, damage: 42 },
    fire:      { range: 460, delay: 1.10, damage: 39, speed: 380, r: 13 }
  };

  const RELICS = [
    {
      id: 'spindle', name: '真紅の紡錘', icon: 'thread', rarity: 'rare', color: '#ff4f7b', max: 3,
      desc: '光の糸の威力 +30%・幅拡大。糸で斬った敵を炎上させる'
    },
    {
      id: 'boots', name: '月影のブーツ', icon: 'dash', rarity: 'rare', color: '#6be4ff', max: 3,
      desc: 'ダッシュのクール短縮＆通過跡に爆発する雷の残像を残す'
    },
    {
      id: 'watch', name: '双星の懐中時計', icon: 'haste', rarity: 'legend', color: '#ffdc75', max: 2,
      desc: '陣形変更で4秒間、全員の攻撃速度 +30%（再使用12秒）'
    },
    {
      id: 'chalice', name: '吸血鬼の聖杯', icon: 'heart', rarity: 'common', color: '#ff5d87', max: 3,
      desc: '最大HP +18と即時回復。50体撃破ごとにHPを少し回復'
    },
    {
      id: 'compass', name: '星詠みの羅針盤', icon: 'speed', rarity: 'common', color: '#78f5c1', max: 3,
      desc: '移動速度 +7%、回収範囲 +25%、経験値 +8%'
    },
    {
      id: 'rose', name: '狂戦士の薔薇', icon: 'power', rarity: 'rare', color: '#ff385c', max: 3,
      desc: '全攻撃力 +9%。さらにHPが減ると威力が最大 +30%'
    },
    {
      id: 'frostcrown', name: '氷結の聖冠', icon: 'ice', rarity: 'rare', color: '#7ce8ff', max: 2,
      desc: '減速・炎上中の敵を倒すと周囲へ氷片が炸裂し連鎖ダメージ'
    },
    {
      id: 'baton', name: '雷鳴の指揮棒', icon: 'lightning', rarity: 'legend', color: '#ffe46b', max: 2,
      desc: 'クリティカル率 +8%。クリティカル時に周囲の敵へ紫電が連鎖'
    },
    {
      id: 'rosary', name: '絆のロザリオ', icon: 'burst', rarity: 'rare', color: '#f39cff', max: 3,
      desc: '奥義ゲージ上昇 +25%、発動時のオーバードライブ時間延長'
    },
    {
      id: 'foxbell', name: '妖狐の鈴', icon: 'fire', rarity: 'common', color: '#ffad4d', max: 3,
      desc: '一定距離を移動するたびに追尾する青い狐火を自動で放つ'
    },
    {
      id: 'aegis', name: '守護天使の羽', icon: 'shield', rarity: 'legend', color: '#d8f3ff', max: 2,
      desc: '一定間隔でダメージを1回無効化する聖なる光障壁を自動展開'
    },
    {
      id: 'grimoire', name: '紅月の魔導書', icon: 'book', rarity: 'legend', color: '#c48aff', max: 2,
      desc: '仲間1人につき全員の攻撃力 +3%、攻撃範囲 +2%'
    }
  ];

  const SHRINE_PACTS = [
    {
      id: 'blood_power', name: '紅月の血契', icon: 'power', color: '#ff4268',
      up: '全攻撃力 +14% ＆ 誰かの武器を1段階強化',
      down: '代償：現在HPの25%を捧げる（最低1残る）'
    },
    {
      id: 'frenzy_chest', name: '狂乱の呼び声', icon: 'skull', color: '#ffba49',
      up: '即座に伝説級レリック候補を獲得＆奥義ゲージ満タン',
      down: '代償：18秒間、魔物の出現速度と移動速度が上昇'
    },
    {
      id: 'sanctuary', name: '白夜の祝福', icon: 'heart', color: '#64f5a8',
      up: 'HPを40%回復＆最大HP +12＆周囲の敵を浄化',
      down: '代償なし：安全に態勢を立て直す'
    }
  ];

  const FOES = {
    bat:    { r: 15, hp: 18, speed: 102, damage: 7, xp: 2 },
    ghost:  { r: 18, hp: 34, speed: 78, damage: 9, xp: 3 },
    wolf:   { r: 20, hp: 44, speed: 136, damage: 12, xp: 4 },
    knight: { r: 24, hp: 105, speed: 72, damage: 16, xp: 7 },
    miniboss: { r: 36, hp: 7600, speed: 99, damage: 22, xp: 24 },
    boss:   { r: 52, hp: 117000, speed: 104, damage: 28, xp: 0 }
  };

  const MINIBOSS_NAMES = [
    { name: '紅鎧の死騎士', sprite: 'knight', color: '#ff5275' },
    { name: '月影の巨狼フェンリル', sprite: 'wolf', color: '#ff9642' },
    { name: '蒼炎の怨霊王', sprite: 'ghost', color: '#63d8ff' }
  ];

  globalThis.GameData = {
    WORLD, ZONES, FORMATIONS, HEROES, WEAPONS, RELICS, SHRINE_PACTS, FOES, MINIBOSS_NAMES
  };
})();
