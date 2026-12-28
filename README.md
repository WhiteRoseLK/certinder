# certinder

Quiz pour trouver ton futur métier dans l'informatique ou la cyber, puis les certifications qui comptent pour ce métier. Les questions sont concrètes (tâches, livrables, outils) et s'adaptent à tes réponses : 14 à 22 questions, plus si ton profil est flou. Certaines questions d'affinité acceptent jusqu'à 2 choix. Le résultat donne ton métier, une alternative proche en cas de doute, et un parcours de certifications débutant → confirmé → expert (prix, difficulté, justification). 23 métiers, d'après les référentiels de l'ANSSI, de l'ENISA (ECSF) et du Cigref. Site statique, sans compte ni backend.

**En ligne : https://certinder.whiterose.fr/**

## Lancer en local

```sh
npm install
npm start          # http://localhost:4173
```

## Vérifier

```sh
npm run lint
npm test           # quiz adaptatif, parcours + validité des données (Vitest)
npx playwright install chromium
npm run test:e2e   # quiz de bout en bout, ordinateur et mobile (Playwright)
npm run check:links  # URLs de data/certs.json (réseau ; hors CI)
```

Les captures des tests e2e sont écrites dans `test-results/screens/`.

`npm run check:links` interroge les pages officielles du catalogue. Les 403/429 anti-bot et les timeouts sont des avertissements ; un 404, 410 ou 5xx fait échouer le script. Ce contrôle n’est pas lancé en CI, pour éviter des échecs réseau instables.

## Documentation

- [Données et recommandation](docs/data.md) : métiers et référentiels, schéma des métiers, des questions et des certifications, vérification des prix, quiz adaptatif et son calibrage.

`node scripts/simulate.mjs` simule le quiz (métier retrouvé, longueur du quiz, profils mixtes).

## Déploiement

Chaque push sur `main` publie le site sur GitHub Pages après le lint et les tests unitaires (`.github/workflows/pages.yml`) : le job `build` assemble `index.html`, `styles.css`, `src/`, `data/`, `og-image.png`, `robots.txt` et `sitemap.xml`, avec une empreinte `?v=` sur les assets pour éviter un mélange de caches, puis le job `deploy` publie l’artefact. Un redéploiement manuel est possible depuis l’onglet Actions (`workflow_dispatch`), uniquement depuis `main`. Le domaine personnalisé `certinder.whiterose.fr` se configure dans les réglages GitHub Pages du dépôt.
