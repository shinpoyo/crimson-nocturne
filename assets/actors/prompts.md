# 戦闘用スプライト

組み込みの imagegen を使い、透過背景で8体を一枚に生成。アルファ値24以上の連結領域から各キャラクターを切り出し、縦横比を維持して縮小した。上段左から `0.png`、`1.png`、`2.png`、`bat.png`、下段左から `ghost.png`、`wolf.png`、`knight.png`、`boss.png`。

## 生成プロンプト

```text
Use case: stylized-concept
Asset type: one transparent PNG JRPG combat sprite atlas, 2048 x 1024 landscape, exactly EIGHT distinct original full-body sprites in an invisible grid, FOUR columns and TWO rows. Each sprite alone centered within its own square cell. All facing slightly toward screen RIGHT with faces clearly visible, expressive, dynamic mid-step battle poses. TRUE transparent background.
Art direction: polished hand-pixeled Japanese gothic fantasy RPG. Charming chibi super-deformed game proportions 2.5 heads tall. True 16-bit style, strong pixel clusters, jewel colors with rich saturated shadows, bright rim highlights for dark backgrounds, bold dark ink pixel silhouette, intense glints in big luminous eyes, chunky locks of hair, lavish but readable at 64 pixels. Same art direction and rendering throughout.
TOP row left to right:
1) Adult vampire lady, long silver-white hair trailing left, dark rose headband with vivid red rose, crimson eyes, cute confident smirk, fully dressed in black-and-red Victorian dress with petticoat and crimson-lined cape, black boots. Holds a bright ruby red sword slanting up to the right.
2) Adult witch lady, long flowing bubblegum pink hair and violet eyes, broad dark violet pointed witch hat with a big gold star and lavender bow, fully dressed in purple ruffled mage gown and boots, holding golden star wand. Playful smile.
3) Adult ice nun lady, calm blue eyes, long flowing midnight blue hair, navy nun veil with white band and gold cross, fully dressed in white and royal blue nun robes with gold trim and boots. Holds a pair of luminous icy turquoise crystal daggers.
4) Cute menacing bat monster, round deep violet body, two huge pointed bat ears, angry scarlet eyes, tiny white fangs, fully spread purple wings with lilac membranes.
BOTTOM row left to right:
1) Mint-green little ghost monster, bright pale cyan sheet-shaped spirit with curling wisp tail, two stubby arms, large dark eyes and tiny o-shaped mouth.
2) Fierce charging dark slate gray wolf with fiery red mane, crimson eyes and bared white fangs, all four legs, snarling and bounding to the right.
3) Possessed haunted knight in chunky dark plum armor, bright purple glowing eye slit in closed helm, violet plume, tattered purple cape, holding chunky steel sword.
4) Majestic imposing final boss, a massive scarlet demon king, gold crown between two dark curved horns, burning orange eyes, crimson armored body, two spread red bat wings and huge clawed hands.
Composition: exactly FOUR separate sprites per row, aligned by the centers of their square cells. Keep each sprite entirely within the inner 80% of its cell including weapons and wing tips, clearly separated with generous empty transparent gutters on all sides. No touching, no cropping, no lettering, labels, panels or frames, no grid lines, no scenery, no floor or platforms, no cast shadows, no floating particles, no outer glow, no white sticker borders.
```
