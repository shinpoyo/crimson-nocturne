// 画面に出る文字だけを抜きだした明朝体を作る。見出し用の太い字と、物語の本文用の字。
const fs = require('node:fs');
const subset = require('subset-font');
const files = ['index.html', ...fs.readdirSync('src').filter(f => f.endsWith('.js')).map(f => 'src/'+f)];
const chars = [...new Set(files.map(f => fs.readFileSync(f,'utf8')).join(''))];
const text = chars.filter(c => c.charCodeAt(0)>127).join('');
for (const [weight, name] of [[800,'shippori'], [600,'shippori-text']]) {
  const source = fs.readFileSync(`node_modules/@fontsource/shippori-mincho/files/shippori-mincho-japanese-${weight}-normal.woff2`);
  subset(source, text, {targetFormat:'woff2'}).then(data => {
    fs.writeFileSync(`assets/fonts/${name}.woff2`, data);
    console.log(name, chars.length, 'chars', Math.round(data.length/1024), 'KiB');
  });
}
