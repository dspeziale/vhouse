#!/usr/bin/env node
/**
 * Deploy di vHouse su Coolify con l'immagine compilata in locale.
 *
 *   node .claude/skills/deploy-coolify-esterno/deploy.mjs              versione +2, build, push, deploy
 *   node .claude/skills/deploy-coolify-esterno/deploy.mjs --no-bump    stessa versione (rifà build e deploy)
 *   node .claude/skills/deploy-coolify-esterno/deploy.mjs --rollback 0.1.44   rimette online un'immagine già pubblicata
 *
 * Va lanciato dalla radice del repository. I token (GitHub, Coolify) si leggono da account.txt e non vengono mai stampati.
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const IMAGE = 'ghcr.io/dspeziale/vhouse';
const COOLIFY = 'https://coolify.dsc-italy.app';
const APP_UUID = 'yemh0j7ofvpfyxz32sjvkfx3';
const SITE = 'https://vhouse.dsc-italy.app';
const GH_USER = 'dspeziale';
const CO_AUTHOR = 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>';

const args = process.argv.slice(2);
const rollbackIdx = args.indexOf('--rollback');
const rollback = rollbackIdx >= 0 ? args[rollbackIdx + 1] : null;
const noBump = args.includes('--no-bump');

const isWin = process.platform === 'win32';
const mask = (s) => String(s || '').replace(/(ghp_|github_pat_)\S+/g, '***').replace(/\b\d+\|[A-Za-z0-9]{20,}/g, '***');

function step(msg) {
  console.log(`\n=== ${msg}`);
}
function run(cmd, cmdArgs, opts = {}) {
  const r = spawnSync(cmd, cmdArgs, { stdio: opts.capture ? 'pipe' : 'inherit', encoding: 'utf8', shell: opts.shell ?? false, input: opts.input });
  if (r.status !== 0 && !opts.allowFail) {
    console.error(mask(r.stderr || ''));
    throw new Error(`comando fallito: ${cmd} ${cmdArgs.join(' ')}`);
  }
  return (r.stdout || '').trim();
}
const git = (...a) => run('git', a, { capture: true });

if (!fs.existsSync('package.json') || !fs.existsSync('Dockerfile.coolify')) throw new Error('lancia lo script dalla radice del repository vHouse');
const acc = fs.readFileSync('account.txt', 'utf8');
const ghToken = (acc.match(/(ghp_|github_pat_)\S+/) || [])[0];
const coolifyToken = acc.split(/\r?\n/).map((l) => l.trim()).find((l) => /^\d+\|/.test(l));
if (!coolifyToken) throw new Error('token Coolify non trovato in account.txt');

async function coolify(path, init = {}) {
  const r = await fetch(`${COOLIFY}/api/v1${path}`, { ...init, headers: { Authorization: `Bearer ${coolifyToken}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const text = await r.text();
  if (!r.ok) throw new Error(`Coolify ${path}: ${r.status} ${mask(text).slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

// 0. albero pulito (i file non tracciati come scaricare.txt sono ignorati)
const dirty = git('status', '--porcelain', '--untracked-files=no');
if (dirty) throw new Error(`ci sono modifiche non committate:\n${dirty}\nfai prima il commit.`);
if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') throw new Error('il deploy si fa dal branch main');

let tag;
if (rollback) {
  if (!/^\d+\.\d+\.\d+$/.test(rollback)) throw new Error('uso: --rollback <versione>, es. --rollback 0.1.44');
  tag = rollback;
  step(`Rollback all'immagine ${IMAGE}:${tag} (nessuna build)`);
  const m = await fetch(`https://ghcr.io/token?scope=repository:dspeziale/vhouse:pull`).then((r) => r.json());
  const head = await fetch(`https://ghcr.io/v2/dspeziale/vhouse/manifests/${tag}`, { method: 'HEAD', headers: { Authorization: `Bearer ${m.token}`, Accept: 'application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.v2+json, application/vnd.docker.distribution.manifest.list.v2+json' } });
  if (!head.ok) throw new Error(`l'immagine ${IMAGE}:${tag} non esiste sul registry (${head.status})`);
} else {
  // 1. versione
  if (!noBump) {
    step('Versione +2');
    run('npm', ['run', 'version:bump'], { shell: isWin });
  }
  tag = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
  if (!noBump) {
    run('git', ['add', 'package.json', 'package-lock.json']);
    run('git', ['commit', '-q', '-m', `chore: ${tag}\n\n${CO_AUTHOR}`]);
  }
  const sha = git('rev-parse', '--short', 'HEAD');

  // 2. build locale
  step(`Build locale ${IMAGE}:${tag} (commit ${sha})`);
  run('docker', ['build', '-t', `${IMAGE}:${tag}`, '-t', `${IMAGE}:latest`, '--label', `org.opencontainers.image.revision=${sha}`, '--label', `org.opencontainers.image.version=${tag}`, '.']);

  // 3. push sul registry (token su stdin)
  step('Push su ghcr.io');
  if (!ghToken) throw new Error('token GitHub non trovato in account.txt');
  run('docker', ['login', 'ghcr.io', '-u', GH_USER, '--password-stdin'], { input: ghToken, capture: true });
  run('docker', ['push', `${IMAGE}:${tag}`]);
  run('docker', ['push', `${IMAGE}:latest`]);
}

// 4. Dockerfile.coolify punta al tag, commit e push
step(`Dockerfile.coolify → ${tag}`);
const df = fs.readFileSync('Dockerfile.coolify', 'utf8');
const nextDf = df.replace(/^FROM\s+\S+$/m, `FROM ${IMAGE}:${tag}`);
if (nextDf !== df) {
  fs.writeFileSync('Dockerfile.coolify', nextDf);
  run('git', ['add', 'Dockerfile.coolify']);
  run('git', ['commit', '-q', '-m', `deploy: ${IMAGE}:${tag}\n\n${CO_AUTHOR}`]);
}
run('git', ['push', '-q', 'origin', 'main']);

// 5. Coolify: il server scarica l'immagine e riavvia l'app (nessuna compilazione sul server)
step('Deploy su Coolify');
const app = await coolify(`/applications/${APP_UUID}`);
if (app.dockerfile_location !== '/Dockerfile.coolify') {
  await coolify(`/applications/${APP_UUID}`, { method: 'PATCH', body: JSON.stringify({ dockerfile_location: '/Dockerfile.coolify' }) });
  console.log('dockerfile_location impostato su /Dockerfile.coolify');
}
const dep = await coolify(`/deploy?uuid=${APP_UUID}&force=false`, { method: 'POST' });
const depId = dep.deployments?.[0]?.deployment_uuid;
if (!depId) throw new Error(`deploy non avviato: ${JSON.stringify(dep).slice(0, 200)}`);
console.log('deployment', depId);
let status = 'queued';
for (let i = 0; i < 60 && /queued|in_progress/.test(status); i++) {
  await sleep(10_000);
  status = (await coolify(`/deployments/${depId}`)).status;
}
console.log('stato Coolify:', status);
if (status !== 'finished') throw new Error(`deploy Coolify non riuscito (${status}): guarda i log del deployment ${depId} su Coolify`);

// 6. verifica: la pagina di login mostra la versione
step(`Verifica versione online (${tag})`);
let live = '';
for (let i = 0; i < 30; i++) {
  const html = await fetch(`${SITE}/login`, { signal: AbortSignal.timeout(15_000) }).then((r) => r.text()).catch(() => '');
  live = (html.match(/\d+\.\d+\.\d+/g) || []).find((v) => v === tag) || live;
  if (live === tag) break;
  await sleep(10_000);
}
if (live !== tag) throw new Error(`il sito non mostra ancora la versione ${tag}`);
console.log(`\nOnline: ${SITE} versione ${tag}`);
