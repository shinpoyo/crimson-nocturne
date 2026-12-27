'use strict';
// Produce one offline HTML containing both the game code and its binary assets.
const fs = require('node:fs');
const path = require('node:path');
process.chdir(path.resolve(__dirname, '..'));

const types = { '.webp':'image/webp', '.png':'image/png', '.mp3':'audio/mpeg', '.woff2':'font/woff2' };
const read = file => fs.readFileSync(file.split('?')[0], 'utf8');
const data = file => 'data:' + types[path.extname(file)] + ';base64,' + fs.readFileSync(file).toString('base64');
const sheets = [], scripts = [];
let html = read('index.html')
  .replace(/<link rel="preload"[^>]*>/g, '')
  .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_,file) => { sheets.push(read(file)); return ''; })
  .replace(/<script defer src="([^"]+)"><\/script>/g, (_,file) => { scripts.push(read(file)); return ''; })
  .replace(/<script>const assetPath = path => path;<\/script>/, '')
  .replace(/(src|href)="(assets\/[^"]+)"/g, (_,attr,file) => `${attr}="${data(file)}"`);

const css = sheets.join('\n').replace(/url\(\.\.\/(assets\/[^)]+)\)/g, (_,file) => `url(${data(file)})`);
const assets = {};
for (const filename of fs.readdirSync('assets',{recursive:true})) {
  const file = 'assets/' + filename.replaceAll('\\','/');
  if (['.png','.mp3','.webp'].includes(path.extname(file)) && !['assets/actors/boss.png','assets/duo.webp','assets/moon.webp','assets/logo.webp'].includes(file)) {
    assets[file] = data(file);
  }
}
const licenses = ['Cinzel','Shippori-Mincho'].map(name => read('assets/fonts/'+name+'-LICENSE.txt')).join('\n');
const js = `const assets = ${JSON.stringify(assets)};\nconst assetPath = path => assets[path];\n` + scripts.join('\n');
html = html.replace('</head>', () => `<!--\n${licenses}\n-->\n<style>${css}</style></head>`)
  .replace('</body>', () => `<script>${js}</script></body>`);
fs.mkdirSync('dist', {recursive:true});
const dest = 'dist/Crimson-Nocturne.html';
fs.writeFileSync(dest, html);
console.log(dest, (Buffer.byteLength(html)/1024/1024).toFixed(2), 'MiB');
