# QCM UPC

App web installable (PWA) pour s'entraîner aux QCM de L.AS (Université Paris Cité) : HEA, Biologie cellulaire, ICM, Santé publique, Biophysique, Chimie, Biochimie. Fonctionne hors-ligne, iPad et PC. Les données restent sur l'appareil.

- Le contenu des QCM n'est **pas** dans ce dépôt : on importe `qcm-base-upc.json` depuis Réglages (ou au premier lancement).
- Barème UPC : 0 faute = 1, 1 faute = 0,7, 2 fautes = 0,1, 3 fautes ou plus = 0.
- Les QCM sans corrigé sont chargés mais exclus de la notation. Les QCM sur figure sont notés dès que leur image est importée (Réglages > Images des QCM).
- Révision par chapitre, classés par matière ; répétition espacée FSRS ; cartes Vrai/Faux ; pièges récurrents ; notes ; recherche ; prévision de note ; impression.
- Récompenses : XP, badges, quêtes, pièces, boutique (thèmes, fonds animés, fond personnalisé), Doudou. Aucun hasard : pas de coffres ni de tirages.
- Lecture : polices Atkinson, Lexend, Literata, OpenDyslexic (licences OFL dans `fonts/`), taille du texte, interligne, menu réglable, mode focus, pastille sur l'icône, guide intégré.
- Sauvegarde : Réglages > Exporter tout. Supprimer l'icône ou vider Safari efface les données.
- Tests : `node --test` (modules purs, données fictives uniquement). Le plan du portage est dans [docs/PLAN-PORTAGE.md](docs/PLAN-PORTAGE.md).

## Format de la base (`qcm-base-upc.json`)

- `chapters` : liste `{ n, name, blk }`. Quand les chapitres portent `blk` (clé de matière), la clé d'un chapitre est `matière:numéro` : deux matières peuvent avoir chacune un « chapitre 1 ». Sans `blk`, la clé est le numéro seul.
- Chaque QCM : `id`, `blk`, `tut.ch` (numéro de chapitre), `key` (corrigé) et, s'il s'appuie sur une figure, `img` : identifiant de l'image (ex. `hea-fig3`). Un QCM à figure sans `img` reste exclu de la note.
- Images : importées à part (Réglages > Images des QCM), fichiers nommés comme l'identifiant (`hea-fig3.png`), réduits à 1600 px, stockés sur l'appareil. Elles ne sont **pas** dans la sauvegarde JSON : garder le dossier d'origine.

**Installation (iPad, iPhone, PC) : voir le guide [INSTALLATION.md](INSTALLATION.md).** Adresse de l'app : https://lonfreecs-8bit.github.io/qcm-upc-p1-s1/
