# GOULIA

Socle Laravel 12, React, Vite et CSS. La connexion applicative cible MySQL. La route / ouvre un aperçu du questionnaire en français avec cinq types de questions. L’aperçu conserve les réponses uniquement en mémoire pendant la navigation.

## Démarrage local

1. Exécuter composer install et npm ci.
2. Copier .env.example vers .env si le fichier est absent, puis lancer php artisan key:generate.
3. Exécuter npm run build puis php artisan serve.
4. Ouvrir http://127.0.0.1:8000.

## MySQL

Créer une base goulia et un utilisateur applicatif dédié, renseigner DB_HOST, DB_PORT, DB_DATABASE, DB_USERNAME et DB_PASSWORD dans .env, puis lancer php artisan migrate. Les migrations incluent les tables Laravel et le socle des établissements et questionnaires.

## Essayer la collecte

La route / reste un aperçu en mémoire. Après les migrations, lancer php artisan goulia:demo pour créer un établissement fictif et publier un questionnaire. Ouvrir le lien affiché par la commande. Le formulaire public enregistre les réponses anonymes dans la table submissions. Chaque exécution de la commande crée un nouveau questionnaire de démonstration.

## Espace établissement

Après php artisan migrate, créer un propriétaire et son établissement avec php artisan goulia:etablissement "Nom établissement" "proprietaire@example.com". Saisir le mot de passe dans l’invite masquée, puis se connecter sur /espace.

L’espace permet de créer, dupliquer, modifier, prévisualiser, publier, suspendre et archiver les questionnaires. Les brouillons restent séparés des versions publiques. Les réponses sont paginées et filtrables par dates UTC. L’export CSV reprend ces filtres. Les indicateurs regroupent les réponses émojis sur 5 et les notes sur 10 séparément.

Les comptes owner et manager peuvent modifier les questionnaires. Le rôle viewer permet la consultation et l’export. La commande crée un compte propriétaire neuf. La gestion des invitations et des membres depuis l’interface reste à ajouter.

## Membres et administration

Créer un compte membre avec php artisan goulia:compte "Nom" "membre@example.com". Le propriétaire peut ensuite l’ajouter, changer son rôle ou retirer son accès depuis Paramètres et membres. Créer un administrateur avec la même commande et l’option --devmeca. Son espace permet de suspendre et réactiver les établissements.

Les paramètres du propriétaire définissent le nom, les couleurs, le thème et le fuseau horaire. Les périodes de filtrage utilisent ce fuseau et les horodatages affichés et exportés restent en UTC.
