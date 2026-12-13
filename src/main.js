import { el } from './dom.js';
import { radarSvg } from './radar.js';
import { drawCard } from './share.js';
import { FORMAT_LABELS, RELAX_LABELS, difficulty, languages, price } from './format.js';
import { computeProfile, decodeAnswers, encodeAnswers, profileSummary, recommend } from './scoring.js';

const app = document.getElementById('app');
let data;
let answers = [];
let current = 0;

async function loadData() {
  const [certs, questions] = await Promise.all(
    ['data/certs.json', 'data/questions.json'].map((f) => fetch(f).then((r) => r.json())),
  );
  return { certsData: certs, questions };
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
      el('p', { class: 'pitch' }, `Swipe ton avenir. ${data.questions.length} questions, zéro jugement (ou presque), et on te présente les certifs IT faites pour toi.`),
      el(
        'ul',
        { class: 'home-points' },
        el('li', {}, '🎯 Offensif, défensif, cloud, réseau, sysadmin, dev, data, gouvernance'),
        el('li', {}, `📚 ${data.certsData.certs.length} certifs dans le catalogue`),
        el('li', {}, '🙈 Pas de compte, rien ne quitte ton navigateur'),
      ),
      el('button', { class: 'btn btn-primary', onclick: startQuiz }, 'C’est parti'),
      el('p', { class: 'hint' }, 'Au clavier : chiffres 1 à 6 pour répondre, Retour arrière pour revenir.'),
    ),
  );
}

function startQuiz() {
  answers = [];
  current = 0;
  history.replaceState(null, '', location.pathname);
  renderQuestion();
}

function renderQuestion() {
  const q = data.questions[current];
  const total = data.questions.length;
  const progress = Math.round((current / total) * 100);
  const bar = el('div', { class: 'progress-bar' });
  bar.style.width = `${progress}%`; // CSSOM : autorisé par la CSP, contrairement à un attribut style
  show(
    el(
      'section',
      { class: 'screen question' },
      el(
        'div',
        { class: 'progress-row' },
        el('button', { class: 'btn btn-ghost', onclick: goBack, 'aria-label': 'Question précédente' }, '← Retour'),
        el('span', { class: 'progress-text' }, `${current + 1} / ${total}`),
      ),
      el(
        'div',
        { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(progress) },
        bar,
      ),
      el('h2', { tabindex: '-1', 'data-autofocus': true }, q.text),
      el(
        'div',
        { class: 'answers' },
        q.answers.map((a, i) =>
          el(
            'button',
            { class: 'answer', 'data-index': String(i), onclick: () => choose(i), 'aria-keyshortcuts': String(i + 1) },
            el('span', { class: 'answer-key', 'aria-hidden': 'true' }, String(i + 1)),
            el('span', { class: 'answer-emoji', 'aria-hidden': 'true' }, a.emoji),
            el('span', { class: 'answer-label' }, a.label),
          ),
        ),
      ),
    ),
  );
}

function choose(index) {
  answers[current] = index;
  if (current < data.questions.length - 1) {
    current += 1;
    renderQuestion();
  } else {
    const code = encodeAnswers(answers);
    history.pushState(null, '', `#r=${code}`);
    renderResult(answers);
  }
}

function goBack() {
  if (current === 0) renderHome();
  else {
    current -= 1;
    renderQuestion();
  }
}

function certCard(pick, rank) {
  const { cert } = pick;
  return el(
    'article',
    { class: 'cert-card' },
    el(
      'header',
      { class: 'cert-head' },
      el('span', { class: 'cert-rank' }, `#${rank}`),
      el('div', {}, el('h3', {}, cert.name), el('p', { class: 'cert-vendor' }, cert.vendor)),
      el('span', { class: 'cert-match', title: 'Compatibilité' }, `${pick.match} %`),
    ),
    el(
      'dl',
      { class: 'cert-facts' },
      el('div', {}, el('dt', {}, 'Prix'), el('dd', {}, price(cert), cert.priceCheck.official ? ` (${cert.priceCheck.official})` : '', ' ', priceBadge(cert))),
      el('div', {}, el('dt', {}, 'Difficulté'), el('dd', { title: `Niveau ${cert.level} sur 4` }, difficulty(cert))),
      el('div', {}, el('dt', {}, 'Examen'), el('dd', {}, FORMAT_LABELS[cert.exam.format])),
      el('div', {}, el('dt', {}, 'Langues'), el('dd', {}, languages(cert))),
      el('div', {}, el('dt', {}, 'Prépa'), el('dd', {}, `≈ ${cert.prepWeeks} sem.`)),
    ),
    el('ul', { class: 'cert-reasons' }, pick.reasons.map((r) => el('li', {}, r))),
    cert.note ? el('p', { class: 'cert-note' }, cert.note) : null,
    pick.path.length > 1
      ? el('p', { class: 'cert-path' }, el('strong', {}, 'Parcours conseillé : '), pick.path.map((c) => c.name.split(' (')[0]).join(' → '))
      : null,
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

function listFr(items) {
  return items.length > 1 ? `${items.slice(0, -1).join(', ')} et ${items.at(-1)}` : items[0];
}

function formatDate(iso) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

function renderResult(answerIndexes) {
  const profile = computeProfile(answerIndexes, data.questions);
  const { picks, relaxed } = recommend(profile, data.certsData.certs);
  const summary = profileSummary(profile.axes);

  const copyBtn = el('button', { class: 'btn btn-secondary', onclick: () => copyLink(copyBtn) }, '🔗 Copier le lien');
  show(
    el(
      'section',
      { class: 'screen result' },
      el(
        'div',
        { class: 'result-profile' },
        el('p', { class: 'match-title' }, '🔥 It’s a match !'),
        el('h2', { tabindex: '-1', 'data-autofocus': true }, 'Ton profil : ', el('span', { class: 'accent' }, summary)),
        radarSvg(profile.axes),
        el(
          'div',
          { class: 'actions' },
          el('button', { class: 'btn btn-primary', onclick: () => downloadCard(profile, summary, picks) }, '📸 Télécharger ma carte'),
          copyBtn,
          el('button', { class: 'btn btn-ghost', onclick: startQuiz }, '↺ Recommencer'),
        ),
      ),
      el(
        'div',
        { class: 'result-picks' },
        el('h2', {}, 'Ton top 3'),
        relaxed.length
          ? el('p', { class: 'relaxed' }, `On a un peu triché sur ${listFr(relaxed.map((r) => RELAX_LABELS[r]))} : avec tes contraintes, rien ne collait vraiment.`)
          : null,
        picks.map((p, i) => certCard(p, i + 1)),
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

function downloadCard(profile, summary, picks) {
  const link = el('a', { href: drawCard(profile, summary, picks).toDataURL('image/png'), download: 'certinder-resultat.png' });
  link.click();
}

function route() {
  const match = location.hash.match(/^#r=(\d+)$/);
  const decoded = match && decodeAnswers(match[1], data.questions);
  if (decoded) {
    answers = decoded;
    renderResult(decoded);
  } else renderHome();
}

document.addEventListener('keydown', (event) => {
  if (!app.querySelector('.question') || event.ctrlKey || event.metaKey || event.altKey) return;
  const n = Number(event.key);
  if (Number.isInteger(n) && n >= 1 && n <= data.questions[current].answers.length) {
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
    route();
  })
  .catch(() => show(el('p', { class: 'loading' }, 'Oups, impossible de charger les données. Recharge la page ?')));
