# certinder

Quiz fun pour trouver la certification IT faite pour toi : un quiz adaptatif (15 à 30 questions tirées d'une banque de 83, plus longues quand ton profil est flou), un radar de ton profil et ton top 3 des certifications (prix, difficulté, parcours conseillé). Site statique, sans compte ni backend.

**En ligne : https://whiterose.fr/certinder/** (https://whiteroselk.github.io/certinder/ y redirige)

## Lancer en local

```sh
npm install
npm start          # http://localhost:4173
```

## Vérifier

```sh
npm run lint
npm test           # scoring + validité des données (Vitest)
npx playwright install chromium
npm run test:e2e   # quiz de bout en bout, ordinateur et mobile (Playwright)
```

Les captures des tests e2e sont écrites dans `test-results/screens/`.

## Documentation

- [Données et scoring](docs/data.md) : schéma des certifications et des questions, vérification des prix, recommandation, quiz adaptatif et son calibrage.

`node scripts/simulate.mjs` simule le quiz (longueur, certifs atteignables).

## Déploiement

Chaque push sur `main` publie le site sur GitHub Pages (`.github/workflows/pages.yml`) : seuls `index.html`, `styles.css`, `src/` et `data/` sont mis en ligne.
