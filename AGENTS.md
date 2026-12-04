# Reprendre Mon carnet colo

- L'application reste autonome dans `Mon-carnet-colo.html`, ouverte directement
  en `file://`, hors connexion. Lire `README.md` pour le modèle enfant/séjour/carnet
  et la compatibilité des sauvegardes. Ne pas reformater les longues ressources
  intégrées au HTML.
- Les sauvegardes, codes de connexion, photos, signatures et vrais PDF sont privés.
  Ne pas les intégrer aux tests ni aux captures. Ne pas ouvrir le profil personnel
  du navigateur pour tester. Les jeux des tests sont fictifs.
- Prioriser les écrans d'ordinateur : la lisibilité et la compacité sur desktop
  et portable passent avant les adaptations smartphone. Pour une QA visuelle ou
  une modification du rendu, lancer `node tests/visual-qa.cjs` (desktop et portable
  par défaut). `--viewport all` ajoute les tailles smartphone pour une vérification
  complémentaire. Le moteur ouvre le HTML original en `file://` dans un navigateur
  éphémère isolé, sans serveur ni réseau.
- Ouvrir les PNG de l'exécution courante et examiner réellement les écrans concernés.
  Le rapport `tmp/qa-visuelle/run-.../index.html` distingue mesures automatiques et
  revue visuelle. Renseigner `review.json` avec l'empreinte de chaque capture examinée,
  puis exécuter `node tests/visual-qa.cjs --report tmp/qa-visuelle/run-...`.
  Un test technique réussi ne prouve pas la lisibilité d'un écran.
- Pour une régression visuelle, utiliser `--compare` avec un ancien dossier de QA
  du même environnement. Ne pas accepter automatiquement les différences comme
  nouvelle référence. Les captures restent dans `tmp/`, exclu de Git.
- Après modification du moteur, lancer `node tests/visual-qa.engine.cjs` et un
  parcours navigateur. Après modification applicative, lancer les tests pertinents
  décrits dans le README, dont `node tests/regression.cjs` pour la logique métier.
- Si Playwright ou le navigateur manque, utiliser les variables décrites dans le
  README. Ne pas modifier l'application pour servir les tests par HTTP. Si le
  moteur échoue, conserver le rapport d'erreur et expliquer la limite observée.
