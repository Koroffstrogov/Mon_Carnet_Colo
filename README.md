# Mon carnet colo

Application locale pour préparer les carnets de liaison CCAS 2026 : fiches enfants,
santé, séjours, autorisations, trousseau, photos, signatures et export PDF.
La version actuelle est la **version 2** du modèle de données.

## Utiliser l'application

Ouvrir `Mon-carnet-colo.html` par double-clic dans Microsoft Edge ou Google Chrome.
Tout est inclus dans ce fichier : aucun serveur, aucune installation et aucune
connexion Internet ne sont nécessaires. Node.js sert uniquement aux tests.

Le parcours habituel est le suivant :

1. Compléter la fiche de l'enfant et sa santé.
2. Créer un séjour et y associer les enfants concernés.
3. Vérifier les autorisations, le trousseau et les signatures de chaque carnet.
4. Dans « Pages & PDF », choisir les pages, vérifier l'aperçu et télécharger le PDF.

Le [mode d'emploi](Lisez-moi.txt) explique les opérations en détail. Le carnet
intégré comprend la couverture et les pages 9 à 17 du document original, au format
A5. L'export conserve les champs modifiables par défaut ; une option les fige.
Les signatures sont des images incorporées au document. Les justificatifs médicaux
restent à joindre séparément.

## Fichiers du dépôt

| Fichier | Rôle |
| --- | --- |
| `Mon-carnet-colo.html` | Application complète, bibliothèque PDF et ressources intégrées |
| `Lisez-moi.txt` | Mode d'emploi destiné aux utilisateurs |
| `tests/regression.cjs` | Tests automatiques sans dépendance externe |
| `.gitignore` | Exclusion des sauvegardes personnelles, exports et fichiers locaux |

Il n'y a ni compilation, ni gestionnaire de paquets, ni serveur applicatif.
Le fichier HTML distribué est aussi le fichier source de l'application.

## Architecture et repères dans le code

Le HTML contient le style, l'interface et plusieurs blocs JavaScript. La bibliothèque
`pdf-lib`, le PDF vierge, les images d'aperçu et les coordonnées des champs sont
embarqués. La politique CSP interdit les connexions réseau (`connect-src 'none'`).
Les notices de licence de `pdf-lib` sont conservées dans le HTML.

Pour retrouver une partie du fonctionnement, rechercher ces noms dans le fichier :

| Repère | Fonction |
| --- | --- |
| `ASSETS`, `PAGE_NUMBERS` | PDF original, aperçus, champs et pages disponibles |
| `newDatabase`, `makeCarnet`, `associate` | Création de la base et associations enfant/séjour |
| `resolveCarnet`, `valuesFor` | Assemblage des données et correspondance avec les champs PDF |
| `migrateV1`, `validateDatabase`, `validateBackupFields` | Migration et validation des sauvegardes |
| `load`, `save`, `backup`, `restore` | Stockage navigateur et échanges JSON |
| `NAV_GROUPS`, `render`, `formSubject` | Navigation et formulaires |
| `stayDraft`, `saveStay`, `leaveDraft` | Modification explicite des séjours partagés |
| `addMedia`, `collectMedia`, `signatureSnapshot` | Gestion et conservation des images |
| `renderPaper`, `createPDF`, `exportPDF` | Aperçu et génération PDF |

Les blocs de bibliothèque et de ressources contiennent des lignes très longues.
Éviter de les reformater lors d'une modification du code applicatif.

## Règles métier à conserver

La base distingue trois niveaux :

- **Enfant (`children`)** : informations habituelles, santé et photo de référence.
- **Séjour (`stays`)** : nom de la colo et dates, communs aux enfants associés.
- **Carnet (`dossiers`)** : copie personnelle pour un couple enfant/séjour, avec
  autorisations, trousseau, pages, corrections et images. Une seule association
  est autorisée pour chaque couple.

Lorsqu'un carnet est ouvert, les formulaires d'identité et de santé modifient ce
carnet. « Mémoriser pour les prochains départs » met aussi à jour la fiche habituelle
de l'enfant. Les autres carnets déjà créés conservent leurs informations.

Modifier un séjour actualise ses carnets associés après clic sur son bouton
d'enregistrement. Les saisies en attente restent dans `stayDraft` ; la navigation
interne, le rechargement et la fermeture demandent confirmation avant leur abandon.
Cet avertissement ne constitue pas une sauvegarde du brouillon.

Les corrections de l'aperçu sont propres au carnet (`raw`). Le nom et les dates du
séjour sont communs (`SHARED_FIELDS`) et se modifient dans l'éditeur de séjour.

Les carnets conservent leurs photos et signatures, même après modification ou
suppression de l'entrée correspondante dans la fiche ou le gestionnaire. Les images
sont centralisées dans `media` et supprimées seulement lorsqu'elles ne sont plus
référencées.

## Données personnelles et sauvegardes

La base est enregistrée automatiquement dans le `localStorage` du navigateur, sous
la clé `mon-carnet-colo-v2`. Garder le HTML au même emplacement et utiliser le même
navigateur pour retrouver les données. Copier ou cloner le dépôt ne les transporte
pas : utiliser les boutons de sauvegarde et de restauration de l'application.

Les JSON contiennent les informations personnelles, médicales, photos et signatures.
Ils ne sont pas chiffrés. Le dépôt exclut les fichiers suivants à toute profondeur :

- `sauvegarde-*.json`, notamment les exports des versions 1 et 2 ;
- `recuperation-*.json`, produits par la fonction de récupération ;
- `Carnet-*.pdf`, carnets remplis téléchargés par l'application ;
- le dossier `donnees-privees/`, pour les fichiers personnels renommés, photos et signatures.

Conserver ces préfixes ou placer les fichiers privés dans `donnees-privees/`.
Avant un commit, vérifier `git status` et `git diff --cached --stat`.
Les jeux de données des tests versionnés sont fictifs.

Les sauvegardes v1 et v2 restent restaurables. La migration automatique utilise
`mon-carnet-colo-v1` si la base v2 est absente et garde une copie de récupération
sous `mon-carnet-colo-recovery-v1`. La restauration valide le fichier avant de
remplacer la base, puis demande confirmation. Les champs partiels restent admis ;
les quantités et corrections numériques compatibles sont conservées.

## Vérifier une modification

Avec Node.js 18 ou supérieur, depuis la racine du dépôt :

```sh
node tests/regression.cjs
```

Aucune commande `npm install` n'est nécessaire. Les tests utilisent les modules
intégrés de Node.js et le code du HTML dans un environnement isolé en mémoire.
Ils n'ouvrent pas le navigateur personnel et n'écrivent pas dans les sauvegardes.

Les neuf groupes de vérifications couvrent la migration v1/v2, les champs partiels,
la validation des types, la restauration sans écrasement en cas d'erreur, la
protection des brouillons et les PDF modifiables ou figés. Si des fichiers
`sauvegarde-*.json` sont présents localement, leur compatibilité est aussi vérifiée
en lecture seule. Ils sont facultatifs : les tests fonctionnent dans un clone sans
ces fichiers.

Les tests simulent le DOM. Pour une modification d'interface, compléter par un essai
dans un profil de navigateur séparé avec des données fictives :

1. Associer deux enfants au même séjour et vérifier que chacun garde son carnet.
2. Modifier un séjour, annuler une tentative de rechargement, puis enregistrer et
   vérifier la propagation aux deux carnets.
3. Vérifier une photo, une signature et une correction dans l'aperçu.
4. Exporter un PDF modifiable et un PDF figé, puis les relire.
5. Recharger et vérifier la conservation des données ; essayer une sauvegarde et
   sa restauration. Vérifier aussi le fonctionnement sans connexion.

## Reprendre le développement

Lire les règles ci-dessus, lancer les tests, puis modifier le HTML en conservant
son fonctionnement direct en `file://`. Préserver la compatibilité des sauvegardes
v1/v2, la séparation fiche/séjour/carnet et les ressources intégrées. Mettre à jour
le mode d'emploi si le comportement visible change.

Les contrôles d'export portent notamment sur les dates, les téléphones à dix
chiffres, la longueur des textes et les caractères pris en charge par la police PDF.
Le formulaire n'impose pas que tous les champs soient remplis. Toute évolution du
modèle CCAS demandera d'adapter ensemble le PDF embarqué, les aperçus, les coordonnées
des champs et leur correspondance dans `valuesFor`.
