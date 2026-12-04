# Mon carnet colo

Application locale pour préparer les carnets de liaison CCAS 2026 : fiches enfants,
santé, séjours, autorisations, trousseau, photos, signatures et export PDF.
La version actuelle est la **version 2** du modèle de données.

## Utiliser l'application

Ouvrir `Mon-carnet-colo.html` par double-clic dans Microsoft Edge ou Google Chrome.
Tout est inclus dans ce fichier : aucun serveur ni installation ne sont nécessaires.
La préparation du carnet, la saisie des codes et les sauvegardes fonctionnent hors
connexion. Consulter les documents et photos sur le site externe nécessite Internet.
Node.js sert uniquement aux tests.

Le parcours habituel est le suivant :

1. Compléter la fiche de l'enfant et sa santé.
2. Dans « Enfants & séjours », créer un séjour, sélectionner un enfant puis le
   séjour et cliquer sur « Créer le carnet ».
3. Vérifier les autorisations, le trousseau et les signatures de chaque carnet.
4. Dans « Pages & PDF », choisir les pages, vérifier l'aperçu et télécharger le PDF.

L'interface est conçue en priorité pour un ordinateur, y compris un portable.
Le titre de la page et le contexte enfant/carnet restent regroupés en haut pour
laisser davantage de place aux informations à remplir. La fiche commence par
l'identité ; la photo, le second responsable et l'assurance sont dans des blocs
dépliables. Les deux derniers s'ouvrent lorsqu'ils contiennent déjà des informations.
Le remplissage rapide reste disponible après l'identité. Dans « Santé », un
raccourci rejoint directement le carnet de vaccination. Le trousseau de base est
regroupé par catégories ; la liste complémentaire se déplie à la demande et reste
ouverte si elle contient des quantités.

Dans « Signatures », la première création est présentée avant les emplacements
du carnet. Une fois une signature disponible, sa bibliothèque et les emplacements
passent en premier ; l'ajout d'une autre signature et les réglages de placement
restent dans des blocs dépliables. Cette organisation ne change ni les données
enregistrées ni la compatibilité des sauvegardes.

Le [mode d'emploi](Lisez-moi.txt) explique les opérations en détail. Le carnet
intégré comprend la couverture et les pages 9 à 17 du document original, au format
A5. L'export conserve les champs modifiables par défaut ; une option les fige.
Les signatures sont des images incorporées au document. Les justificatifs médicaux
restent à joindre séparément.

La vue « Enfants & séjours » affiche les enfants à gauche et les séjours à droite.
Chaque flèche représente un carnet pour un couple enfant/séjour. La sélection met
les liens concernés en évidence ; « Ouvrir le carnet » retrouve une association
existante. Sur petit écran, les colonnes s'empilent et une liste permet d'ouvrir
les carnets. Les informations communes d'un séjour se modifient dans le bloc
dépliable sous la vue.

## Documents et photos de la colo

Dans **« Documents & photos »**, saisir l'organisateur et le mot de passe reçus par
mail pour chaque enfant et séjour. La saisie s'enregistre automatiquement ; le mot
de passe est masqué par défaut et peut être affiché à la demande. **« Se connecter »**
ouvre [RegardeMonSéjour](https://www.regardemonsejour.com/) dans un nouvel onglet avec
les deux champs transmis au formulaire de connexion famille. Un raccourci existe
aussi depuis le carnet sélectionné dans « Enfants & séjours » et dans son résumé.

**« Coller le mail »** retrouve l'organisateur et le mot de passe pour un ou
plusieurs enfants. Copier le mail, cliquer sur le bouton puis vérifier les
associations proposées avant d'enregistrer les accès. Si le navigateur refuse
la lecture du presse-papiers, coller le texte dans la zone prévue (Ctrl + V),
puis cliquer sur **« Analyser le mail »**.

La reconnaissance compare prénom, nom et centre sans tenir compte des accents
ou des majuscules. Les dates, lorsqu'elles sont indiquées au format
jour/mois/année ou année-mois-jour, permettent de distinguer plusieurs départs
au même centre. En cas d'ambiguïté ou d'absence de correspondance, choisir le
carnet dans la liste ; aucune association n'est devinée à partir du carnet ouvert.
Les carnets doivent déjà exister. Une entrée incomplète ne peut pas être importée ;
les accès non cochés sont ignorés et deux accès cochés ne peuvent pas viser le
même carnet. Le remplacement de codes existants demande confirmation.

L'analyse du texte, y compris plusieurs blocs ou du HTML copié comme source,
fonctionne entièrement hors connexion. Le texte du mail reste temporaire et est
effacé à la fermeture de la fenêtre ; seuls les deux codes choisis sont enregistrés.

Les codes restent propres au carnet : deux enfants du même séjour peuvent avoir
des mots de passe différents. Aucun code n'est repris pour un nouveau départ.
« Effacer les codes » demande confirmation et conserve le carnet. Rattacher un
carnet à un autre séjour demande confirmation avant d'effacer les anciens codes ;
ouvrir un carnet déjà existant conserve ses propres codes.

Dans la base v2, `dossiers[].access` est facultatif et contient uniquement les
chaînes `organizer` et `password`. Les anciennes sauvegardes restent valides sans
ce champ ; il est ajouté seulement lors de la saisie de codes.

Les codes sont stockés dans le navigateur et inclus dans les sauvegardes JSON
**sans chiffrement**, comme les autres données personnelles. Ils ne sont pas
incorporés au fichier HTML ni imprimés dans les PDF du carnet. Le bouton « Ouvrir le
site » reste disponible pour une connexion manuelle.

## Carnets de vaccination en annexe

Dans **« Santé »**, choisir le dossier contenant les PDF de vaccination, puis
sélectionner le PDF propre à l'enfant et cliquer sur **« Associer ce PDF »**.
Le dossier est commun à tous les enfants ; chaque enfant possède sa propre
association, utilisée pour ses différents séjours. Le même fichier ne peut pas
être associé à deux enfants. Un emplacement possible dans ce projet est
`donnees-privees/vaccinations/`, déjà exclu de Git.

Dans **« Pages & PDF »**, l'entrée **« Carnet de vaccination »** est cochée par
défaut lorsqu'un PDF est associé. Ses pages sont ajoutées à la fin des pages du
carnet sélectionnées, dans le même PDF téléchargeable ou ouvert pour impression.
Cliquer sur l'entrée affiche la copie PDF locale. La case permet d'exclure cette
annexe pour un carnet sans supprimer l'association ; elle reste indépendante
pour les autres séjours. « Toutes » et « Sans trousseau » incluent aussi l'annexe ;
« Aucune » la décoche. On peut cocher uniquement la vaccination pour l'imprimer seule.

Le navigateur demande l'accès au dossier choisi. Lorsque l'accès direct est
disponible, son autorisation est mémorisée séparément dans le navigateur ; une
réautorisation peut être nécessaire après réouverture. **« Sélection simple du
dossier »** sert de solution de secours et demande de resélectionner le dossier
à chaque session. Les associations, elles, restent enregistrées. Le dossier peut
contenir des sous-dossiers et des noms de fichiers accentués.

Les PDF restent séparés sur le disque, ne sont jamais modifiés ou supprimés par
l'application et ne sont pas incorporés aux sauvegardes JSON. Ces dernières
contiennent seulement le nom du dossier et les références des enfants. Garder
aussi une copie du dossier ; après restauration, le choisir à nouveau si nécessaire.
Si le fichier a été déplacé ou modifié, l'export avec vaccination est bloqué :
retrouver le dossier ou vérifier la nouvelle copie puis l'associer à nouveau.

Le traitement reste local et hors connexion. Limites : 20 Mo et 100 pages par PDF,
sans mot de passe ni formulaire XFA. Les dimensions et rotations sont conservées.
Les champs éventuels de l'annexe sont imprimés dans la copie assemblée ; le PDF
original et l'option de champs modifiables du carnet sont conservés.

Le champ facultatif `children[].vaccination` contient `path` (chemin relatif),
`digest` (SHA-256), `pages` et `size`. `vaccinationFolder` contient uniquement
le nom du dossier ; `dossiers[].includeVaccination` est une préférence facultative
par carnet, incluse par défaut. La base reste en version 2 ; les sauvegardes v1/v2
sans ces champs restent valides. Le handle de dossier, quand il peut être conservé,
est stocké dans IndexedDB (`mon-carnet-colo-files-v1`), séparément des données JSON.

## Fichiers du dépôt

| Fichier | Rôle |
| --- | --- |
| `Mon-carnet-colo.html` | Application complète, bibliothèque PDF et ressources intégrées |
| `Lisez-moi.txt` | Mode d'emploi destiné aux utilisateurs |
| `tests/regression.cjs` | Tests automatiques sans dépendance externe |
| `tests/associations.browser.cjs` | Tests facultatifs de la vue enfants/séjours dans un navigateur isolé |
| `tests/access.browser.cjs` | Tests des codes et de la connexion simulée, sans envoi au site |
| `tests/vaccination.browser.cjs` | Dossier et PDF fictifs, associations par enfant, assemblage et sélection des annexes |
| `tests/desktop.browser.cjs` | Lisibilité sur ordinateur et portable, rubriques dépliables et conservation des valeurs |
| `tests/visual-qa.cjs` | Moteur de QA visuelle en `file://` : captures, mesures, rapport hors connexion et comparaison |
| `.gitignore` | Exclusion des sauvegardes personnelles, exports et fichiers locaux |

Il n'y a ni compilation, ni gestionnaire de paquets, ni serveur applicatif.
Le fichier HTML distribué est aussi le fichier source de l'application.

## Architecture et repères dans le code

Le HTML contient le style, l'interface et plusieurs blocs JavaScript. La bibliothèque
`pdf-lib`, le PDF vierge, les images d'aperçu et les coordonnées des champs sont
embarqués. La politique CSP interdit les connexions réseau (`connect-src 'none'`).
Une exception `form-action` autorise uniquement la navigation d'un formulaire vers
`https://www.regardemonsejour.com` après l'action de connexion. Le formulaire famille
a été vérifié le 18 octobre 2026 : `POST /index.php`, champs `orga` et `mdpFamSejour`.
L'application ne place pas le mot de passe dans l'URL. Le nouvel onglet n'a pas
accès à la fenêtre de l'application (`noopener noreferrer`).
L'aperçu de vaccination autorise uniquement des cadres PDF locaux `blob:` ;
aucune bibliothèque ou ressource en ligne n'est nécessaire.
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
| `stayContent`, `drawBoardLinks` | Vue enfants/séjours et flèches entre les cartes |
| `accessContent`, `setCarnetAccess`, `clearAccess` | Codes de connexion par carnet et page documents/photos |
| `parseAccessMail`, `matchAccessMail`, `prepareAccessMail`, `applyAccessMail` | Lecture locale d'un mail, rapprochement et importation vérifiée des accès |
| `vaccinationContent`, `useVaccinationDirectory`, `getVaccinationBytes` | Dossier local, association à l'enfant et vérification du PDF joint |
| `inspectVaccinationFile`, `validateVaccinationReference`, `vaccinationIncluded` | Validation du document, références des sauvegardes et préférence d'impression |
| `deleteChild` | Suppression confirmée d'une fiche et de ses carnets, sans supprimer les séjours |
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

Sélectionner des cartes dans la vue prépare une association ; l'ouverture ou la
création de son carnet est explicite. Retirer un départ supprime le carnet de ce
couple, après confirmation, et conserve les fiches enfant et séjour.

Dans « Fiche enfant », le bouton « Supprimer cet enfant » retire sa fiche et tous
ses carnets après une confirmation listant les séjours et leurs dates. Les autres
enfants, leurs carnets et tous les séjours sont conservés. Les médias encore utilisés
et les signatures du gestionnaire restent disponibles. La suppression du dernier
enfant crée une fiche vierge pour conserver l'invariant d'au moins une fiche et la
compatibilité des sauvegardes v2.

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

Les JSON contiennent les informations personnelles, médicales, photos, signatures
et les codes de connexion éventuellement saisis pour les séjours.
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

Les vérifications couvrent la migration v1/v2, les champs partiels,
la validation des types, la restauration sans écrasement en cas d'erreur, la
protection des brouillons et les PDF modifiables ou figés. Si des fichiers
`sauvegarde-*.json` sont présents localement, leur compatibilité est aussi vérifiée
en lecture seule. Ils sont facultatifs : les tests fonctionnent dans un clone sans
ces fichiers.

Pour vérifier automatiquement la vue, avec Playwright disponible et Google Chrome
installé :

```sh
node tests/associations.browser.cjs
node tests/access.browser.cjs
node tests/vaccination.browser.cjs
node tests/desktop.browser.cjs
```

Ces tests facultatifs ouvrent le HTML en `file://` dans un navigateur temporaire,
hors connexion, avec des données fictives. Ils vérifient les flèches, la sélection,
le clavier, les créations et retraits de carnets, la suppression des fiches enfants,
les séjours partagés, les
brouillons et l'affichage mobile. Ils ne lisent aucune sauvegarde personnelle.
Le parcours desktop vérifie aussi l'accès immédiat aux premiers champs, les dates
complètes, les rubriques repliées, le raccourci vaccination, le trousseau et les
signatures. Les téléchargements fictifs restent dans `tmp/`, exclu de Git.
`PLAYWRIGHT_MODULE_PATH` peut désigner une installation externe de Playwright ;
`PLAYWRIGHT_EXECUTABLE_PATH` peut désigner un navigateur Chromium existant.
L'application et les tests de base restent utilisables sans Playwright.

### QA visuelle autonome

Le moteur ouvre **le fichier HTML original en `file://`**, dans un nouveau navigateur
temporaire, avec trois enfants, quatre carnets et trois PDF de vaccination fictifs.
Il ne modifie pas le HTML, ne lit aucune sauvegarde ni aucun PDF personnel et
n'utilise jamais le profil ou le presse-papiers de l'utilisateur. Le réseau est
désactivé ; toute tentative HTTP/HTTPS est aussi interceptée et fait échouer le test.
Aucun serveur n'est nécessaire. Les PDF fictifs sont créés uniquement en mémoire.

```sh
node tests/visual-qa.cjs
node tests/visual-qa.cjs --viewport all
```

La première commande capture les 15 étapes sur ordinateur (1440 px) et ordinateur
portable (1024 px), les deux tailles prioritaires. `all` ajoute les largeurs de
téléphone de 390 et 320 px pour une vérification complémentaire.
Chaque étape produit une capture du premier écran, une de la page entière et des
mesures : débordements, contrôles hors largeur, commandes fixes hors hauteur,
petits textes, contrastes à vérifier.
La vaccination est aussi capturée après défilement jusqu'à son bloc. Le parcours
couvre la fiche, la santé, les associations, l'édition d'un séjour, les accès,
le collage et la vérification d'un mail, les autorisations, le trousseau,
la première création d'une signature puis sa bibliothèque avec utilisation dans
le carnet, deux aperçus du carnet et la première utilisation sans données.

Les résultats sont dans un **nouveau** sous-dossier de `tmp/qa-visuelle/` à chaque
exécution : `index.html` (rapport hors connexion), PNG, `manifest.json` (mesures,
empreintes, erreurs) et `review.json` (notes de revue). Aucun résultat antérieur
n'est écrasé et ces fichiers sont exclus de Git. `--out dossier` change le dossier
parent. `--viewport desktop,mobile` permet de limiter les captures.

Le moteur cherche Playwright dans les dépendances locales, dans
`PLAYWRIGHT_MODULE_PATH` ou dans le runtime Codex lorsqu'il est disponible.
Il utilise Chrome par défaut ; `PLAYWRIGHT_BROWSER_CHANNEL=msedge` choisit Edge,
et `PLAYWRIGHT_EXECUTABLE_PATH` permet d'indiquer un autre Chromium installé.
Aucun téléchargement ni installation de navigateur n'est déclenché.

Pour comparer avec une exécution précédente :

```sh
node tests/visual-qa.cjs --compare tmp/qa-visuelle/run-AAAA-MM-JJ...
node tests/visual-qa.engine.cjs
node tests/visual-qa.engine.cjs --browser
```

La comparaison utilise aussi le module `pngjs` (fourni dans le runtime Codex,
sinon installation séparée ou `QA_PNGJS_MODULE_PATH`). Elle signale les changements
de dimensions et le pourcentage de pixels différents, avec une image des écarts.
Les jeux de données et tailles doivent correspondre. Utiliser la même version du
navigateur, les mêmes polices et le même système pour limiter les différences
sans rapport avec l'application. Les faibles variations de couleur sont tolérées.
Les tests du moteur vérifient les images de comparaison et la liaison des notes
aux captures ; `--browser` vérifie aussi l'isolation des stockages, le blocage du
réseau et l'absence d'accès au presse-papiers ou aux dossiers réels.

Un retour à zéro indique que les captures et contrôles techniques ont réussi ;
**il ne signifie pas que l'interface est facile à lire**. L'examen visuel reste
nécessaire. `--strict` fait aussi échouer la commande en cas de débordement,
de commande fixe hors hauteur, de libellé coupé, de référence incompatible ou de changement de plus de 0,5 %
des pixels comparés. Les textes
petits et les contrastes calculés restent des indices à examiner. Le moteur ne
certifie pas l'accessibilité et n'essaie ni lecteur d'écran ni imprimante réelle.

Après avoir ouvert les PNG, renseigner `review.json` : copier l'empreinte `sha256`
de la capture examinée, indiquer son état dans `health` et les constats dans `notes`.
Ajouter une synthèse dans `summary`, puis reconstruire le rapport :

```sh
node tests/visual-qa.cjs --report tmp/qa-visuelle/run-AAAA-MM-JJ...
```

Les notes ne sont affichées comme une revue terminée que si leur empreinte
correspond à la capture. Le moteur vérifie aussi que les PNG n'ont pas changé.

Les tests d'accès vérifient aussi le collage d'un mail, les rapprochements ambigus,
les doublons, les remplacements annulables et l'effacement du texte temporaire.
Le presse-papiers est simulé : celui de l'utilisateur n'est jamais lu.
Les connexions sont interceptées avec des codes fictifs : aucun identifiant
n'est envoyé au site et aucun compte réel n'est utilisé.
Les tests de vaccination génèrent des PDF fictifs sous `tmp/pdfs/` (ignoré par
Git). Les parcours de l'application s'exécutent en `file://`, avec des handles
de dossier simulés ou une sélection simple de vrais fichiers de test. Un essai
complémentaire de mémorisation d'un handle natif utilise une origine locale
temporaire interceptée, sans serveur ni accès externe : OPFS refuse `file://`.
Aucun dossier ou PDF personnel n'est lu. Le navigateur de test doit pouvoir écrire
ses téléchargements temporaires.

Les tests de base simulent le DOM. Pour une modification d'interface, compléter par un essai
dans un profil de navigateur séparé avec des données fictives :

1. Dans « Enfants & séjours », associer deux enfants au même séjour et un enfant
   à deux séjours. Vérifier les flèches, la sélection, l'ouverture des carnets et
   l'absence de doublon ; retirer un départ et vérifier les autres carnets.
2. Modifier un séjour, annuler une tentative de rechargement, puis enregistrer et
   vérifier la propagation aux deux carnets.
3. Vérifier une photo, une signature et une correction dans l'aperçu.
4. Exporter un PDF modifiable et un PDF figé, puis les relire.
5. Recharger et vérifier la conservation des données ; essayer une sauvegarde et
   sa restauration. Vérifier aussi le fonctionnement sans connexion.
6. Sur petit écran et au clavier, sélectionner les cartes et ouvrir un carnet
   depuis la liste. Vérifier que les boutons restent utilisables sans les flèches.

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
