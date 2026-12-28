# Données et recommandation

Le quiz commence par chercher le **métier** visé. Il recommande ensuite le **parcours de certifications** de ce métier, de débutant à expert.

## Fichiers

- `data/jobs.json` : les métiers et leur parcours de certifications.
- `data/questions.json` : la banque de questions.
- `data/certs.json` : le catalogue des certifications (prix, examen, langues).
- `src/adaptive.js` : le quiz adaptatif, c'est-à-dire la probabilité de chaque métier, le choix de la question suivante et la règle d'arrêt (`tests/adaptive.test.js`).
- `src/paths.js` : le parcours d'un métier selon la spécialité choisie (`tests/paths.test.js`).
- `src/link.js` : le lien de partage (`tests/link.test.js`).
- `scripts/simulate.mjs` : la simulation du quiz (`node scripts/simulate.mjs`).
- `scripts/check-links.mjs` : vérification réseau des URLs du catalogue (`npm run check:links`).
- `tests/simulate.js` : fonctions de simulation partagées par le script et les tests.
- `tests/helpers.js` : chargement des données JSON pour Node (script et tests).

## Métiers et référentiels

La liste des métiers s'appuie sur trois référentiels :

- [ECSF](https://www.enisa.europa.eu/topics/skills-and-competences/skills-development/european-cybersecurity-skills-framework-ecsf) (European Cybersecurity Skills Framework, ENISA, 2022) : ses 12 profils de la cybersécurité ;
- [Panorama des métiers de la cybersécurité](https://cyber.gouv.fr/publications/panorama-des-metiers-de-la-cybersecurite-0) (ANSSI, édition 2020) ;
- [Nomenclature des profils métiers du SI](https://www.cigref.fr/nomenclature-des-profils-metiers-du-si-version-2022) (Cigref, version 2022) : les métiers de l'informatique en général.

Chaque métier cite ses fiches de référence (champ `refs`). Un métier n'est retenu que s'il remplit deux conditions : des questions concrètes doivent le distinguer des autres, et il doit avoir un parcours de certifications crédible. D'où ces choix :

| Référentiel | Profil | Dans Certinder |
|---|---|---|
| ECSF | Penetration Tester | Pentester |
| ECSF | Cyber Incident Responder, Digital Forensics Investigator | Analyste réponse à incident et forensic (la détection au quotidien relève de l'Analyste SOC, fiche ANSSI « Opérateur analyste SOC ») |
| ECSF | Cybersecurity Implementer | Ingénieur·e sécurité ; Ingénieur·e IAM et Ingénieur·e cybersécurité industrielle (OT) en sont des spécialisations (fiche ANSSI « Spécialiste sécurité d'un domaine technique ») |
| ECSF | Cybersecurity Architect | Architecte sécurité |
| ECSF | Chief Information Security Officer | RSSI |
| ECSF | Cybersecurity Risk Manager, Cyber Legal, Policy and Compliance Officer | Consultant·e GRC (risques et conformité) |
| ECSF | Cybersecurity Auditor | Auditeur·rice sécurité |
| ECSF | Cyber Threat Intelligence Specialist | Non retenu à part : trop proche du SOC et de la réponse à incident pour être distingué de façon fiable, et sans parcours de certifications en trois étapes |
| ECSF | Cybersecurity Educator, Cybersecurity Researcher | Non retenus : métiers sans parcours de certifications propre |
| Cigref | Technicien support, Administrateur systèmes, Administrateur réseaux, Administrateur de bases de données, Expert cloud, Architecte, Ingénieur de production (DevOps), Développeur, Ingénieur tests et validation, Data analyst, Data engineer, Data scientist, Chef de projet SI | Un métier chacun |

## Schéma d'un métier (`data/jobs.json`)

| Champ | Sens |
|---|---|
| `id` | identifiant unique et stable |
| `name`, `of` | nom affiché, et forme « de … » utilisée dans la question sur l'expérience (« d'analyste SOC ») |
| `family` | `it` ou `cyber`. Champ **réservé** : il classe le métier, mais le quiz et l'interface ne l'affichent pas et ne s'en servent pas. |
| `summary` | une phrase sur le quotidien du métier |
| `refs` | fiches des référentiels (`ANSSI : …`, `ECSF : …`, `Cigref : …`) |
| `specialty` | facultatif : id de la question de spécialité à poser pour ce métier (ex. `spe-cloud`) |
| `track` | le parcours : liste de `{ cert, stage, why, specialty? }` |

Dans `track`, `stage` vaut `debutant`, `confirme` ou `expert`, et `why` justifie la certification par le métier. Une entrée qui porte une `specialty` (ex. `azure`) n'est montrée qu'aux joueurs qui l'ont choisie. Les tests imposent pour chaque métier, et pour chaque spécialité possible, de 1 à 4 certifications par étape. Chaque certification du catalogue doit aussi apparaître dans au moins un parcours.

## Banque de questions (`data/questions.json`)

Il existe trois sortes de questions (`kind`) :

- `job` : les questions métier. Elles portent sur des tâches, des livrables, des outils ou des situations concrètes. Chaque réponse a un `label`, un `emoji` et `jobs`, la liste des **1 à 3 métiers** pour lesquels cette réponse est typique. Un `hint` facultatif explique en une phrase le jargon (BloodHound, OSPF/BGP, Sigma/KQL, IEC 62443, PCI DSS, etc.). Aucune réponse fourre-tout (« peu importe », « un peu de tout ») dans la banque. Il y a de 4 à 9 réponses par question, et chaque métier est cité dans au moins 8 questions. L'interface ajoute une réponse neutre « Je ne sais pas » : elle n'altère aucune probabilité et passe à la question suivante. La banque compte **43 questions métier**.
- `maxChoices` : facultatif, uniquement sur une question `job`. Absent ou `1` : choix unique, un clic passe à la suite. `2` : choix multiple d'affinité, **jusqu'à 2 réponses**. On peut en cocher 1 ou 2, en désélectionner, puis valider avec « Continuer ». Les scénarios d'action (« Que fais-tu ? »), les 3 questions `specialty` et la question `experience` (`kind: "level"`) restent en choix unique.
- `specialty` : choix qui change les certifications, posé seulement si le métier trouvé en a un : fournisseur cloud (AWS, Azure, Google Cloud) pour l'ingénieur·e cloud et l'ingénieur·e sécurité ; cloud ou variante sur site / généraliste pour l'architecte SI ; pentest web ou interne. Chaque réponse porte une `specialty`.
- `level` : la question sur l'expérience. Son texte contient `{metier}`, remplacé par le métier trouvé (« Où en es-tu dans le métier de pentester ? »). Chaque réponse porte un `stage` : l'étape où commence le parcours.

## Quiz adaptatif

1. **Probabilité des métiers.** Au départ, tous les métiers sont équiprobables. Après chaque réponse, la probabilité de chaque métier est mise à jour (règle de Bayes). Pour une question qui cite un métier, les réponses qui le citent se partagent 85 % de vraisemblance et les autres 15 % (`NOISE`). Un vrai pentester peut donc donner une réponse hors profil sans être écarté. Une question qui ne cite pas un métier ne change rien pour lui. Sur un `maxChoices: 2`, **1 choix garde le poids plein** de la question ; **2 choix partagent ce poids** : la vraisemblance est la moyenne des deux réponses, renormalisée sur l'ensemble des paires, pour ne pas compter la question deux fois.
2. **Question suivante** : parmi les questions métier pas encore posées, celle qui apporte le plus d'information, c'est-à-dire qui fait le plus baisser, en moyenne, l'entropie de la distribution des métiers. Une égalité est départagée par l'ordre de la banque, donc le quiz est déterministe.
3. **Arrêt de la recherche du métier.** Elle s'arrête après au moins 13 questions métier, dès que le métier n°1 atteint 90 % de probabilité. Elle s'arrête au plus tard à 20 questions métier, ou plus tôt s'il n'en reste plus. À partir de 6 questions métier, le bouton « Passer aux dernières questions » permet d'abréger.
4. **Dernières questions** : la spécialité, si le métier trouvé en a une, puis l'expérience.
5. **Résultat** : le métier n°1 et sa certitude. Un 2e métier au-dessus de 15 % est affiché comme alternative proche. Un profil mixte (réponses partagées entre deux métiers voisins) affiche aussi l'autre métier dès que son taux de réponses typiques reste élevé et proche de celui du n°1, même si le posterior bayésien est trop tranché. Dans ce cas, la certitude affichée suit ce partage des réponses, et le parcours du métier alternatif se consulte depuis l'écran résultat. Sous 50 % de certitude (`UNSURE`) sans alternative, le résultat invite à refaire le quiz. Vient ensuite le parcours en trois étapes, filtré par la spécialité ; l'étape qui correspond à l'expérience est marquée « Commence ici ». Le prix est affiché mais n'entre jamais dans le calcul, et il n'y a ni contrainte de temps, ni de format, ni de langue.
6. La jauge affiche la probabilité réelle du métier n°1. Elle n'est plus divisée par 0,9 ni plafonnée à 95 % pendant la recherche.

### Calibrage (simulation)

`node scripts/simulate.mjs`, graines fixes, 23 métiers, 43 questions métier. Un joueur « cohérent » vise un métier : il choisit une réponse qui le cite quand il y en a une, sinon une réponse au hasard. Sur une question `maxChoices: 2`, il peut cocher 2 réponses de son métier. Un joueur « bruité » fait de même, mais répond au hasard une fois sur cinq. Un profil mixte, sur un multi-choix qui cite ses deux métiers, coche une réponse de chaque côté.

| Population | Métier retrouvé | Longueur totale du quiz |
|---|---|---|
| 1 150 joueurs cohérents (50 par métier) | 100 % en n°1 | min 14, médiane 14, p90 15, max 15 |
| 1 150 joueurs bruités (20 % de hasard) | 99,5 % en n°1, 99,9 % dans le top 2 | min 14, médiane 14, p90 15, max 22 |
| 200 joueurs au hasard (profils incohérents) | sans objet ; alternative affichée dans 47,0 % des cas | min 14, médiane 21, p90 22, max 22 |
| 150 profils mixtes (SOC / réponse à incident, Cloud / DevOps, GRC / auditeur) | paire n°1 + alternative dans 95,3 % des cas ; alternative affichée dans 95,3 % | min 14, médiane 14, p90 16, max 17 |

Avant cet élargissement (33 questions métier, choix unique, minimum 12) : cohérents 100 %, bruités 99,3 % en n°1 et 99,8 % dans le top 2, profils mixtes 74,7 % de paires retrouvées. Le minimum de 13 questions métier conserve la précision des cohérents et améliore les bruités et les mixtes, avec une question de plus. Les profils flous continuent jusqu'au maximum : c'est voulu, leurs réponses ne désignent aucun métier.

## Schéma d'une certification (`data/certs.json`)

| Champ | Sens |
|---|---|
| `id` | identifiant unique, stable |
| `name`, `vendor`, `url` | nom, organisme, page officielle |
| `priceEur` | prix en euros **approximatif**, affiché à titre d'information (il n'influence pas la recommandation) |
| `priceCheck` | `{ verified, checkedAt, source, official }` (voir plus bas) |
| `level` | difficulté de 1 (débutant) à 4 (expert), affichée en piments |
| `prepWeeks` | durée de préparation estimée, en semaines |
| `exam` | `{ format: "qcm" \| "pratique" \| "mixte", hours }`. `format` est affiché sur la fiche. `hours` est la durée de l'examen en heures (`0` s'il n'y a pas d'épreuve chronométrée, par exemple un badge ou un certificat Coursera). Champ **réservé** : il n'est ni affiché ni utilisé par le quiz. |
| `languages` | langues de l'examen (`en`, `fr`) |
| `note` | précision facultative (prérequis, pack formation…) |

## Prix : vérifiés ou indicatifs

- `priceCheck.verified: true` : le prix `official` (devise d'origine) a été lu sur la page `source` de l'organisme à la date `checkedAt`. `priceEur` est alors une conversion approximative (1 USD ≈ 0,90 €, 1 GBP ≈ 1,15 €, hors taxes), arrondie à 5 €.
- `priceCheck.verified: false` : ordre de grandeur non vérifié (page officielle sans prix lisible, prix dépendant du pays, total d'abonnement calculé sur une durée supposée…). `checkedAt`, `source` et `official` valent `null`, et le site affiche « indicatif, non vérifié ». Un test empêche qu'un prix non vérifié porte une date ou une source.

Pour vérifier un prix : ouvre la page officielle, renseigne `official`, `source`, `checkedAt` (AAAA-MM-JJ), passe `verified` à `true` et recalcule `priceEur`. Si le tarif officiel est déjà en euros, `priceEur` est ce montant arrondi à 5 €.

## Vérification des liens

`npm run check:links` lit `data/certs.json` et interroge chaque URL unique (`url` et `priceCheck.source`). Le script suit les redirections et classe le résultat :

- **ok** : 2xx ou 3xx ;
- **avertissement** : 403 ou 429 (souvent un anti-bot) et timeout — le lien n’est pas considéré comme mort ;
- **échec** : 404, 410, 5xx, autre 4xx, ou erreur réseau hors timeout. Le script sort alors avec le code 1.

Ce contrôle a besoin du réseau et n’est pas lancé dans `.github/workflows/ci.yml`, pour ne pas faire échouer la CI hors-ligne ou sur un blocage anti-bot. Lance-le en local après une mise à jour du catalogue.

Certifications ajoutées avec les métiers (le 15/12/2026) :

- **Prix vérifiés** :
  - GCFA, GICSP, GRID : 999 USD la tentative, d'après la grille GIAC. GCIH et GPEN suivent la même grille et sont passés en vérifié.
  - TOGAF EA Foundation : 405 USD, d'après la grille de The Open Group.
  - ISA/IEC 62443 Fundamentals Specialist : à partir de 2 268 USD pour la formation IC32, qui est obligatoire.
- **Prix indicatifs** :
  - SC-300 et DP-300 : prix Microsoft selon le pays.
  - Oracle 1Z0-071 et OCP : page officielle inaccessible sans compte.
  - ISTQB CTFL, CTAL-TA, CTAL-TAE : prix fixé par chaque centre d'examen.

Vérification du 28/12/2026 (issue #1) :

- **Prix vérifiés** : CompTIA (tarif US du store officiel), INE eJPT/eCPPT, HTB CPTS, CRTO, CEH, ISC2 CC et CISSP (tarif EMEA), PECB ISO 27001 Lead Implementer et Lead Auditor, ITIL 4 Foundation et PRINCE2 Foundation (packs PeopleCert), Terraform Associate, CCNP Enterprise, LPIC-1 (tarif EUR), PCEP, PCAP, Oracle Java SE / SQL / DBA OCP, GitHub Foundations, Tableau Desktop Specialist.
- **Prix encore indicatifs** :
  - Microsoft SC-900, SC-200, SC-300, AZ-900, AZ-104, AZ-305, AZ-500, AZ-400, DP-900, DP-300, DP-600, DP-700, PL-300, MD-102, AI-300 : la page d'examen indique un prix selon le pays, sans montant lisible.
  - Red Hat RHCSA et RHCE : le guide officiel donne 500 USD comme tarif liste, mais précise que le prix dépend de la région ; la page d'examen n'affiche pas de montant.
  - PMP : le handbook PMI indique que les frais varient selon l'adhésion et la région ; la page publique n'affiche pas de tarif.
  - ISTQB CTFL, CTAL-TA, CTAL-TAE : l'ISTQB ne publie pas de prix mondial ; en France le tarif se demande au centre d'examen.
  - Google Data Analytics, Google Cybersecurity et Google Advanced Data Analytics : total d'abonnement Coursera estimé sur une durée supposée.
  - ITIL 4 CDS et PRINCE2 Practitioner : PeopleCert vend des packs dont le prix dépend du pays.

Certifications ajoutées pour affiner les parcours (le 28/12/2026) :

- **Prix vérifiés** :
  - Google Professional Cloud Security Engineer et Professional Machine Learning Engineer : 200 USD hors taxes, d'après les pages Google Cloud.
  - TOGAF EA Practitioner (OGEA-102) : 405 USD, même grille que Foundation. ArchiMate 3 Foundation (OGA-031) : 375 USD.
  - PSM II : 250 USD la tentative, d'après Scrum.org.
  - Databricks Machine Learning Associate : 200 USD.
- **Prix indicatifs** :
  - DP-600, MD-102 et AI-300 : prix Microsoft selon le pays. AI-300 remplace DP-100 (Azure Data Scientist), retiré en juin 2026.
  - ITIL 4 CDS et PRINCE2 Practitioner : PeopleCert vend des packs dont le prix dépend du pays.
  - Google Advanced Data Analytics : abonnement Coursera, total estimé sur environ 5 mois.

## Lien de partage

Le lien est `#r=` suivi, pour chaque réponse, de la position de la question dans la banque, en base 36 sur 2 caractères, puis de la réponse. Un choix unique tient sur 1 chiffre. Un `maxChoices: 2` tient sur 2 caractères : les deux index triés, ou l'index suivi de `z` s'il n'y a qu'un choix. Sur une question métier, l'index égal au nombre de réponses encode « Je ne sais pas » (suivi de `z` en multi-choix). Le résultat est recalculé dans le navigateur. Le lien n'est accepté que pour une partie complète que le quiz a pu produire : chaque question doit être celle qu'il aurait posée, avec ou sans le bouton « Passer aux dernières questions ». Sinon, retour à l'accueil. C'est le cas d'un lien invalide, fabriqué ou incomplet, comme d'un lien d'une version précédente. Conséquence : modifier la banque de questions, les métiers ou les seuils du quiz invalide les liens déjà partagés.
