#!/usr/bin/env node
// Relais de la veille : GitHub ne lance pas toujours les passages programmés d'un dépôt neuf (aucun en trois heures le 27/12/2026).
// Chaque passage de « Relais » attend dix minutes (environnement `dix-minutes`, attente sans machine), lance le relais suivant, puis la veille.
//   node relais.mjs             fin d'attente : passe le relais
//   node relais.mjs --reveil    après chaque veille : relance la chaîne si elle s'est arrêtée
import {pathToFileURL} from 'node:url';
import {github} from './veille.mjs';

const start = (request, name) => request('POST', `/actions/workflows/${name}.yml/dispatches`, {ref: 'main'});
const alive = async request => (await request('GET', '/actions/workflows/relais.yml/runs?per_page=30')).workflow_runs.filter(run => run.status !== 'completed');

/** Un refus passager de GitHub ne doit pas rompre la chaîne. */
export async function insist(action, {tries = 5, wait = 20000} = {}) {
  for (let turn = 1; ; turn++) {
    try { return await action(); } catch (error) { if (turn >= tries) throw error; await new Promise(done => setTimeout(done, wait)); }
  }
}

/** Passe le relais. Deux chaînes en même temps : la plus récente continue seule. `me` : numéro de ce passage. */
export async function pass(request, me, options) {
  if ((await insist(() => alive(request), options)).some(run => run.id > me)) return 'double';
  // Chacun rattrape l'autre : une veille sans relais le relance (`wake`), un relais sans veille la relance dix minutes plus tard.
  const done = [];
  for (const name of ['relais', 'veille']) done.push(await insist(() => start(request, name), options).then(() => null, error => error));
  const failed = done.find(Boolean); if (failed) throw failed;
  return 'passé';
}

/** Relance la chaîne si plus aucun relais n'attend. */
export async function wake(request, options) {
  if ((await insist(() => alive(request), options)).length) return 'en route';
  await insist(() => start(request, 'relais'), options);
  return 'relancé';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(`relais : ${process.argv.includes('--reveil') ? await wake(github()) : await pass(github(), Number(process.env.GITHUB_RUN_ID))}`);
