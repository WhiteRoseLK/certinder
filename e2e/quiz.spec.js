import { expect, test } from '@playwright/test';

const shots = (testInfo, name) => ({ path: `test-results/screens/${testInfo.project.name}-${name}.png`, fullPage: true });

test('quiz complet à la souris, résultat et partage', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Certinder' })).toBeVisible();
  await page.screenshot(shots(testInfo, '1-accueil'));
  await page.getByRole('button', { name: 'C’est parti' }).click();

  for (let i = 1; i <= 14; i += 1) {
    await expect(page.locator('.progress-text')).toHaveText(`${i} / 14`);
    if (i === 1) await page.screenshot(shots(testInfo, '2-question'));
    if (i === 8) expect((await page.locator('.progress-bar').boundingBox()).width).toBeGreaterThan(0);
    // Retour arrière une fois pour vérifier la navigation
    if (i === 3) {
      await page.getByRole('button', { name: 'Question précédente' }).click();
      await expect(page.locator('.progress-text')).toHaveText('2 / 14');
      await page.locator('.answer').first().click();
    }
    await page.locator('.answer').first().click();
  }

  await expect(page.getByText('It’s a match !')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Ton profil/ })).toBeVisible();
  await expect(page.locator('.cert-card')).toHaveCount(3);
  await expect(page.locator('svg.radar')).toBeVisible();
  await expect(page).toHaveURL(/#r=\d{14}$/);
  await page.screenshot(shots(testInfo, '3-resultat'));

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
  await download.saveAs(`test-results/screens/${testInfo.project.name}-4-carte.png`);
  expect(errors).toEqual([]);
});

test('quiz complet au clavier', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'C’est parti' }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('2');
  await expect(page.locator('.progress-text')).toHaveText('2 / 14');
  await page.keyboard.press('Backspace');
  await expect(page.locator('.progress-text')).toHaveText('1 / 14');
  for (let i = 0; i < 14; i += 1) await page.keyboard.press('2');
  await expect(page.locator('.cert-card')).toHaveCount(3);

  // Le focus suit l'écran : Tab depuis la question atteint la première réponse, Entrée la choisit
  await page.getByRole('button', { name: /Recommencer/ }).click();
  await expect(page.getByRole('heading', { level: 2 })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.answer').first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.progress-text')).toHaveText('2 / 14');
});

test('le bouton Copier le lien copie l’URL du résultat', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/#r=01020304010310');
  await page.getByRole('button', { name: /Copier le lien/ }).click();
  await expect(page.getByRole('button', { name: /Lien copié/ })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/#r=01020304010310$/);
});

test('un lien partagé rejoue le résultat, un lien invalide renvoie à l’accueil', async ({ page }) => {
  await page.goto('/#r=01020304010310');
  await expect(page.locator('.cert-card')).toHaveCount(3);
  const first = await page.locator('.cert-card h3').first().textContent();
  await page.reload();
  await expect(page.locator('.cert-card h3').first()).toHaveText(first);

  await page.goto('/#r=999');
  await expect(page.getByRole('heading', { name: 'Certinder' })).toBeVisible();
});

test('sur ordinateur, le résultat est sur deux colonnes', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.goto('/#r=01020304010310');
  const profile = await page.locator('.result-profile').boundingBox();
  const picks = await page.locator('.result-picks').boundingBox();
  expect(picks.x).toBeGreaterThan(profile.x + profile.width - 1);
  expect(picks.width).toBeGreaterThan(500);
});
