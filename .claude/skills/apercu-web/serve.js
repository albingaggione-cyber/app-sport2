// Sert l'export web d'AT coach (dist/) en local, avec repli sur index.html pour les routes Expo Router.
// Usage : node .claude/skills/apercu-web/serve.js [dossier=dist] [port=8765]
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.resolve(process.argv[2] || 'dist');
const port = Number(process.argv[3] || 8765);
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };

http
  .createServer((req, res) => {
    let p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
    if (!p.startsWith(root)) p = path.join(root, 'index.html');
    if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) {
      p = fs.existsSync(p + '.html') ? p + '.html' : path.join(root, 'index.html');
    }
    res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(res);
  })
  .listen(port, () => console.log(`AT coach web : http://localhost:${port}`));
