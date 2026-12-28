import { el } from './dom.js';
import { drawCard } from './share.js';
import { FORMAT_LABELS, difficulty, difficultyLabel, languages, price } from './format.js';
import { UNSURE, createQuiz, isMulti, isNeutral, isValidAnswer, normalizeSelection, sameAnswer } from './adaptive.js';
import { decodeAnswers, encodeAnswers } from './link.js';
import { firstPicks, pathFor, startStage } from './paths.js';

const app = document.getElementById('app');
const STORAGE_KEY = 'certinder-quiz';
// En production, pages.yml charge main.js?v=<sha> : on propage l'empreinte aux JSON. En local, pas de ?v=.
const assetVersion = new URL(import.meta.url).searchParams.get('v');
let data;
let quiz;
let questionsById;
let answers = []; // [{ q: id de question, a: index, ou tableau de 1 à 2 index }]
let currentQuestion = null;
let draft = []; // index cochés sur la question multi-choix en cours, pas encore validés
let drafts = {}; // sélections déjà vues, pour restaurer Retour et le rechargement
let earlyFinish = false; // true après « Passer aux dernières questions », tant que la phase métier n'est pas finie
let viewingAlternative = false;
let altSpecialty = null;

const cloneAnswer = (a) => (Array.isArray(a) ? [...a] : a);
const cloneAnswers = (list) => list.map(({ q, a }) => ({ q, a: cloneAnswer(a) }));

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
  focusTarget?.focus({ preventScroll: true });
  window.scrollTo({ top: 0 });
  requestAnimationFrame(() => window.scrollTo({ top: 0 }));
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
      el('p', { class: 'hint' }, 'Au clavier : chiffres pour répondre, Entrée pour continuer un choix multiple, Retour arrière pour revenir.'),
    ),
  );
}

function quizUrl() {
  return `${location.pathname}${location.search}`;
}

function homeState() {
  return { view: 'home' };
}

function quizState() {
  return { view: 'quiz', answers: cloneAnswers(answers), finishEarly: earlyFinish, drafts: { ...drafts } };
}

function resultState() {
  return { view: 'result' };
}

function sessionStore() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function saveProgress() {
  const store = sessionStore();
  if (!store) return;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify({ answers, finishEarly: earlyFinish, drafts, draft, current: currentQuestion?.id ?? null }));
  } catch {
    // sessionStorage saturé ou bloqué : le quiz continue en mémoire
  }
}

function clearProgress() {
  const store = sessionStore();
  if (!store) return;
  try {
    store.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

function readProgress() {
  const store = sessionStore();
  if (!store) return null;
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (isValidProgress(parsed)) return parsed;
  } catch {
    // JSON illisible ou accès refusé
  }
  clearProgress();
  return null;
}

function wantsEarlyFinish(list = answers, early = earlyFinish) {
  return Boolean(early) && quiz.canFinishEarly(list);
}

function nextQuestion(list = answers, early = earlyFinish) {
  return quiz.next(list, { finishNow: wantsEarlyFinish(list, early) });
}

/** Progression encore en cours, rejouable par le quiz (préfixe d'une partie légitime). */
function isValidProgress(parsed) {
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.answers)) return false;
  const list = parsed.answers;
  const seen = new Set();
  for (let i = 0; i < list.length; i += 1) {
    const step = list[i];
    if (!step || typeof step.q !== 'string') return false;
    const question = questionsById.get(step.q);
    if (!question || !isValidAnswer(question, step.a) || seen.has(step.q)) return false;
    seen.add(step.q);
    const prefix = list.slice(0, i);
    const expected = quiz.next(prefix)?.id;
    const earlyExpected = quiz.next(prefix, { finishNow: true })?.id;
    if (step.q !== expected && step.q !== earlyExpected) return false;
  }
  if (parsed.finishEarly && !quiz.canFinishEarly(list) && !quiz.jobPhaseDone(list)) return false;
  return nextQuestion(list, parsed.finishEarly) !== null;
}

function readResultHash() {
  const match = location.hash.match(/^#r=([0-9a-z]+)$/);
  const decoded = match && decodeAnswers(match[1], data.questions);
  return decoded && quiz.isPlayable(decoded) ? decoded : null;
}

function showCurrentStep() {
  currentQuestion = nextQuestion();
  if (currentQuestion) renderQuestion(currentQuestion);
  else finish();
}

function applyProgress(progress) {
  answers = cloneAnswers(progress.answers);
  earlyFinish = wantsEarlyFinish(answers, progress.finishEarly);
  drafts = progress.drafts && typeof progress.drafts === 'object' ? { ...progress.drafts } : {};
}

function persistCurrentState() {
  saveProgress();
  if (history.state?.view === 'quiz') history.replaceState(quizState(), '', quizUrl());
}

function restoreDraft(question) {
  const saved = drafts[question.id];
  if (isMulti(question) && Array.isArray(saved)) draft = normalizeSelection(saved.filter((i) => Number.isInteger(i) && i >= 0 && i < question.answers.length)).slice(0, 2);
  else draft = [];
}

/** Rejoue l'historique du quiz quand l'entrée courante n'a pas d'état (nouvel onglet, URL retapée). */
function rebuildQuizHistory() {
  const savedAnswers = answers;
  const savedEarly = earlyFinish;
  const savedDrafts = drafts;
  history.replaceState(homeState(), '', quizUrl());
  answers = [];
  earlyFinish = false;
  history.pushState(quizState(), '', quizUrl());
  for (const step of savedAnswers) {
    answers = [...answers, step];
    history.pushState(quizState(), '', quizUrl());
  }
  answers = savedAnswers;
  earlyFinish = savedEarly;
  drafts = savedDrafts;
  if (savedEarly) history.pushState(quizState(), '', quizUrl());
}

function sameProgress(a, b) {
  return (
    Boolean(a?.finishEarly) === Boolean(b?.finishEarly) &&
    Array.isArray(a?.answers) &&
    Array.isArray(b?.answers) &&
    a.answers.length === b.answers.length &&
    a.answers.every((step, i) => step.q === b.answers[i].q && sameAnswer(step.a, b.answers[i].a))
  );
}

function restoreQuiz(progress) {
  applyProgress(progress);
  saveProgress();
  if (history.state?.view === 'quiz' && isValidProgress(history.state) && sameProgress(history.state, progress)) {
    history.replaceState(quizState(), '', quizUrl());
  } else rebuildQuizHistory();
  showCurrentStep();
}

function leaveToHome() {
  answers = [];
  draft = [];
  drafts = {};
  earlyFinish = false;
  viewingAlternative = false;
  altSpecialty = null;
  currentQuestion = null;
  clearProgress();
  if (location.hash) history.replaceState(homeState(), '', quizUrl());
  renderHome();
}

function startQuiz() {
  answers = [];
  draft = [];
  drafts = {};
  earlyFinish = false;
  viewingAlternative = false;
  altSpecialty = null;
  clearProgress();
  if (location.hash || history.state?.view === 'result' || history.state?.view !== 'home') {
    history.replaceState(homeState(), '', quizUrl());
  }
  saveProgress();
  history.pushState(quizState(), '', quizUrl());
  showCurrentStep();
}

function finish() {
  earlyFinish = false;
  currentQuestion = null;
  draft = [];
  drafts = {};
  clearProgress();
  history.pushState(resultState(), '', `#r=${encodeAnswers(answers, data.questions)}`);
  renderResult(answers);
}

/**
 * Jauge : pendant la recherche du métier, la probabilité réelle du métier n°1 ; ensuite, les
 * dernières questions. On n'affiche plus un plafond artificiel à 95 %.
 */
function gauge(q) {
  if (q.kind !== 'job') return { text: 'Presque fini : dernières questions', value: 100, title: 'Dernières questions' };
  const value = Math.round(quiz.clarity(answers) * 100);
  return { text: `Certitude : ${value} %`, value, title: 'Certitude sur ton métier' };
}

function answerButtons(q) {
  const multi = isMulti(q);
  const locked = multi && draft.length >= 2;
  const buttons = q.answers.map((a, i) => {
    const selected = multi && draft.includes(i);
    return el(
      'button',
      {
        class: `answer${selected ? ' answer-selected' : ''}${locked && !selected ? ' answer-locked' : ''}`,
        'data-index': String(i),
        onclick: () => (multi ? toggleChoice(i) : choose(i)),
        'aria-keyshortcuts': String(i + 1),
        'aria-pressed': multi ? String(selected) : undefined,
        'aria-disabled': locked && !selected ? 'true' : undefined,
      },
      el('span', { class: 'answer-key', 'aria-hidden': 'true' }, String(i + 1)),
      el('span', { class: 'answer-emoji', 'aria-hidden': 'true' }, a.emoji),
      el(
        'span',
        { class: 'answer-body' },
        el('span', { class: 'answer-label' }, a.label),
        a.hint ? el('span', { class: 'answer-hint' }, a.hint) : null,
      ),
    );
  });
  if (q.kind !== 'job') return buttons;
  const skip = q.answers.length;
  const key = skip < 9 ? String(skip + 1) : '0';
  buttons.push(
    el(
      'button',
      {
        class: 'answer answer-neutral',
        'data-index': String(skip),
        onclick: () => choose(skip),
        'aria-keyshortcuts': key,
      },
      el('span', { class: 'answer-key', 'aria-hidden': 'true' }, key),
      el('span', { class: 'answer-emoji', 'aria-hidden': 'true' }, '🤷'),
      el(
        'span',
        { class: 'answer-body' },
        el('span', { class: 'answer-label' }, 'Je ne sais pas'),
        el('span', { class: 'answer-hint' }, 'Passe à la question suivante, sans changer le résultat.'),
      ),
    ),
  );
  return buttons;
}

/** Texte de la question ; celle sur l'expérience nomme le métier trouvé. */
function questionText(q) {
  return q.text.replace('{metier}', () => quiz.ranking(answers)[0].job.of);
}

function renderQuestion(q) {
  restoreDraft(q);
  const { text, value, title } = gauge(q);
  const bar = el('div', { class: 'progress-bar' });
  bar.style.width = `${value}%`; // CSSOM : autorisé par la CSP, contrairement à un attribut style
  const canFinish = q.kind === 'job' && quiz.canFinishEarly(answers);
  const multi = isMulti(q);
  show(
    el(
      'section',
      { class: 'screen question' },
      el(
        'div',
        { class: 'progress-row' },
        el('button', { class: 'btn btn-ghost', onclick: goBack, 'aria-label': 'Retour à la question précédente' }, '← Retour'),
        el('span', { class: 'progress-text' }, `Question ${answers.length + 1}`),
      ),
      el(
        'div',
        { class: 'progress', role: 'progressbar', 'aria-label': title, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(value) },
        bar,
      ),
      el('p', { class: 'progress-label' }, text),
      el('h2', { tabindex: '-1', 'data-autofocus': true }, questionText(q)),
      multi ? el('p', { class: 'multi-hint', id: 'multi-hint' }, 'Jusqu’à 2 choix possibles. Tu peux en sélectionner 1 ou 2, puis continuer.') : null,
      multi
        ? el(
            'p',
            { class: 'multi-limit', role: 'status', 'aria-live': 'polite' },
            draft.length >= 2 ? '2 choix maximum. Désélectionne une réponse pour en choisir une autre.' : `${draft.length} choix sélectionné${draft.length > 1 ? 's' : ''}.`,
          )
        : null,
      el('div', { class: 'answers', role: multi ? 'group' : undefined, 'aria-describedby': multi ? 'multi-hint' : undefined }, answerButtons(q)),
      multi
        ? el(
            'button',
            { class: 'btn btn-primary continue-multi', onclick: confirmMulti, disabled: draft.length < 1 },
            'Continuer',
          )
        : null,
      canFinish ? el('button', { class: 'btn btn-secondary finish-now', onclick: finishEarly }, 'Passer aux dernières questions') : null,
    ),
  );
}

/** Bouton du joueur : on arrête de chercher le métier et on passe à la spécialité et à l'expérience. */
function finishEarly() {
  earlyFinish = true;
  saveProgress();
  history.pushState(quizState(), '', quizUrl());
  showCurrentStep();
}

function rememberDraft() {
  if (!currentQuestion || !isMulti(currentQuestion)) return;
  drafts = { ...drafts, [currentQuestion.id]: [...draft] };
}

function toggleChoice(index) {
  if (!currentQuestion || !isMulti(currentQuestion)) return;
  if (draft.includes(index)) draft = draft.filter((i) => i !== index);
  else if (draft.length < 2) draft = normalizeSelection([...draft, index]);
  rememberDraft();
  persistCurrentState();
  renderQuestion(currentQuestion);
  app.querySelector(`.answer[data-index="${index}"]`)?.focus();
}

function confirmMulti() {
  if (!draft.length) return;
  choose(normalizeSelection(draft));
}

function choose(index) {
  const value = Array.isArray(index) ? normalizeSelection(index) : index;
  if (currentQuestion && isMulti(currentQuestion) && !isNeutral(currentQuestion, value)) {
    drafts = { ...drafts, [currentQuestion.id]: Array.isArray(value) ? [...value] : [value] };
  }
  persistCurrentState();
  answers = [...answers, { q: currentQuestion.id, a: value }];
  draft = [];
  if (currentQuestion.kind !== 'job') earlyFinish = false;
  if (!nextQuestion()) {
    finish();
    return;
  }
  saveProgress();
  history.pushState(quizState(), '', quizUrl());
  showCurrentStep();
}

function goBack() {
  if (history.state?.view === 'quiz') {
    history.back();
    return;
  }
  if (wantsEarlyFinish() && currentQuestion && currentQuestion.kind !== 'job') {
    earlyFinish = false;
    saveProgress();
    showCurrentStep();
  } else if (!answers.length) leaveToHome();
  else {
    answers = answers.slice(0, -1);
    saveProgress();
    showCurrentStep();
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

function specialtyOf(job, givenAnswers) {
  if (!job.specialty) return null;
  const answered = givenAnswers.find((x) => x.q === job.specialty);
  if (answered) return data.questions.find((q) => q.id === job.specialty).answers[answered.a].specialty;
  return viewingAlternative ? altSpecialty : null;
}

function renderResult(givenAnswers) {
  const { job, p, alternative, stage } = quiz.result(givenAnswers);
  const shown = viewingAlternative && alternative ? alternative.job : job;
  const specialty = specialtyOf(shown, givenAnswers);
  const needsSpecialty = Boolean(shown.specialty) && !specialty;
  const path = needsSpecialty ? [] : pathFor(shown, specialty, data.certsById);
  const specialtyQuestion = shown.specialty ? data.questions.find((q) => q.id === shown.specialty) : null;

  const copyBtn = el('button', { class: 'btn btn-secondary', onclick: () => copyLink(copyBtn) }, '🔗 Copier le lien');
  show(
    el(
      'section',
      { class: 'screen result' },
      el(
        'div',
        { class: 'result-profile' },
        el('p', { class: 'match-title' }, viewingAlternative ? 'Parcours alternatif' : '🔥 It’s a match !'),
        el('p', { class: 'answered' }, `Après ${givenAnswers.length} questions`),
        el(
          'h2',
          { tabindex: '-1', 'data-autofocus': true },
          viewingAlternative ? 'Métier proche : ' : 'Ton métier : ',
          el('span', { class: 'accent' }, shown.name),
        ),
        el('p', { class: 'job-summary' }, shown.summary),
        el('p', { class: 'job-certainty' }, `Certitude : ${percent(viewingAlternative && alternative ? alternative.p : p)}`),
        p < UNSURE && !alternative
          ? el('p', { class: 'job-hint' }, 'Tes réponses partent dans plusieurs directions : refais le quiz en pensant à ton quotidien idéal pour affiner.')
          : null,
        alternative
          ? el(
              'div',
              { class: 'job-alternative' },
              viewingAlternative
                ? el('p', {}, el('strong', {}, 'Métier principal : '), `${job.name} (${percent(p)})`)
                : el('p', {}, el('strong', {}, 'Proche aussi : '), `${alternative.job.name} (${percent(alternative.p)})`),
              el('p', { class: 'job-summary' }, viewingAlternative ? job.summary : alternative.job.summary),
              el(
                'button',
                {
                  class: 'btn btn-secondary',
                  onclick: () => {
                    viewingAlternative = !viewingAlternative;
                    altSpecialty = null;
                    renderResult(givenAnswers);
                  },
                },
                viewingAlternative ? `Revenir au parcours de ${job.name}` : `Voir le parcours de ${alternative.job.name}`,
              ),
            )
          : null,
        el('p', { class: 'job-refs' }, `Référentiels : ${shown.refs.join(' · ')}`),
        el(
          'div',
          { class: 'actions' },
          needsSpecialty
            ? null
            : el('button', { class: 'btn btn-primary', onclick: () => downloadCard(shown, firstPicks(path, stage)) }, '📸 Télécharger ma carte'),
          copyBtn,
          el('button', { class: 'btn btn-ghost', onclick: startQuiz }, '↺ Recommencer'),
        ),
      ),
      el(
        'div',
        { class: 'result-picks' },
        el('h2', {}, viewingAlternative ? `Parcours de ${shown.name}` : 'Ton parcours de certifications'),
        needsSpecialty
          ? [
              el('p', { class: 'job-summary' }, specialtyQuestion.text),
              el(
                'div',
                { class: 'answers' },
                specialtyQuestion.answers.map((a, i) =>
                  el(
                    'button',
                    {
                      class: 'answer',
                      onclick: () => {
                        altSpecialty = a.specialty;
                        renderResult(givenAnswers);
                      },
                    },
                    el('span', { class: 'answer-key', 'aria-hidden': 'true' }, String(i + 1)),
                    el('span', { class: 'answer-emoji', 'aria-hidden': 'true' }, a.emoji),
                    el('span', { class: 'answer-body' }, el('span', { class: 'answer-label' }, a.label), a.hint ? el('span', { class: 'answer-hint' }, a.hint) : null),
                  ),
                ),
              ),
            ]
          : path.filter((step) => step.picks.length).map((step) => stageSection(step, step.stage === startStage(stage))),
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
  const decoded = readResultHash();
  if (decoded) {
    answers = decoded;
    draft = [];
    drafts = {};
    earlyFinish = false;
    viewingAlternative = false;
    altSpecialty = null;
    currentQuestion = null;
    renderResult(decoded);
    return;
  }
  if (!location.hash) {
    const saved = readProgress();
    if (saved) {
      restoreQuiz(saved);
      return;
    }
  }
  leaveToHome();
}

function onPopState(event) {
  const decoded = readResultHash();
  if (decoded) {
    answers = decoded;
    draft = [];
    drafts = {};
    earlyFinish = false;
    viewingAlternative = false;
    altSpecialty = null;
    currentQuestion = null;
    renderResult(decoded);
    return;
  }
  const state = event.state;
  if (state?.view === 'quiz' && isValidProgress(state)) {
    applyProgress(state);
    saveProgress();
    showCurrentStep();
    return;
  }
  leaveToHome();
}

document.addEventListener('keydown', (event) => {
  if (!app.querySelector('.question') || event.ctrlKey || event.metaKey || event.altKey) return;
  const skip = currentQuestion.kind === 'job' ? currentQuestion.answers.length : -1;
  const n = Number(event.key);
  const pick = (index) => {
    if (isMulti(currentQuestion) && !isNeutral(currentQuestion, index)) toggleChoice(index);
    else choose(index);
  };
  if (event.key === 'Enter' && isMulti(currentQuestion) && draft.length) {
    event.preventDefault();
    confirmMulti();
  } else if (event.key === '0' && skip === 9) {
    event.preventDefault();
    choose(skip);
  } else if (Number.isInteger(n) && n >= 1 && n <= currentQuestion.answers.length) {
    event.preventDefault();
    pick(n - 1);
  } else if (Number.isInteger(n) && currentQuestion.kind === 'job' && n === skip + 1 && skip < 9) {
    event.preventDefault();
    choose(skip);
  } else if (event.key === 'Backspace') {
    event.preventDefault();
    goBack();
  }
});

window.addEventListener('popstate', onPopState);

loadData()
  .then((loaded) => {
    data = loaded;
    quiz = createQuiz(data.questions, data.jobs);
    questionsById = new Map(data.questions.map((q) => [q.id, q]));
    route();
  })
  .catch(() => show(el('p', { class: 'loading' }, 'Oups, impossible de charger les données. Recharge la page ?')));
