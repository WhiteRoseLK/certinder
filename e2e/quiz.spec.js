import { expect, test } from '@playwright/test';

const shots = (testInfo, name) => ({ path: `test-results/screens/${testInfo.project.name}-${name}.png`, fullPage: true });
// Résultat d'un·e ingénieur·e cloud, Azure, 1 à 4 ans d'expérience : construit à partir des réponses, rejoué tel quel
const CLOUD_LINK = '/#r=0v30310170d40q10260b30c20s60o50030g40x1101';
// Profil flou (réponses au hasard) : un 2e métier reste plausible
const BLURRY_LINK = '/#r=0v00o40f40a10700d50020j00340130620t60p30250s70h20g50u00e30m2101';
// Profil mixte SOC / réponse à incident
const MIXED_SOC_LINK = '/#r=0v10a20o30w10p10500l20d60110240s5001101';
// Profil mixte DevOps / cloud : l’alternative cloud demande encore la spécialité
const MIXED_DEVOPS_LINK = '/#r=0v30320s40250d40170q10c20o10u40t20n3101';
// Première question répondue par « Je ne sais pas »
const SKIP_LINK = '/#r=0v90o00s00a00100000d00700g00n00r00t00500j00300u00b00f00600w00z0100';

async function answerUntilResult(page, pick = () => 0) {
  let count = 0;
  while (!(await page.locator('.result').isVisible())) {
    await page.locator('.answer').nth(pick(count)).click();
    count += 1;
    await page.waitForFunction(() => document.querySelector('.result, .question'));
    if (count > 25) throw new Error('Le quiz ne s’arrête pas');
  }
  return count;
}

test('quiz adaptatif complet à la souris, résultat et partage', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Certinder' })).toBeVisible();
  await expect(page.getByText(/23 métiers/)).toBeVisible();
  await page.screenshot(shots(testInfo, '1-accueil'));
  await page.getByRole('button', { name: 'C’est parti' }).click();

  await expect(page.locator('.progress-text')).toHaveText('Question 1');
  await expect(page.getByText(/Certitude : \d+ %/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Je ne sais pas/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Passer aux dernières questions' })).toHaveCount(0);
  await page.screenshot(shots(testInfo, '2-question'));

  // Retour arrière
  await page.locator('.answer').first().click();
  await expect(page.locator('.progress-text')).toHaveText('Question 2');
  await page.getByRole('button', { name: 'Question précédente' }).click();
  await expect(page.locator('.progress-text')).toHaveText('Question 1');

  // Le bouton pour abréger apparaît après 6 questions métier
  for (let i = 0; i < 6; i += 1) await page.locator('.answer').first().click();
  await expect(page.locator('.progress-text')).toHaveText('Question 7');
  await expect(page.getByRole('button', { name: 'Passer aux dernières questions' })).toBeVisible();
  await page.screenshot(shots(testInfo, '3-question-adaptative'));

  const total = 6 + (await answerUntilResult(page));
  expect(total).toBeGreaterThanOrEqual(13);
  expect(total).toBeLessThanOrEqual(22);
  await expect(page.getByText(`Après ${total} questions`)).toBeVisible();
  await expect(page.getByRole('heading', { name: /Ton métier/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ton parcours de certifications' })).toBeVisible();
  await expect(page.locator('.stage')).toHaveCount(3);
  await expect(page.locator('.stage-start')).toHaveCount(1);
  await expect(page).toHaveURL(new RegExp(`#r=[0-9a-z]{${total * 3}}$`));
  await page.screenshot(shots(testInfo, '4-resultat'));

  await page.evaluate(() => {
    window.cardTexts = [];
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      window.cardTexts.push(text);
      return original.call(this, text, ...rest);
    };
  });
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Télécharger ma carte/ }).click()]);
  expect(download.suggestedFilename()).toBe('certinder-resultat.png');
  const texts = await page.evaluate(() => window.cardTexts);
  expect(texts).toContain('Mon futur métier');
  expect(texts).toContain('certinder.whiterose.fr');
  expect(texts).toContain('Prix indicatifs, à vérifier sur les sites officiels');
  await download.saveAs(`test-results/screens/${testInfo.project.name}-5-carte.png`);
  expect(errors).toEqual([]);
});

test('la question sur l’expérience nomme le métier trouvé, et « Passer aux dernières questions » y mène', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'C’est parti' }).click();
  for (let i = 0; i < 6; i += 1) await page.locator('.answer').nth(1).click();
  await page.getByRole('button', { name: 'Passer aux dernières questions' }).click();
  await expect(page.getByText('Presque fini : dernières questions')).toBeVisible();
  // Éventuelle question de spécialité, puis l'expérience
  if (!(await page.getByRole('heading', { name: /Où en es-tu dans le métier/ }).isVisible())) await page.locator('.answer').first().click();
  await expect(page.getByRole('heading', { name: /Où en es-tu dans le métier (de |d’)/ })).toBeVisible();
  await page.locator('.answer').nth(2).click();
  await expect(page.locator('.stage-start h3')).toContainText('Expert');
});

test('un profil cloud Azure reçoit le parcours Azure et commence à l’étape confirmée', async ({ page }, testInfo) => {
  await page.goto(CLOUD_LINK);
  await expect(page.getByRole('heading', { name: /Ton métier : Ingénieur·e cloud/ })).toBeVisible();
  await expect(page.locator('.stage-start h3')).toContainText('Confirmé');
  await expect(page.locator('.stage-start .cert-card h4').first()).toHaveText('Microsoft AZ-104 (Azure Administrator)');
  await expect(page.getByText('AWS Solutions Architect – Associate')).toHaveCount(0);
  await expect(page.locator('.badge-ok').first()).toBeVisible();
  await page.screenshot(shots(testInfo, '6-resultat-cloud'));
});

test('la difficulté de chaque certif est annoncée aux lecteurs d’écran', async ({ page }) => {
  await page.goto(CLOUD_LINK);
  const cards = page.locator('.cert-card');
  await expect(cards.first()).toBeVisible();
  const count = await cards.count();
  expect(count).toBeGreaterThan(0);

  for (let i = 0; i < count; i += 1) {
    const card = cards.nth(i);
    const difficulty = card.locator('.cert-difficulty');
    await expect(difficulty).toHaveAttribute('role', 'img');
    await expect(difficulty).toHaveAttribute('aria-label', /^Difficulté : niveau [1-4] sur 4$/);
    await expect(card.locator('dd[title]')).toHaveAttribute('title', /^Niveau [1-4] sur 4$/);
    const peppers = difficulty.locator('[aria-hidden="true"]');
    await expect(peppers).toHaveText(/^(?:🌶️){1,4}$/);
    const label = await difficulty.getAttribute('aria-label');
    const title = await card.locator('dd[title]').getAttribute('title');
    expect(label).toBe(`Difficulté : ${title.charAt(0).toLowerCase()}${title.slice(1)}`);
    expect(await peppers.textContent()).toBe('🌶️'.repeat(Number(title.match(/\d/)[0])));
    await expect(card.getByRole('img', { name: label })).toBeVisible();
    await expect(card.getByText(label, { exact: true })).toHaveCount(0);
  }

  await expect(page.getByLabel(/Difficulté : niveau [1-4] sur 4/).first()).toBeVisible();
});

test('une réponse trop technique affiche une courte explication', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'C’est parti' }).click();
  for (let i = 0; i < 20 && (await page.locator('.answer-hint').count()) === 0; i += 1) {
    if (await page.locator('.result').isVisible()) break;
    await page.locator('.answer').first().click();
    await page.waitForFunction(() => document.querySelector('.result, .question'));
  }
  await expect(page.locator('.answer:not(.answer-neutral) .answer-hint').first()).toBeVisible();
  await expect(page.locator('.answer:not(.answer-neutral) .answer-hint').first()).not.toHaveText('');
});

test('un profil flou affiche une alternative proche', async ({ page }, testInfo) => {
  await page.goto(BLURRY_LINK);
  await expect(page.locator('.job-alternative')).toContainText('Proche aussi');
  await page.screenshot(shots(testInfo, '7-resultat-alternative'));
});

test('un profil mixte affiche l’alternative et permet d’ouvrir son parcours', async ({ page }, testInfo) => {
  await page.goto(MIXED_SOC_LINK);
  await expect(page.getByRole('heading', { name: /Ton métier : Analyste SOC/ })).toBeVisible();
  await expect(page.locator('.job-alternative')).toContainText('Analyste réponse à incident');
  await expect(page.locator('.job-certainty')).not.toHaveText('Certitude : 100 %');
  await page.getByRole('button', { name: /Voir le parcours de Analyste réponse à incident/ }).click();
  await expect(page.getByRole('heading', { name: /Métier proche : Analyste réponse à incident/ })).toBeVisible();
  await expect(page.locator('.job-alternative')).toContainText('Métier principal');
  await expect(page.locator('.job-alternative')).toContainText('Analyste SOC');
  await expect(page.getByRole('heading', { name: /Parcours de Analyste réponse à incident/ })).toBeVisible();
  await expect(page.locator('.stage')).toHaveCount(3);
  await page.screenshot(shots(testInfo, '8-parcours-alternatif'));
  await page.getByRole('button', { name: /Revenir au parcours de Analyste SOC/ }).click();
  await expect(page.getByRole('heading', { name: /Ton métier : Analyste SOC/ })).toBeVisible();
});

test('le parcours cloud alternatif demande la spécialité avant les certifs', async ({ page }) => {
  await page.goto(MIXED_DEVOPS_LINK);
  await expect(page.locator('.job-alternative')).toContainText('Ingénieur·e cloud');
  await page.getByRole('button', { name: /Voir le parcours de Ingénieur·e cloud/ }).click();
  await expect(page.getByText('Sur quel cloud veux-tu travailler ?')).toBeVisible();
  await page.getByRole('button', { name: /Microsoft Azure/ }).click();
  await expect(page.locator('.stage')).toHaveCount(3);
  await expect(page.getByText('Microsoft AZ-104 (Azure Administrator)')).toBeVisible();
});

test('un lien avec « Je ne sais pas » rejoue le résultat', async ({ page }) => {
  await page.goto(SKIP_LINK);
  await expect(page.getByRole('heading', { name: /Ton métier/ })).toBeVisible();
  await expect(page.locator('.stage')).toHaveCount(3);
});

test('« Je ne sais pas » n’empêche ni le retour arrière ni la suite du quiz', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'C’est parti' }).click();
  await page.getByRole('button', { name: /Je ne sais pas/ }).click();
  await expect(page.locator('.progress-text')).toHaveText('Question 2');
  await page.getByRole('button', { name: 'Question précédente' }).click();
  await expect(page.locator('.progress-text')).toHaveText('Question 1');
  await page.getByRole('button', { name: /Je ne sais pas/ }).click();
  await expect(page.locator('.progress-text')).toHaveText('Question 2');
  await expect(page.getByText(/Certitude : \d+ %/)).toBeVisible();
});

test('quiz complet au clavier', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'C’est parti' }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('2');
  await expect(page.locator('.progress-text')).toHaveText('Question 2');
  await page.keyboard.press('Backspace');
  await expect(page.locator('.progress-text')).toHaveText('Question 1');
  for (let i = 0; i < 25 && !(await page.locator('.result').isVisible()); i += 1) await page.keyboard.press('2');
  await expect(page.locator('.stage')).toHaveCount(3);

  // Le focus suit l'écran : Tab depuis la question atteint la première réponse, Entrée la choisit
  await page.getByRole('button', { name: /Recommencer/ }).click();
  await expect(page.getByRole('heading', { level: 2 })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.answer').first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.progress-text')).toHaveText('Question 2');
});

test('le bouton Copier le lien copie l’URL du résultat', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(CLOUD_LINK);
  await page.getByRole('button', { name: /Copier le lien/ }).click();
  await expect(page.getByRole('button', { name: /Lien copié/ })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(CLOUD_LINK.slice(1));
});

test('un lien partagé rejoue le résultat, un lien invalide, incomplet ou ancien renvoie à l’accueil', async ({ page }) => {
  await page.goto(CLOUD_LINK);
  await expect(page.locator('.stage')).toHaveCount(3);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Ingénieur·e cloud/ })).toBeVisible();

  for (const bad of ['/#r=999', '/#r=004012022033042051063070', `/${CLOUD_LINK.slice(1, -3)}`]) {
    await page.goto('/');
    await page.goto(bad);
    await expect(page.getByRole('heading', { name: 'Certinder' })).toBeVisible();
  }
});

test('sur ordinateur, le résultat est sur deux colonnes', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.goto(CLOUD_LINK);
  const profile = await page.locator('.result-profile').boundingBox();
  const picks = await page.locator('.result-picks').boundingBox();
  expect(picks.x).toBeGreaterThan(profile.x + profile.width - 1);
  expect(picks.width).toBeGreaterThan(500);
});

test('un rechargement en cours de quiz restaure la question en cours', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'C’est parti' }).click();
  await page.locator('.answer').first().click();
  await page.locator('.answer').nth(1).click();
  await expect(page.locator('.progress-text')).toHaveText('Question 3');
  const heading = await page.getByRole('heading', { level: 2 }).textContent();
  await page.reload();
  await expect(page.locator('.question')).toBeVisible();
  await expect(page.locator('.progress-text')).toHaveText('Question 3');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(heading);
  expect(errors).toEqual([]);
});

test('un rechargement après « Je ne sais pas » restaure la question suivante', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'C’est parti' }).click();
  await page.getByRole('button', { name: /Je ne sais pas/ }).click();
  await expect(page.locator('.progress-text')).toHaveText('Question 2');
  const heading = await page.getByRole('heading', { level: 2 }).textContent();
  await page.reload();
  await expect(page.locator('.question')).toBeVisible();
  await expect(page.locator('.progress-text')).toHaveText('Question 2');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(heading);
  await expect(page.getByText(/Certitude : \d+ %/)).toBeVisible();
});

test('un sessionStorage corrompu renvoie à l’accueil sans planter', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(() => sessionStorage.setItem('certinder-quiz', '{pas du json'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Certinder' })).toBeVisible();
  await page.getByRole('button', { name: 'C’est parti' }).click();
  await expect(page.locator('.progress-text')).toHaveText('Question 1');
  expect(errors).toEqual([]);
});

test('le bouton Précédent du navigateur recule d’une question pendant le quiz', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'C’est parti' }).click();
  await expect(page.locator('.progress-text')).toHaveText('Question 1');
  const first = await page.getByRole('heading', { level: 2 }).textContent();
  await page.locator('.answer').first().click();
  await expect(page.locator('.progress-text')).toHaveText('Question 2');
  const second = await page.getByRole('heading', { level: 2 }).textContent();
  await page.locator('.answer').nth(1).click();
  await expect(page.locator('.progress-text')).toHaveText('Question 3');

  await page.goBack();
  await expect(page.locator('.progress-text')).toHaveText('Question 2');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(second);
  await page.goBack();
  await expect(page.locator('.progress-text')).toHaveText('Question 1');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(first);
});

test('depuis le résultat, Précédent revient à la dernière question', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'C’est parti' }).click();
  let lastHeading = '';
  let lastProgress = '';
  while (!(await page.locator('.result').isVisible())) {
    lastHeading = await page.getByRole('heading', { level: 2 }).textContent();
    lastProgress = await page.locator('.progress-text').textContent();
    await page.locator('.answer').first().click();
    await page.waitForFunction(() => document.querySelector('.result, .question'));
  }
  await expect(page.locator('.result')).toBeVisible();
  await page.goBack();
  await expect(page.locator('.question')).toBeVisible();
  await expect(page.locator('.progress-text')).toHaveText(lastProgress);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(lastHeading);
  await page.locator('.answer').first().click();
  await expect(page.locator('.result')).toBeVisible();
  await expect(page).toHaveURL(/#r=[0-9a-z]+$/);
});

test('revenir à l’accueil ou recommencer efface la progression sauvegardée', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'C’est parti' }).click();
  await page.locator('.answer').first().click();
  await expect(page.locator('.progress-text')).toHaveText('Question 2');
  await page.getByRole('button', { name: 'Question précédente' }).click();
  await expect(page.locator('.progress-text')).toHaveText('Question 1');
  await page.getByRole('button', { name: 'Question précédente' }).click();
  await expect(page.getByRole('heading', { name: 'Certinder' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Certinder' })).toBeVisible();

  await page.getByRole('button', { name: 'C’est parti' }).click();
  await answerUntilResult(page);
  await page.getByRole('button', { name: /Recommencer/ }).click();
  await expect(page.locator('.progress-text')).toHaveText('Question 1');
  await page.reload();
  await expect(page.locator('.progress-text')).toHaveText('Question 1');
});
