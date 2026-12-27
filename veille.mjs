#!/usr/bin/env node
// Surveillant de HODOGON, hébergé hors de Cloudflare (GitHub Actions) : il continue quand Cloudflare tombe.
//   node veille.mjs             contrôle tout et l'affiche ; code 1 si quelque chose ne répond pas
//   node veille.mjs --github    en plus, tient à jour le fil « Panne » du dépôt : ouvert, complété, fermé (un e-mail à chaque fois)
// Lecture seule. Aucun compte, aucune clé, aucune donnée de personne : que des adresses déjà publiques dans le logiciel.
import {pathToFileURL} from 'node:url';

// Faux jeton de la bonne forme : le serveur le cherche dans sa base et le refuse (401). Une base en panne répond autrement.
const NOBODY = {Authorization: `Bearer ${'veille-hodogon-'.repeat(3)}`};
const workers = name => `https://hodogon-${name}-api.noscozors.workers.dev`;
// La protection anti-robots de hodogon.com arrête les machines de GitHub (403, en-tête `cf-mitigated`) : Cloudflare et l'adresse
// marchent, mais le serveur derrière reste caché. `direct` : la même réponse, demandée sans passer par cette protection.
/** `status` : la réponse attendue ; `has` : ce qu'elle doit contenir ; `stops` : ce que les personnes perdent. */
export const CHECKS = [
  {name: 'Site hodogon.com', url: 'https://hodogon.com/', direct: 'https://hodogon.pages.dev/', status: 200, has: 'HODOGON', stops: 'site et téléchargement'},
  {name: 'Mises à jour', url: 'https://hodogon.com/releases/giron-preview/latest.json', direct: 'https://hodogon.pages.dev/releases/giron-preview/latest.json', status: 404, has: 'Not found', stops: 'mises à jour du logiciel'},
  {name: 'Téléchargements', url: 'https://downloads.hodogon.com/android/latest.json', status: 200, has: '"version"', stops: 'installateurs et composants'},
  {name: 'Compte', url: `${workers('account')}/v1/auth/me`, headers: NOBODY, status: 401, has: 'error', stops: 'connexion, et tout ce qui demande un compte'},
  {name: 'Messages', url: `${workers('messaging')}/v1/conversations`, headers: NOBODY, status: 401, has: 'error', stops: 'messages, appels, parties à plusieurs'},
  {name: 'Synchronisation', url: `${workers('sync')}/v1/state`, headers: NOBODY, status: 401, has: 'error', stops: 'synchronisation et sauvegarde en ligne'},
  {name: 'Créations et Social', url: `${workers('creations')}/v1/creations`, status: 200, has: '"items"', stops: 'Social, créations, annonces'},
  {name: 'Boutique', url: 'https://store.hodogon.com/v1/catalog', direct: `${workers('store')}/v1/catalog`, status: 200, has: '"apps"', stops: 'Boutique'},
  {name: 'Quizz', url: 'https://herothot-api.hodogon.com/v1/leaderboard', headers: NOBODY, status: 401, has: 'error', stops: 'Quizz'},
  {name: 'Goûts', url: 'https://topduels-api.hodogon.com/v1/health', headers: NOBODY, status: 401, has: 'error', stops: 'Goûts'},
  {name: 'PuzRush', url: 'https://puzrush-api.hodogon.com/v1/api/health', headers: NOBODY, status: 401, has: 'error', stops: 'PuzRush'},
  {name: 'Transport', url: 'https://metrotrove-api.hodogon.com/v1/health', status: 404, has: 'Fonction inconnue', stops: 'Transport'},
  {name: 'Marche et relais', url: 'https://steproam-api.hodogon.com/v1/relays', status: 200, has: '"relays"', stops: 'Marche et relais'},
];

const pause = ms => new Promise(done => setTimeout(done, ms));

/** Un contrôle, refait avant de conclure : une coupure de quelques secondes n'est pas une panne. */
export async function probe(check, {fetcher = fetch, tries = 3, wait = 15000, limit = 15000} = {}) {
  const ask = url => fetcher(url, {headers: {'User-Agent': 'hodogon-server-monitor', ...check.headers}, cache: 'no-store', signal: AbortSignal.timeout(limit)});
  let why = '';
  for (let turn = 0; turn < tries; turn++) {
    if (turn) await pause(wait);
    try {
      let answer = await ask(check.url);
      if (answer.headers.get('cf-mitigated')) {
        if (!check.direct) return {...check, ok: true, masked: true, why: ''};
        answer = await ask(check.direct);
      }
      const text = await answer.text();
      if (answer.status !== check.status) why = `réponse ${answer.status}`;
      else if (!text.includes(check.has)) why = 'réponse inattendue';
      else return {...check, ok: true, why: ''};
    } catch (error) { why = error?.name === 'TimeoutError' ? 'aucune réponse' : 'connexion impossible'; }
  }
  return {...check, ok: false, why};
}
export const probeAll = options => Promise.all(CHECKS.map(check => probe(check, options)));

const MARK = /<!-- veille:(.*?) -->/;
const names = list => list.map(item => item.name).join(', ');
export const titleOf = down => down.length === CHECKS.length ? 'Panne : tout est injoignable' : `Panne : ${names(down)}`;
export const bodyOf = down => [
  ...down.map(item => `- **${item.name}** : ${item.why}. S'arrête : ${item.stops}.`), '',
  down.length > CHECKS.length / 2 ? 'Presque tout est touché : regarder d’abord https://www.cloudflarestatus.com' : 'Regarder les derniers envois du serveur dans https://dash.cloudflare.com (Workers, Deployments), puis « Rollback » si un envoi vient d’avoir lieu.',
  'Marche à suivre : fiche « En cas de panne ».', '', `<!-- veille:${names(down)} -->`,
].join('\n');

/** Ce qu'il faut faire du fil : rien, l'ouvrir, le compléter ou le fermer. Au plus un fil ouvert, donc au plus un e-mail par changement. */
export function decide(down, open) {
  if (!down.length) return open ? 'close' : 'none';
  if (!open) return 'open';
  return open.seen === names(down) ? 'none' : 'update';
}

/** Fil « Panne » du dépôt. `request(méthode, chemin, corps)` parle à l'API de GitHub. */
export async function report(down, request, assignee) {
  // Dépôt public : n'importe qui peut y écrire. Seul compte ce que ce programme a écrit lui-même.
  const mine = item => item.user?.login === 'github-actions[bot]' && MARK.test(item.body || '');
  const issue = (await request('GET', '/issues?state=open&creator=github-actions%5Bbot%5D&per_page=50')).find(mine);
  let seen = '';
  if (issue) {
    const notes = issue.comments ? await request('GET', `/issues/${issue.number}/comments?per_page=100&page=${Math.ceil(issue.comments / 100)}`) : [];
    seen = [issue, ...notes.filter(mine)].map(item => MARK.exec(item.body)[1]).at(-1);
  }
  const what = decide(down, issue && {seen});
  if (what === 'open') {
    const thread = {title: titleOf(down), body: bodyOf(down)};
    // Un nom refusé (organisation, compte renommé) ne doit jamais faire taire l'alerte : le fil s'ouvre alors sans personne.
    await request('POST', '/issues', assignee ? {...thread, assignees: [assignee]} : thread)
      .catch(error => { if (!assignee) throw error; return request('POST', '/issues', thread); });
  }
  if (what === 'update') {
    await request('POST', `/issues/${issue.number}/comments`, {body: bodyOf(down)});
    await request('PATCH', `/issues/${issue.number}`, {title: titleOf(down)});
  }
  if (what === 'close') {
    await request('POST', `/issues/${issue.number}/comments`, {body: 'Tout répond de nouveau.'});
    await request('PATCH', `/issues/${issue.number}`, {state: 'closed'});
  }
  return what;
}

/** L'API de GitHub, avec la clé que GitHub prête à chaque passage. */
export function github() {
  const {GITHUB_REPOSITORY: repository, GITHUB_TOKEN: token} = process.env;
  if (!repository || !token) throw new Error('Ne sert que dans GitHub Actions.');
  return async (method, path, body) => {
    const answer = await fetch(`https://api.github.com/repos/${repository}${path}`, {method, headers: {Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'hodogon-server-monitor'}, body: body && JSON.stringify(body)});
    if (!answer.ok) throw new Error(`GitHub : ${method} ${path.split('?')[0]} ${answer.status}`);
    const text = await answer.text(); return text ? JSON.parse(text) : null;
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ci = process.argv.includes('--github'), results = await probeAll(ci ? {} : {tries: 2, wait: 3000}), down = results.filter(item => !item.ok);
  for (const item of results) console.log(`${item.masked ? 'caché' : item.ok ? 'ok   ' : 'PANNE'} ${item.name}${item.masked ? ' : Cloudflare répond, serveur non vérifiable d’ici' : item.ok ? '' : ` : ${item.why} (s'arrête : ${item.stops})`}`);
  // Sur GitHub, une panne écrite dans le fil n'est pas un échec du surveillant : pas de deuxième e-mail.
  if (ci) console.log(`fil : ${await report(down, github(), process.env.PREVENIR)}`);
  else process.exitCode = down.length ? 1 : 0;
}
