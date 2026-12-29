// Apre il sito su questo computer: npm start
// Lo apre anche ai telefoni e ai computer della rete di casa: npm run telefono
import { createSocket } from 'node:dgram';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('../site', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const TEXT = new Set(['.html', '.js', '.css', '.json', '.svg']), small = new Map(); // i testi viaggiano compressi: qui i già fatti

/** Serve la cartella `site`, solo a questo computer se non si chiede altro. Porta 0: una qualsiasi libera. */
export function serve(port, host = 'localhost') {
  const server = createServer((request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
      const found = file.startsWith(root + sep) && statSync(file);
      if (!found || !found.isFile()) throw 0;
      // Chi ha già il file e non è cambiato non lo riscarica: sul telefono la seconda apertura è molto più rapida.
      const headers = { 'cache-control': 'no-cache', etag: `"${found.size}-${Math.round(found.mtimeMs)}"` };
      if (request.headers['if-none-match'] === headers.etag) { response.writeHead(304, headers).end(); return; }
      if (TEXT.has(extname(file)) && /\bgzip\b/.test(request.headers['accept-encoding'])) {
        const key = file + headers.etag, body = small.get(key) ?? gzipSync(readFileSync(file));
        small.set(key, body);
        response.writeHead(200, { ...headers, 'content-type': TYPES[extname(file)], 'content-encoding': 'gzip', 'content-length': body.length, vary: 'accept-encoding' }).end(body);
        return;
      }
      response.writeHead(200, { ...headers, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': found.size });
      createReadStream(file).pipe(response);
    } catch {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Non trovato');
    }
  });
  return new Promise((resolve, reject) => server.once('error', reject).listen(port, host, () => resolve(server)));
}

/** L'indirizzo di questo computer nella rete di casa: quello da cui uscirebbe verso l'esterno. Non parte nessun pacchetto. */
const address = () => new Promise((resolve) => {
  const socket = createSocket('udp4');
  socket.once('error', () => resolve(null)).connect(9, '192.0.2.1', () => { const { address: ip } = socket.address(); socket.close(); resolve(ip); });
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 4300, network = process.argv.includes('--rete');
  await serve(port, network ? '::' : undefined).then(
    async () => {
      console.log(`Escursioni: http://localhost:${port}`);
      if (network) console.log(`Dal telefono, sullo stesso Wi-Fi: http://${await address()}:${port}\nChiunque sia su questa rete può aprirlo. Per chiuderlo: Ctrl+C, poi npm start.`);
    },
    (error) => {
      console.error(error.code === 'EADDRINUSE' ? `La porta ${port} è occupata. Prova con un'altra: PORT=4301 npm start` : error.message);
      process.exitCode = 1;
    },
  );
}
