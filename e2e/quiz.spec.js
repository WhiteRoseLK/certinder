import { expect, test } from '@playwright/test';

const shots = (testInfo, name) => ({ path: `test-results/screens/${testInfo.project.name}-${name}.png`, fullPage: true });
// Lien d'un résultat cloud : construit à partir des réponses, rejoué tel quel
const CLOUD_LINK = '/#r=004012022033042051063070';

async function answerUntilResult(page, pick = () => 0) {
  let count = 0;
  while (!(await page.locator('.result').isVisible())) {
    await page.locator('.answer').nth(pick(count)).click();
    count += 1;
    await page.waitForFunction(() => document.querySelector('.result, .question'));
    if (count > 30) throw new Error('Le quiz ne s’arrête pas');
  }
  return count;
}

test('quiz adaptatif complet à la souris, résultat et partage', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Certinder' })).toBeVisible();
  await page.screenshot(shots(testInfo, '1-accueil'));
  await page.getByRole('button', { name: 'C’est parti' }).click();

  await expect(page.locator('.progress-text')).toHaveText('Question 1');
  await expect(page.getByText(/Échauffement/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Voir mon résultat maintenant' })).toHaveCount(0);
  await page.screenshot(shots(testInfo, '2-question'));

  // Retour arrière
  await page.locator('.answer').first().click();
  await expect(page.locator('.progress-text')).toHaveText('Question 2');
  await page.getByRole('button', { name: 'Question précédente' }).click();
  await expect(page.locator('.progress-text')).toHaveText('Question 1');

  // Phase générale (8 questions), puis questions adaptées
  for (let i = 0; i < 8; i += 1) await page.locator('.answer').first().click();
  await expect(page.locator('.progress-text')).toHaveText('Question 9');
  await expect(page.getByText(/Netteté du match/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Voir mon résultat maintenant' })).toBeVisible();
  await page.screenshot(shots(testInfo, '3-question-adaptative'));

  const total = 8 + (await answerUntilResult(page));
  expect(total).toBeGreaterThanOrEqual(15);
  expect(total).toBeLessThanOrEqual(30);
  await expect(page.getByText(`Après ${total} questions`)).toBeVisible();
  await expect(page.getByRole('heading', { name: /Ton profil/ })).toBeVisible();
  await expect(page.locator('.cert-card')).toHaveCount(3);
  await expect(page.locator('svg.radar')).toBeVisible();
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
  expect(await page.evaluate(() => window.cardTexts)).toContain('Prix indicatifs, à vérifier sur les sites officiels');
  await download.saveAs(`test-results/screens/${testInfo.project.name}-5-carte.png`);
  expect(errors).toEqual([]);
});

test('le bouton « Voir mon résultat maintenant » arrête le quiz', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'C’est parti' }).click();
  for (let i = 0; i < 9; i += 1) await page.locator('.answer').nth(1).click();
  await page.getByRole('button', { name: 'Voir mon résultat maintenant' }).click();
  await expect(page.getByText('Après 9 questions')).toBeVisible();
  await expect(page.locator('.cert-card')).toHaveCount(3);
});

test('quiz complet au clavier', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'C’est parti' }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('2');
  await expect(page.locator('.progress-text')).toHaveText('Question 2');
  await page.keyboard.press('Backspace');
  await expect(page.locator('.progress-text')).toHaveText('Question 1');
  for (let i = 0; i < 30 && !(await page.locator('.result').isVisible()); i += 1) await page.keyboard.press('2');
  await expect(page.locator('.cert-card')).toHaveCount(3);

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

test('un lien partagé rejoue le résultat, un lien invalide, fabriqué ou v0 renvoie à l’accueil', async ({ page }) => {
  await page.goto(CLOUD_LINK);
  await expect(page.locator('.cert-card')).toHaveCount(3);
  const first = await page.locator('.cert-card h3').first().textContent();
  await page.reload();
  await expect(page.locator('.cert-card h3').first()).toHaveText(first);

  for (const bad of ['/#r=999', '/#r=01020304010310', '/#r=012004022033042051063070']) {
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
