// Mette online la cartella site/, sul ramo gh-pages: npm run pubblica
// Prima passano le prove. Il ramo ha sempre un commit solo: quello che si toglie dal sito non resta nelle versioni vecchie.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), site = join(root, 'site');
if (!existsSync(join(site, 'dati', 'uscite.json'))) throw new Error('Mancano i dati del sito: prima npm run aggiorna');
if (spawnSync('npm test', { cwd: root, stdio: 'inherit', shell: true }).status) throw new Error('Le prove non passano: non pubblico niente.');

// Un indice a parte: i file su cui si sta lavorando non si toccano.
const index = join(tmpdir(), `escursioni-${process.pid}.index`);
const git = (...words) => execFileSync('git', words, { cwd: site, env: { ...process.env, GIT_INDEX_FILE: index }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
try {
  const store = git('rev-parse', '--absolute-git-dir');
  git(`--git-dir=${store}`, `--work-tree=${site}`, '-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', 'add', '--all', '--force', '.');
  const tree = git('write-tree'), commit = git('commit-tree', tree, '-m', 'Il sito');
  console.log(`Pubblico ${git('ls-tree', '-r', '--full-tree', '--name-only', tree).split('\n').length} file, commit ${commit.slice(0, 7)}`);
  if (!process.argv.includes('--prova')) git('push', '--force', 'origin', `${commit}:refs/heads/gh-pages`);
} finally { rmSync(index, { force: true }); }
