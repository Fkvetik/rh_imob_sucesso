// Prévia local do site rhimob.com.br: serve os arquivos do repositório com
// "cleanUrls" (igual ao Vercel) e repassa /api/* para o site em produção,
// pra os preços dinâmicos (Novos Talentos) aparecerem de verdade.
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path');
const ROOT = path.join(process.env.USERPROFILE, 'OneDrive', 'Documentos', 'Projetos', 'rh_imob_sucesso');
const TIPOS = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'application/javascript', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.ico':'image/x-icon', '.xml':'application/xml', '.woff2':'font/woff2' };
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) {
    https.get('https://www.rhimob.com.br' + url.pathname + url.search, r => { res.writeHead(r.statusCode, { 'content-type': r.headers['content-type'] || 'application/json' }); r.pipe(res); })
      .on('error', e => { res.writeHead(502); res.end(String(e)); });
    return;
  }
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  let f = path.join(ROOT, p);
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  fs.readFile(f, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'content-type': TIPOS[path.extname(f).toLowerCase()] || 'application/octet-stream' });
    res.end(buf);
  });
}).listen(8766, () => console.log('site em http://localhost:8766'));
