# QCM UPC

App web installable (PWA) pour s'entraîner aux QCM de L.AS (Université Paris Cité) : HEA, Biologie cellulaire, ICM, Santé publique, Biophysique, Chimie, Biochimie. Fonctionne hors-ligne, iPad et PC. Les données restent sur l'appareil.

- Le contenu des QCM n'est **pas** dans ce dépôt : on importe `qcm-base-upc.json` depuis Réglages (ou au premier lancement).
- Barème UPC : 0 faute = 1, 1 faute = 0,7, 2 fautes = 0,1, 3 fautes ou plus = 0.
- Les QCM sur figure ou sans corrigé sont chargés mais exclus de la notation.
- Sauvegarde : Réglages > Exporter tout. Supprimer l'icône ou vider Safari efface les données.
- Tests : `node --test`.

**Installation (iPad, iPhone, PC) : voir le guide [INSTALLATION.md](INSTALLATION.md).** Adresse de l'app : https://lonfreecs-8bit.github.io/qcm-upc-p1-s1/
