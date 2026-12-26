# 追加ヒロインの戦闘用スプライト

組み込みの imagegen で透過スプライトシートを生成。アルファ値64以上でつながる6領域を個別に切り出し、背景に残った薄い色を除いて高さ240pxの透過PNGに縮小した。暗い背景と明るい背景で既存の3人と並べ、表示高75pxで確認した。

| 画像 | キャラクター | 目印 |
| --- | --- | --- |
| [3.png](3.png) | アリシア | 金髪のツインテールと雷の細剣 |
| [4.png](4.png) | ミミ | 栗色の猫耳と銀のナイフ |
| [5.png](5.png) | 椿 | 黒髪に赤い花と紅白のお札 |
| [6.png](6.png) | フィオナ | ミント色の髪と金の弓 |
| [7.png](7.png) | ルル | 薄紫の髪と三日月の大鎌 |
| [8.png](8.png) | コハク | 狐の尾と青い狐火 |

## 生成プロンプト

```text
Use case: stylized-concept
Asset type: one transparent PNG JRPG combat sprite atlas, landscape 3:2 aspect ratio, exactly SIX distinct original adult fantasy heroines, full body. Perfectly aligned in an invisible grid of exactly THREE COLUMNS by TWO ROWS. Each sprite alone centered within its own square cell. All looking toward screen RIGHT, faces clearly visible in three-quarter view, expressive, dynamic mid-step battle poses. TRUE transparent background.
Art direction: polished hand-pixeled Japanese gothic fantasy RPG. Charming chibi super-deformed adult avatars, 2.5 heads tall, fully dressed, nonsexual. True 16-bit style, strong pixel clusters, jewel colors with rich saturated shadows, bright rim highlights for dark backgrounds, bold dark ink pixel silhouette, intense glints in big luminous eyes, chunky locks of hair trailing left, lavish but readable at 64 pixels. Same art direction and rendering throughout.
TOP ROW left to right:
1) Proud adult lady knight, long golden blonde curled twin ponytails tied with blue bows, determined bright blue eyes, tiny pout, fully dressed in a royal blue and white knight princess dress with ornate gold trim, boots, holds a bright golden lightning rapier slanting up to the right.
2) Adult cat maid lady, short chestnut brown bob cut, big brown cat ears, one curling chestnut cat tail, frilly white maid headband. Mischievous smile, pink neck bow with golden bell, detailed black and white frilly maid dress, black tights, boots, holding silver throwing knives.
3) Serene adult Japanese shrine maiden, long straight jet-black princess-cut hair with blunt fringe and red flowers in hair, classic white kimono top with wide flowing sleeves and bright scarlet pleated hakama skirt. Holding two white and red paper talismans rising from her right hand.
BOTTOM ROW left to right:
1) Gentle adult elf archer lady, long flowing light mint green hair with gold circlet, long pointed ears, emerald green and white dress with gold trim, brown boots, holding an ornate gold bow and arrow pointed to the right.
2) Playful adult demon lady with wavy long lavender hair, small curved black horns, tiny bat wings, mischievous wink, frilly purple and black gothic dress with plum ribbon, tights, boots, holding an upright violet crescent scythe.
3) Cheerful adult fox spirit woman with bright orange hair, fox ears and one big fluffy white-tipped orange tail. Red-orange and gold Japanese festival kimono with red obi, ankle boots, holding a vivid blue fox fire flame just above her right hand.
Composition: exactly THREE separate sprites per row, aligned by the centers of their square cells. Keep each sprite entirely within the inner 80% of its cell including weapons, hair, ears and effects. Clearly separated with generous transparent empty gutters on all sides. No touching, no cropping, no lettering, labels, panels or frames, no grid lines, no scenery, no floor or platforms, no cast shadows, no floating particles, no outer glow, no white sticker borders.
```
