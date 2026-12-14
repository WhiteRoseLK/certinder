# Données et scoring

## Fichiers

- `data/certs.json` : catalogue des certifications (réutilisable pour un futur catalogue).
- `data/questions.json` : la banque de questions et l'effet de chaque réponse.
- `src/scoring.js` : logique de recommandation, sans DOM (testée dans `tests/scoring.test.js`).
- `src/adaptive.js` : choix de la question suivante et règle d'arrêt (testés dans `tests/adaptive.test.js`).
- `scripts/simulate.mjs` : simulation du quiz (`node scripts/simulate.mjs`).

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

## Banque de questions

Chaque question a un `id` stable, une `phase` (`general` ou `specific`), un `domain` (un des 8 axes, `axes`, `level` ou `constraint`), un `text` et des `answers`. Chaque réponse a un `label`, un `emoji` et des `effects` :

| Effet | Sens |
|---|---|
| `axes` | points ajoutés sur les axes |
| `certs` | bonus d'affinité par id de certif (ex. « J'en rêve : simuler un vrai groupe d'attaquants » → `crto`) |
| `level` | niveau de 1 à 4 (moyenne de toutes les réponses qui en donnent un) |
| `maxWeeks`, `lang`, `format` | contraintes : temps de prépa, examen en français obligatoire ou non, format préféré |

Les questions générales sont en tête du fichier, dans l'ordre où elles sont posées. Les tests imposent 80 à 100 questions, 6 à 8 générales, au plus 10 réponses par question, des axes et des certifs qui existent, et au moins une réponse qui désigne chaque certif.

## Scoring

1. **Profil** : chaque réponse ajoute des points sur les axes ; le total est ramené sur 100 (axe le plus fort = 100). Le niveau est la moyenne arrondie des réponses qui en donnent un. Les bonus `certs` s'additionnent par certif.
2. **Adéquation d'une certif** (0 à 1) = similarité cosinus entre le profil et les axes de la certif, × un facteur de niveau (-30 % par niveau au-dessus du tien, -10 % par niveau en dessous), × 0,85 si le format ne correspond pas (`mixte` convient à tous).
3. **Score** = adéquation × (1 + 0,6 × affinité) / 1,6, où l'affinité est le bonus cumulé de la certif rapporté au plafond de 0,6.
4. **Filtres durs** : temps, langue. Tant qu'il n'y a pas 3 certifs avec une adéquation ≥ 0,5, on relâche le temps, puis la langue, et le résultat le dit. Le budget n'entre pas en compte : le prix est seulement affiché.
5. **Résultat** : axes dominants (ceux à au moins 60 % de l'axe principal, 3 maximum), top 3 avec raisons et parcours (chaîne des `next`, 3 étapes maximum).

## Quiz adaptatif

1. Les questions générales sont posées d'abord, dans l'ordre.
2. À la fin de la phase générale, chaque domaine dont l'axe est sous **25/100** est écarté une fois pour toutes : ses questions ne sont jamais posées, même si l'axe remonte ensuite. Les questions `constraint` (format d'examen) restent posables.
3. **Question suivante** : parmi les questions éligibles, celle dont les réponses changeraient le plus les écarts entre les 6 certifs de tête. Pour chaque réponse possible, on recalcule leurs scores (centrés sur leur moyenne) ; l'utilité est la variance de ces scores d'une réponse à l'autre. Égalité départagée par l'ordre de la banque, donc le quiz est déterministe.
4. **Arrêt** : dès 15 questions si le top 3 est net, c'est-à-dire si deux conditions sont réunies. L'écart de score entre la 3e et la 4e certif doit atteindre **0,06**. Le top 3 doit aussi être resté le même avant chacune des **3 dernières réponses**. Sinon, le quiz s'arrête à **30 questions**, ou plus tôt s'il ne reste aucune question utile. Un profil clair finit vite ; un profil flou continue tant que ses réponses font encore bouger le top 3. Le bouton « Voir mon résultat maintenant » est proposé dès la fin de la phase générale.
5. La jauge affiche l'avancée de l'échauffement, puis la netteté du top 3 (écart / 0,06). Elle plafonne à 95 % tant que le quiz ne peut pas s'arrêter (moins de 15 questions ou top 3 encore instable).

### Calibrage (simulation)

`node scripts/simulate.mjs`, graines fixes, banque de 83 questions et 66 certifs :

| Population | Longueur du quiz |
|---|---|
| 200 profils aléatoires (réponses au hasard, donc incohérents) | min 15, médiane 20, p90 30, max 30 ; 55 arrêts au maximum |
| 66 profils cohérents (un joueur qui vise chaque certif) | min 15, médiane 19, max 30 |
| 8 profils très clairs (toujours la réponse la plus forte sur un même axe) | 15 à 20, moyenne 17,6 |

L'ancien critère (écart de 0,04 seul, maximum 25) arrêtait presque tous les quiz à 15 questions (médiane 15). Le propriétaire a demandé un arrêt plus exigeant, sans relever le minimum.

Réglages essayés sur 200 profils aléatoires, en notant l'écart demandé, le nombre de réponses sans changement du top 3, puis le maximum :

| Réglage | Médiane | Arrêts au maximum |
|---|---|---|
| 0,04 / 2 / 30 | 16 | 19 |
| 0,04 / 3 / 30 | 18 | 26 |
| 0,06 / 2 / 30 | 18 | 50 |
| **0,06 / 3 / 30** | **20** | **55** |
| 0,06 / 4 / 30 | 21 | 61 |
| 0,08 / 4 / 35 | 24 | 64 |

Le réglage retenu, 0,06 / 3 / 30, fait durer les profils flous (médiane 20) sans allonger les profils clairs (15 à 20). Les arrêts au maximum concernent surtout des profils aléatoires, donc incohérents.

Avec moins de 15 questions, on peut toujours voir son résultat via le bouton dédié.

**Chaque certif peut sortir n°1** : pour chaque certif, un joueur glouton répond ce qui la sert le mieux (puis, s'il le faut, avec une part de hasard à graine fixe). Les 66 certifs finissent en tête (`tests/adaptive.test.js`).

## Lien de partage

`#r=` suivi, pour chaque réponse, de la position de la question dans la banque en base 36 sur 2 caractères puis de l'index de la réponse (1 chiffre). Le résultat est recalculé dans le navigateur. Le lien n'est accepté que s'il correspond à une partie que le quiz a pu produire : chaque question est celle qu'il aurait posée à ce moment, et la partie compte au moins la phase générale. Un lien invalide ou fabriqué, ou un ancien lien de la v0, renvoie à l'accueil. Conséquence : modifier la banque de questions ou les seuils du quiz invalide les liens déjà partagés.
