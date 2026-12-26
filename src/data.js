(() => {
  'use strict';

  const WORLD = { x: 1800, y: 1300 };

  const ZONES = [
    { id: 'cathedral', name: '大聖堂の広場', x: 0, y: 0, r: 540, tint: '#6f42c11f', accent: '#f0b67f' },
    { id: 'observatory', name: '天文台の庭', x: -1020, y: -680, r: 640, tint: '#3b66f51d', accent: '#7fd0ff' },
    { id: 'labyrinth', name: '薔薇の迷路', x: 1040, y: -650, r: 640, tint: '#e0245420', accent: '#ff6987' },
    { id: 'graveyard', name: 'お城の墓地', x: -1040, y: 690, r: 640, tint: '#19947b1d', accent: '#6effd3' },
    { id: 'shrine', name: '桜のお社', x: 1020, y: 680, r: 640, tint: '#ff70961e', accent: '#ffb2c4' }
  ];

  const FORMATIONS = {
    trail: {
      id: 'trail', name: '並走', key: 'Q', icon: 'trail',
      short: '左右にならんで歩く・受けるダメージ −10%',
      speedMul: 1.0, hasteMul: 1.0, threadMul: 1.45, rangeMul: 1.0
    },
    spread: {
      id: 'spread', name: '展開', key: 'E', icon: 'spread',
      short: '広くひろがって、錠前や結界を囲む',
      speedMul: 0.94, hasteMul: 1, threadMul: 1.15, rangeMul: 1.12
    },
    vanguard: {
      id: 'vanguard', name: '突撃', key: 'R', icon: 'vanguard',
      short: '前にV字でならぶ・足と攻撃が速くなる',
      speedMul: 1.13, hasteMul: 1.12, threadMul: 0.65, rangeMul: 0.88
    }
  };

  const HEROES = [
    {
      id: 0, name: 'リゼ', title: '薔薇館の吸血鬼', color: '#ff4667', weapon: 'sword',
      hp: 130, speed: 245, skill: '薔薇の大剣',
      attackTag: '斬撃', description: '近くの敵へ向き直り、赤い半月でまとめて斬る',
      leaderName: '百年ぶんの本気', leaderDesc: '剣・鎌・氷刃と光の糸の威力 +20%',
      evolvedName: '薔薇の大剣・満開',
      tiers: [
        '大きな剣で、前の敵をまとめて斬る',
        '剣のとどく範囲が広がり、威力も大きく上がる',
        '前とうしろの二連撃になり、敵を強く押しもどす',
        '【覚醒】ひと振りごとに、敵をつらぬく大きな赤い衝撃波が飛ぶ！'
      ],
      joinLine: 'お誘い、ありがとう！ ……ねえ、いまの返事、変じゃなかった？'
    },
    {
      id: 1, name: 'ロゼ', title: '天文台の予報士', color: '#eb7eff', weapon: 'bolt',
      hp: 95, speed: 255, skill: '追いかけ星',
      attackTag: '追尾', description: '紫の星がカーブして、離れた敵を追いかける',
      leaderName: '夜型の元気', leaderDesc: '全員の攻撃速度 +12%、ダッシュ回復短縮',
      evolvedName: '流れ星、ひと月ぶん',
      tiers: [
        '敵を追いかける星を、二発うつ',
        '星が四発にふえて、飛ぶのも速くなる',
        '星が当たると爆発して、まわりもまきこむ',
        '【覚醒】星は六発。当たったところへ、流れ星がどっさり降る！'
      ],
      joinLine: 'まかせて！ 星、ちゃんと当たるよ！ ……たぶん！'
    },
    {
      id: 2, name: 'セレナ', title: '救護所のシスター', color: '#64d9ff', weapon: 'ice',
      hp: 115, speed: 238, skill: '氷の輪',
      attackTag: '氷の輪', description: '水色の氷の刃が、まわりをくるくる回る。ふれた敵は遅くなる',
      leaderName: '応急手当', leaderDesc: '被ダメージ −15%、10秒ごとにHPを2回復',
      evolvedName: '氷の輪・二重まる',
      tiers: [
        '氷の刃が四枚、まわりをくるくる回る',
        '刃が六枚にふえて、敵をもっと遅くする',
        '輪が大きく、速くなり、ふれた敵を凍らせる',
        '【覚醒】内と外、二重の輪で、敵の足を止める！'
      ],
      joinLine: 'けがをしたら、すぐ言ってくださいね。……かくしても、わかりますよ。'
    },
    {
      id: 3, name: 'アリシア', title: 'お城の騎士', color: '#ffdd65', weapon: 'lightning',
      hp: 125, speed: 240, skill: '雷の剣',
      attackTag: '連鎖', description: '金色の稲妻が、近くの敵から次の敵へ飛びうつる',
      leaderName: '全員、整列！', leaderDesc: '全員のクリティカル率 +14%、奥義ゲージ上昇 +20%',
      evolvedName: '雷の剣・最大出力',
      tiers: [
        '四体までつながる、金色の稲妻をはなつ',
        '六体までつながり、うつのも速くなる',
        '八体までつながり、しびれた敵が爆発する',
        '【覚醒】十体までつながる。三体ごとに、空からも雷が落ちる！'
      ],
      joinLine: '騎士アリシア、合流したわ！ ……き、急に大きい音、出さないでよ？'
    },
    {
      id: 4, name: 'ミミ', title: 'お城のメイド', color: '#ffa6be', weapon: 'knife',
      hp: 100, speed: 278, skill: '銀のナイフ',
      attackTag: '投げナイフ', description: '銀のナイフを扇の形に投げる。近づけば、ぜんぶ当たる',
      leaderName: 'メイドのはや歩き', leaderDesc: '全員の移動速度 +16%、結晶を拾える範囲 +55%',
      evolvedName: '銀のナイフ・大そうじ',
      tiers: [
        '銀のナイフを三本、すばやく投げる',
        '五本にふえて、投げるのも速くなる',
        '当たったナイフが、別の敵へはねかえる',
        '【覚醒】七本。つらぬいて、はねかえって、敵をきれいに片づける！'
      ],
      joinLine: 'ミミ、お供いたしますにゃ。……お荷物、お持ちしましょうか。'
    },
    {
      id: 5, name: '椿', title: '桜のお社の巫女', color: '#ff8c84', weapon: 'charm',
      hp: 110, speed: 245, skill: '桜の結界',
      attackTag: '結界', description: '敵の足もとに桜の印を置く。円の中の敵を、何度もはらう',
      leaderName: 'お社のごりやく', leaderDesc: '全員の武器の範囲 +15%、錠前と鎖をはずす速さ +10%',
      evolvedName: '桜の結界・花ふぶき',
      tiers: [
        '敵の足もとに桜の印を置き、三回はらう',
        '印が大きくなり、中の敵を遅くする',
        '印が二か所になり、はらう回数もふえる',
        '【覚醒】大きな花ふぶきが敵をはらい、みんなのHPも回復する！'
      ],
      joinLine: 'はい、よろこんで。……ふふ。これは、ほんとうに、よろこんで。'
    },
    {
      id: 6, name: 'フィオナ', title: '森の射手', color: '#6bffb0', weapon: 'arrow',
      hp: 100, speed: 262, skill: '森の弓',
      attackTag: '貫通', description: '緑の矢がまっすぐつらぬく。敵を一列にさそいこもう',
      leaderName: '二キロ先の目', leaderDesc: '全員の攻撃威力 +15%、クリティカル倍率上昇',
      evolvedName: '森の弓・三本矢',
      tiers: [
        '敵をつらぬく、とても速い緑の矢を射る',
        '矢が二本になり、とどく距離と威力が上がる',
        'つらぬいた敵の足もとに、強い風がおきる',
        '【覚醒】太い矢が三本。画面のはしまで、まっすぐつらぬく！'
      ],
      joinLine: '遠くは、まかせろ。……足もとは、たのむ。'
    },
    {
      id: 7, name: 'ルル', title: '夜市の夢売り', color: '#ba8bff', weapon: 'scythe',
      hp: 115, speed: 250, skill: '夢売りの大鎌',
      attackTag: '吸収', description: '紫の大鎌でぐるっと斬る。当たると、ときどきHPを吸いとる',
      leaderName: 'ツケの倍返し', leaderDesc: '大鎌の吸収量が二倍、HPが半分以下なら全員の威力 +18%',
      evolvedName: '大鎌の二本持ち',
      tiers: [
        '大鎌でまわりを斬って、HPを少し吸いとる',
        '鎌のとどく範囲と、吸いとるHPがふえる',
        '紫のかげの鎌が、外がわへ飛びだす',
        '【覚醒】大きな鎌を二本。ぐるぐる回って、たくさん吸いとる！'
      ],
      joinLine: '助っ人代、ツケにしとくから。……ほら、行くよ。'
    },
    {
      id: 8, name: 'コハク', title: 'お祭りの妖狐', color: '#ffab45', weapon: 'fire',
      hp: 110, speed: 255, skill: '狐火',
      attackTag: '爆発', description: '青い狐火が当たると、ぽんとはじけて、まわりの敵を燃やす',
      leaderName: 'お祭りさわぎ', leaderDesc: '狐火と結界の威力 +20%、コンボが切れにくくなる',
      evolvedName: '狐火・大花火',
      tiers: [
        '当たると大きくはじける、青い狐火を飛ばす',
        '狐火が二発になり、爆発も大きくなる',
        '爆発したあとに、青い炎がしばらく残る',
        '【覚醒】爆発のたびに、小さい狐火が四方へ飛びちって、また爆発する！'
      ],
      joinLine: 'うちも行く！ にぎやかなのは、まかせて！'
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
      id: 'spindle', name: '赤い糸巻き', icon: 'thread', rarity: 'rare', color: '#ff4f7b', max: 3,
      desc: '光の糸の威力 +30%・太くなる。糸にふれた敵が燃える'
    },
    {
      id: 'boots', name: '月夜のブーツ', icon: 'dash', rarity: 'rare', color: '#6be4ff', max: 3,
      desc: 'ダッシュを早くまた使える。通ったあとに、はじける雷が残る'
    },
    {
      id: 'watch', name: 'リタの懐中時計', icon: 'haste', rarity: 'legend', color: '#ffdc75', max: 2,
      desc: '陣形変更で4秒間、全員の攻撃速度 +30%（再使用12秒）'
    },
    {
      id: 'chalice', name: '薔薇館のティーカップ', icon: 'heart', rarity: 'common', color: '#ff5d87', max: 3,
      desc: '最大HP +18、すぐに回復。50体たおすごとに、HPが少しもどる'
    },
    {
      id: 'compass', name: '天文台の羅針盤', icon: 'speed', rarity: 'common', color: '#78f5c1', max: 3,
      desc: '移動速度 +7%、回収範囲 +25%、経験値 +8%'
    },
    {
      id: 'rose', name: '負けん気の薔薇', icon: 'power', rarity: 'rare', color: '#ff385c', max: 3,
      desc: '全員の攻撃力 +9%。HPが減るほど、さらに最大 +30%'
    },
    {
      id: 'frostcrown', name: '氷の髪かざり', icon: 'ice', rarity: 'rare', color: '#7ce8ff', max: 2,
      desc: '遅くなった敵や燃えている敵を倒すと、氷がまわりに飛びちる'
    },
    {
      id: 'baton', name: '雷の指揮棒', icon: 'lightning', rarity: 'legend', color: '#ffe46b', max: 2,
      desc: 'クリティカル率 +8%。クリティカルが出ると、まわりの敵にも雷が飛ぶ'
    },
    {
      id: 'rosary', name: 'おそろいのブレスレット', icon: 'burst', rarity: 'rare', color: '#f39cff', max: 3,
      desc: '奥義ゲージ +25%、奥義のあとのパワーアップが長くつづく'
    },
    {
      id: 'foxbell', name: 'お祭りの鈴', icon: 'fire', rarity: 'common', color: '#ffad4d', max: 3,
      desc: 'しばらく歩くたびに、敵を追いかける狐火が飛ぶ'
    },
    {
      id: 'aegis', name: '天使の羽', icon: 'shield', rarity: 'legend', color: '#d8f3ff', max: 2,
      desc: 'しばらくごとに光の壁が出て、ダメージを1回ふせぐ'
    },
    {
      id: 'grimoire', name: 'みんなの交換日記', icon: 'book', rarity: 'legend', color: '#c48aff', max: 2,
      desc: '仲間1人につき全員の攻撃力 +3%、攻撃範囲 +2%'
    }
  ];

  const SHRINE_PACTS = [
    {
      id: 'blood_power', name: '力を借りる', icon: 'power', color: '#ff4268',
      up: '全員の攻撃力 +14%、だれかの武器が1段階強くなる',
      down: 'かわりに：いまのHPが25%減る（1は残る）'
    },
    {
      id: 'frenzy_chest', name: '大きな音で呼ぶ', icon: 'skull', color: '#ffba49',
      up: 'めずらしい宝物をひとつもらう、奥義ゲージが満タン',
      down: 'かわりに：18秒のあいだ、敵がふえて速くなる'
    },
    {
      id: 'sanctuary', name: 'ひとやすみ', icon: 'heart', color: '#64f5a8',
      up: 'HPが40%回復、最大HP +12、まわりの敵を追いはらう',
      down: 'なにも減らない'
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
    { name: '赤鎧の騎士', sprite: 'knight', color: '#ff5275' },
    { name: '月夜の大狼', sprite: 'wolf', color: '#ff9642' },
    { name: '青火の亡霊', sprite: 'ghost', color: '#63d8ff' }
  ];

  globalThis.GameData = {
    WORLD, ZONES, FORMATIONS, HEROES, WEAPONS, RELICS, SHRINE_PACTS, FOES, MINIBOSS_NAMES
  };
})();
