// Copia a Bancada (index.html da raiz do repositório) para desktop/app
// e troca as bibliotecas da internet por cópias locais, para o programa funcionar sem rede.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const app = path.join(__dirname, 'app');
const lib = path.join(app, 'lib');

fs.rmSync(app, { recursive: true, force: true });
fs.mkdirSync(lib, { recursive: true });

const mod = (...p) => path.join(__dirname, 'node_modules', ...p);
fs.cpSync(mod('katex', 'dist'), path.join(lib, 'katex'), { recursive: true });
fs.copyFileSync(mod('mathjs', 'lib', 'browser', 'math.js'), path.join(lib, 'math.js'));
fs.copyFileSync(mod('html2canvas', 'dist', 'html2canvas.min.js'), path.join(lib, 'html2canvas.min.js'));

let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const swaps = [
  ['https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.css', 'lib/katex/katex.min.css'],
  ['https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.js', 'lib/katex/katex.min.js'],
  ['https://cdnjs.cloudflare.com/ajax/libs/mathjs/12.4.2/math.min.js', 'lib/math.js'],
  ['https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js', 'lib/html2canvas.min.js'],
];
for (const [from, to] of swaps) {
  if (!html.includes(from)) throw new Error('Endereço não encontrado no index.html: ' + from);
  html = html.split(from).join(to);
}
// O programa não usa o manifesto nem o service worker da versão web.
html = html.replace('<link rel="manifest" href="manifest.webmanifest">', '');
fs.writeFileSync(path.join(app, 'index.html'), html);
for (const f of ['icon-192.png', 'icon-512.png']) fs.copyFileSync(path.join(root, f), path.join(app, f));
fs.copyFileSync(path.join(root, 'icon-512.png'), path.join(__dirname, 'icon.png'));
console.log('Bancada preparada em desktop/app');
