import { el } from './dom.js';
import { drawCard } from './share.js';
import { FORMAT_LABELS, difficulty, difficultyLabel, languages, price } from './format.js';
import { UNSURE, createQuiz } from './adaptive.js';
import { decodeAnswers, encodeAnswers } from './link.js';
import { firstPicks, pathFor, startStage } from './paths.js';

const app = document.getElementById('app');
// En production, pages.yml charge main.js?v=<sha> : on propage l'empreinte aux JSON. En local, pas de ?v=.
const assetVersion = new URL(import.meta.url).searchParams.get('v');
let data;
let quiz;
let answers = []; // [{ q: id de question, a: index de réponse }]
let currentQuestion = null;

function assetUrl(path) {
  return assetVersion ? `${path}?v=${assetVersion}` : path;
}

async function loadData() {
  const [certsData, questions, { jobs }] = await Promise.all(
    ['data/certs.json', 'data/questions.json', 'data/jobs.json'].map((f) => fetch(assetUrl(f)).then((r) => r.json())),
  );
  return { certsData, questions, jobs, certsById: new Map(certsData.certs.map((c) => [c.id, c])) };
}

function show(...nodes) {
  app.replaceChildren(...nodes);
  const focusTarget = app.querySelector('[data-autofocus]');
  focusTarget?.focus();
  window.scrollTo({ top: 0 });
}

function renderHome() {
  show(
    el(
      'section',
      { class: 'screen home' },
      el('p', { class: 'logo', 'aria-hidden': 'true' }, '🔥'),
      el('h1', { tabindex: '-1', 'data-autofocus': true }, 'Certinder'),
      el(
        'p',
        { class: 'pitch' },
        'Des questions concrètes sur ce que tu veux faire au quotidien pour trouver ton futur métier dans l’informatique ou la cyber, puis les certifications qui comptent pour ce métier.',
      ),
      el(
        'ul',
        { class: 'home-points' },
        el('li', {}, `🧭 ${data.jobs.length} métiers, d’après les référentiels de l’ANSSI, de l’ENISA et du Cigref`),
        el('li', {}, `📚 ${data.certsData.certs.length} certifs, en parcours débutant → expert`),
        el('li', {}, '🙈 Pas de compte, rien ne quitte ton navigateur'),
      ),
      el('button', { class: 'btn btn-primary', onclick: startQuiz }, 'C’est parti'),
      el('p', { class: 'hint' }, 'Au clavier : chiffres pour répondre, Retour arrière pour revenir.'),
    ),
  );
}

function startQuiz() {
  answers = [];
  history.replaceState(null, '', location.pathname);
  advance();
}

/** Affiche la question suivante, ou le résultat quand le quiz a fini. */
function advance() {
  currentQuestion = quiz.next(answers);
  if (currentQuestion) renderQuestion(currentQuestion);
  else finish();
}

function finish() {
  history.pushState(null, '', `#r=${encodeAnswers(answers, data.questions)}`);
  renderResult(answers);
}

/**
 * Jauge : pendant la recherche du métier, la certitude sur le métier n°1 (100 % = le quiz peut passer
 * aux dernières questions) ; ensuite, les dernières questions.
 */
function gauge(q) {
  if (q.kind !== 'job') return { text: 'Presque fini : dernières questions', value: 100, title: 'Dernières questions' };
  const value = Math.round(quiz.clarity(answers) * 100);
  return { text: `Certitude sur ton métier : ${value} %`, value, title: 'Certitude sur ton métier' };
}

/** Texte de la question ; celle sur l'expérience nomme le métier trouvé. */
function questionText(q) {
  return q.text.replace('{metier}', () => quiz.ranking(answers)[0].job.of);
}

function renderQuestion(q) {
  const { text, value, title } = gauge(q);
  const bar = el('div', { class: 'progress-bar' });
  bar.style.width = `${value}%`; // CSSOM : autorisé par la CSP, contrairement à un attribut style
  const canFinish = q.kind === 'job' && quiz.canFinishEarly(answers);
  show(
    el(
      'section',
      { class: 'screen question' },
      el(
        'div',
        { class: 'progress-row' },
        el('button', { class: 'btn btn-ghost', onclick: goBack, 'aria-label': 'Question précédente' }, '← Retour'),
        el('span', { class: 'progress-text' }, `Question ${answers.length + 1}`),
      ),
      el(
        'div',
        { class: 'progress', role: 'progressbar', 'aria-label': title, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(value) },
        bar,
      ),
      el('p', { class: 'progress-label' }, text),
      el('h2', { tabindex: '-1', 'data-autofocus': true }, questionText(q)),
      el(
        'div',
        { class: 'answers' },
        q.answers.map((a, i) =>
          el(
            'button',
            { class: 'answer', 'data-index': String(i), onclick: () => choose(i), 'aria-keyshortcuts': String(i + 1) },
            el('span', { class: 'answer-key', 'aria-hidden': 'true' }, String(i + 1)),
            el('span', { class: 'answer-emoji', 'aria-hidden': 'true' }, a.emoji),
            el(
              'span',
              { class: 'answer-body' },
              el('span', { class: 'answer-label' }, a.label),
              a.hint ? el('span', { class: 'answer-hint' }, a.hint) : null,
            ),
          ),
        ),
      ),
      canFinish ? el('button', { class: 'btn btn-secondary finish-now', onclick: finishEarly }, 'Passer aux dernières questions') : null,
    ),
  );
}

/** Bouton du joueur : on arrête de chercher le métier et on passe à la spécialité et à l'expérience. */
function finishEarly() {
  currentQuestion = quiz.next(answers, { finishNow: true });
  renderQuestion(currentQuestion);
}

function choose(index) {
  answers = [...answers, { q: currentQuestion.id, a: index }];
  advance();
}

function goBack() {
  if (!answers.length) renderHome();
  else {
    answers = answers.slice(0, -1);
    advance();
  }
}

function certCard({ cert, why }) {
  return el(
    'article',
    { class: 'cert-card' },
    el('header', { class: 'cert-head' }, el('h4', {}, cert.name), el('p', { class: 'cert-vendor' }, cert.vendor)),
    el('p', { class: 'cert-why' }, why),
    el(
      'dl',
      { class: 'cert-facts' },
      el('div', {}, el('dt', {}, 'Prix'), el('dd', {}, price(cert), cert.priceCheck.official ? ` (${cert.priceCheck.official})` : '', ' ', priceBadge(cert))),
      el(
        'div',
        {},
        el('dt', {}, 'Difficulté'),
        el(
          'dd',
          { title: `Niveau ${cert.level} sur 4` },
          el(
            'span',
            { class: 'cert-difficulty', role: 'img', 'aria-label': difficultyLabel(cert) },
            el('span', { 'aria-hidden': 'true' }, difficulty(cert)),
          ),
        ),
      ),
      el('div', {}, el('dt', {}, 'Examen'), el('dd', {}, FORMAT_LABELS[cert.exam.format])),
      el('div', {}, el('dt', {}, 'Langues'), el('dd', {}, languages(cert))),
      el('div', {}, el('dt', {}, 'Prépa'), el('dd', {}, `≈ ${cert.prepWeeks} sem.`)),
    ),
    cert.note ? el('p', { class: 'cert-note' }, cert.note) : null,
    el('a', { class: 'cert-link', href: cert.url, target: '_blank', rel: 'noopener noreferrer' }, 'Site officiel ↗'),
  );
}

function priceBadge(cert) {
  if (cert.priceCheck.verified) {
    return el(
      'a',
      { class: 'badge badge-ok', href: cert.priceCheck.source, target: '_blank', rel: 'noopener noreferrer', title: 'Source du prix' },
      `vérifié le ${formatDate(cert.priceCheck.checkedAt)}`,
    );
  }
  return el('span', { class: 'badge badge-warn' }, 'indicatif, non vérifié');
}

function formatDate(iso) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

const percent = (p) => `${Math.round(p * 100)} %`;

function stageSection(step, isStart) {
  return el(
    'section',
    { class: `stage${isStart ? ' stage-start' : ''}` },
    el('h3', {}, step.label, isStart ? el('span', { class: 'badge badge-start' }, 'Commence ici') : null),
    step.picks.map(certCard),
  );
}

function renderResult(givenAnswers) {
  const { job, p, alternative, specialty, stage } = quiz.result(givenAnswers);
  const path = pathFor(job, specialty, data.certsById);

  const copyBtn = el('button', { class: 'btn btn-secondary', onclick: () => copyLink(copyBtn) }, '🔗 Copier le lien');
  show(
    el(
      'section',
      { class: 'screen result' },
      el(
        'div',
        { class: 'result-profile' },
        el('p', { class: 'match-title' }, '🔥 It’s a match !'),
        el('p', { class: 'answered' }, `Après ${givenAnswers.length} questions`),
        el('h2', { tabindex: '-1', 'data-autofocus': true }, 'Ton métier : ', el('span', { class: 'accent' }, job.name)),
        el('p', { class: 'job-summary' }, job.summary),
        el('p', { class: 'job-certainty' }, `Certitude : ${percent(p)}`),
        p < UNSURE ? el('p', { class: 'job-hint' }, 'Tes réponses partent dans plusieurs directions : refais le quiz en pensant à ton quotidien idéal pour affiner.') : null,
        alternative
          ? el(
              'div',
              { class: 'job-alternative' },
              el('p', {}, el('strong', {}, 'Proche aussi : '), `${alternative.job.name} (${percent(alternative.p)})`),
              el('p', { class: 'job-summary' }, alternative.job.summary),
            )
          : null,
        el('p', { class: 'job-refs' }, `Référentiels : ${job.refs.join(' · ')}`),
        el(
          'div',
          { class: 'actions' },
          el('button', { class: 'btn btn-primary', onclick: () => downloadCard(job, firstPicks(path, stage)) }, '📸 Télécharger ma carte'),
          copyBtn,
          el('button', { class: 'btn btn-ghost', onclick: startQuiz }, '↺ Recommencer'),
        ),
      ),
      el(
        'div',
        { class: 'result-picks' },
        el('h2', {}, 'Ton parcours de certifications'),
        path.filter((step) => step.picks.length).map((step) => stageSection(step, step.stage === startStage(stage))),
        el('p', { class: 'disclaimer' }, data.certsData.pricesDisclaimer),
      ),
    ),
  );
}

async function copyLink(button) {
  try {
    await navigator.clipboard.writeText(location.href);
    button.textContent = '✅ Lien copié';
  } catch {
    button.textContent = '❌ Copie impossible, copie l’adresse de la page';
  }
}

function downloadCard(job, picks) {
  const link = el('a', { href: drawCard(job, picks).toDataURL('image/png'), download: 'certinder-resultat.png' });
  link.click();
}

function route() {
  const match = location.hash.match(/^#r=([0-9a-z]+)$/);
  const decoded = match && decodeAnswers(match[1], data.questions);
  if (decoded && quiz.isPlayable(decoded)) {
    answers = decoded;
    renderResult(decoded);
  } else renderHome();
}

document.addEventListener('keydown', (event) => {
  if (!app.querySelector('.question') || event.ctrlKey || event.metaKey || event.altKey) return;
  const n = Number(event.key);
  if (Number.isInteger(n) && n >= 1 && n <= currentQuestion.answers.length) {
    event.preventDefault();
    choose(n - 1);
  } else if (event.key === 'Backspace') {
    event.preventDefault();
    goBack();
  }
});

window.addEventListener('popstate', route);

loadData()
  .then((loaded) => {
    data = loaded;
    quiz = createQuiz(data.questions, data.jobs);
    route();
  })
  .catch(() => show(el('p', { class: 'loading' }, 'Oups, impossible de charger les données. Recharge la page ?')));
