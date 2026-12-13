# Données et scoring

## Fichiers

- `data/certs.json` : catalogue des certifications (réutilisable pour un futur catalogue).
- `data/questions.json` : les 14 questions et l'effet de chaque réponse.
- `src/scoring.js` : logique de recommandation, sans DOM (testée dans `tests/scoring.test.js`).

## Schéma d'une certification

| Champ | Sens |
|---|---|
| `id` | identifiant unique, stable |
| `name`, `vendor`, `url` | nom, organisme, page officielle |
| `priceEur` | prix en euros **approximatif**, affiché à titre d'information (il n'influence pas la recommandation) |
| `priceCheck` | `{ verified, checkedAt, source, official }` (voir plus bas) |
| `level` | difficulté de 1 (débutant) à 4 (expert) |
| `prepWeeks` | durée de préparation estimée, en semaines |
| `exam` | `{ format: "qcm" \| "pratique" \| "mixte", hours }` |
| `languages` | langues de l'examen (`en`, `fr`) |
| `axes` | poids de 0 à 1 sur les 8 axes : `offensive`, `defensive`, `cloud`, `network`, `sysadmin`, `dev`, `data`, `governance` |
| `next` | ids des certifications suivantes du parcours conseillé |
| `note` | précision facultative (prérequis, pack formation…) |

## Prix : vérifiés ou indicatifs

- `priceCheck.verified: true` : le prix `official` (devise d'origine) a été lu sur la page `source` de l'organisme à la date `checkedAt`. `priceEur` est alors une conversion approximative (1 USD ≈ 0,90 €, 1 GBP ≈ 1,15 €, hors taxes), arrondie à 5 €.
- `priceCheck.verified: false` : ordre de grandeur non vérifié (page officielle sans prix lisible, prix dépendant du pays, total d'abonnement calculé sur une durée supposée…). `checkedAt`, `source` et `official` valent `null`, et le site affiche « indicatif, non vérifié ». Un test empêche qu'un prix non vérifié porte une date ou une source.

Pour vérifier un prix : ouvre la page officielle, renseigne `official`, `source`, `checkedAt` (AAAA-MM-JJ), passe `verified` à `true` et recalcule `priceEur`.

## Scoring

1. **Profil** : chaque réponse ajoute des points sur les axes ; le total est ramené sur 100 (axe le plus fort = 100). Le niveau (1 à 4) est la moyenne arrondie des deux questions de niveau. Les dernières questions fixent les contraintes : temps de prépa, langue (`fr` obligatoire ou non), format préféré.
2. **Score d'une certif** = similarité cosinus entre le profil et les axes de la certif, × un facteur de niveau (-30 % par niveau au-dessus du tien, -10 % par niveau en dessous), × 0,85 si le format ne correspond pas (`mixte` convient à tous).
3. **Filtres durs** : temps, langue. Tant qu'il n'y a pas 3 certifs avec un score ≥ 0,5, on relâche le temps, puis la langue, et le résultat le dit. Le budget n'entre pas en compte : le prix est seulement affiché.
4. **Résultat** : axes dominants (ceux à au moins 60 % de l'axe principal, 3 maximum), top 3 avec raisons et parcours (chaîne des `next`, 3 étapes maximum).

Le lien de partage `#r=<14 chiffres>` encode l'index de chaque réponse ; le résultat est recalculé dans le navigateur.
