# certinder

Quiz fun pour trouver la certification IT faite pour toi : 14 questions, un radar de ton profil et ton top 3 des certifications (prix, difficulté, parcours conseillé). Site statique, sans compte ni backend.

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

- [Données et scoring](docs/data.md) : schéma des certifications, vérification des prix, logique de recommandation.
