// 画面に出る文字だけを抜きだした、見出し用の明朝体を作る。
const fs = require('node:fs');
const subset = require('subset-font');
const files = ['index.html', ...fs.readdirSync('src').filter(f => f.endsWith('.js')).map(f => 'src/'+f)];
const chars = [...new Set(files.map(f => fs.readFileSync(f,'utf8')).join(''))];
const text = chars.filter(c => c.charCodeAt(0)>127).join('');
const source = fs.readFileSync('node_modules/@fontsource/shippori-mincho/files/shippori-mincho-japanese-800-normal.woff2');
subset(source, text, {targetFormat:'woff2'}).then(data => {
  fs.writeFileSync('assets/fonts/shippori.woff2', data);
  console.log(chars.length, 'chars', Math.round(data.length/1024), 'KiB');
});
