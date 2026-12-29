// Quanto è fluido il sito: tempo tra un fotogramma e l'altro mentre lo si usa, in un Chrome vero.
// npm run fluidita            a piena velocità
// npm run fluidita -- 4       con il processore rallentato di 4 volte
import { openChrome, pause } from './chrome.mjs';
import { serve } from '../tools/serve.mjs';

const slowdown = Number(process.argv[2]) || 1;
const server = await serve(0), chrome = await openChrome();
const GO = {
  'storia dal 2016': 'document.getElementById("rivedi").click()',
  'volo sul mondo': 'document.querySelectorAll("#zone button")[0].click()',
  'dal mondo alle Dolomiti': 'document.querySelectorAll("#zone button")[3].click()',
  'spostarsi sulle Alpi': '(() => { let n = 0; const id = setInterval(() => { prova.camera.go({ x: prova.camera.goal.x - 3000 }); if (++n > 90) clearInterval(id); }, 30); })()',
  // Il momento con più nomi da disporre: l'Appennino, avvicinandosi un po' alla volta.
  'avvicinarsi al Cimone': 'document.querySelectorAll("#zone button")[2].click(); (() => { let n = 0; const id = setInterval(() => { prova.camera.go({ x: -20000, y: -4000, scale: .0085 * 1.035 ** n }); if (++n > 80) clearInterval(id); }, 30); })()',
  'cambio di stagione': 'document.querySelectorAll("#stagioni button")[4].click()',
};
console.log(`${slowdown > 1 ? `Processore ${slowdown} volte più lento` : 'Piena velocità'}, 1440×900`);
const tab = await chrome.tab(`http://localhost:${server.address().port}/`, { slowdown });
await tab.until('window.prova', 30000);
await pause(5000);
console.log(' ', await tab.run('(() => { const gl = document.createElement("canvas").getContext("webgl2"), e = gl.getExtension("WEBGL_debug_renderer_info"); return gl.getParameter(e.UNMASKED_RENDERER_WEBGL); })()'));
for (const [what, act] of Object.entries(GO)) {
  await tab.run(`(() => { const f = window.passi = []; let last = performance.now(); const id = window.giro = Math.random(); requestAnimationFrame(function go(t) { if (window.giro !== id) return; f.push(t - last); last = t; requestAnimationFrame(go); }); ${act}; })()`);
  await pause(3000);
  const steps = (await tab.run('passi')).slice(2).sort((a, b) => a - b), at = (q) => steps[Math.floor((steps.length - 1) * q)].toFixed(0);
  console.log(`  ${what}: ${(steps.length / 3).toFixed(0)} fotogrammi al secondo, 95% entro ${at(0.95)} ms, il peggiore ${at(1)} ms`);
}
await chrome.close();
server.close();
