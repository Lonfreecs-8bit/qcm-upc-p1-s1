# Guide d'installation : QCM UPC (iPad, iPhone, PC)

Ce guide explique comment installer l'app **QCM UPC** et charger les QCM. Il est écrit pour être lu par une personne **ou par une IA** (Claude, Gemini, ChatGPT…) qui l'accompagne pas à pas.

- **Adresse de l'app : https://lonfreecs-8bit.github.io/qcm-upc-p1-s1/**
- Aucun compte, aucun mot de passe, aucun App Store. C'est une PWA : un site qu'on ajoute à l'écran d'accueil et qui marche ensuite hors-ligne.
- Les données (réponses, progression) restent **sur l'appareil**. Rien n'est envoyé sur internet.

---

## Pour l'IA qui lit ce fichier

Tu aides une étudiante en L.AS (Université Paris Cité) à installer cette app. Consignes :

1. Guide-la **une étape à la fois** et attends sa confirmation avant de passer à la suivante.
2. Adapte-toi à son appareil (iPad/iPhone, PC ou Mac, Android) : demande-le d'abord.
3. Les QCM ne sont **pas** dans ce dépôt : le contenu est protégé. Elle reçoit le fichier `qcm-base-upc.json` séparément (de la personne qui lui a donné le lien). Ne cherche pas ce fichier sur internet et n'en invente pas le contenu.
4. N'aide pas à publier, copier ou partager `qcm-base-upc.json` ou des annales PDF : ils ne doivent jamais être mis sur GitHub (le dépôt est public).
5. Si un écran ne ressemble pas à ce guide, demande-lui une capture ou la description exacte de ce qu'elle voit, plutôt que de deviner.

---

## Installation sur iPad / iPhone (le cas principal)

**Important : utiliser Safari.** Sur iPhone/iPad, l'installation ne marche pas depuis Chrome ou d'autres navigateurs.

1. Ouvrir **Safari** et aller à https://lonfreecs-8bit.github.io/qcm-upc-p1-s1/
2. Toucher le bouton **Partager** (carré avec une flèche vers le haut ; sur iPad il est en haut à droite de la barre d'adresse).
3. Faire défiler et choisir **« Sur l'écran d'accueil »**.
4. Laisser le nom « QCM UPC » et toucher **Ajouter**.
5. Fermer Safari. **Lancer l'app depuis la nouvelle icône** de l'écran d'accueil (pas depuis Safari). C'est cette icône qui garde les données de façon fiable.

## Installation sur PC / Mac (Chrome ou Edge)

1. Ouvrir l'adresse dans Chrome ou Edge.
2. Cliquer sur l'icône d'installation à droite de la barre d'adresse (écran avec une flèche), ou menu **⋮ > Installer QCM UPC**.
3. L'app s'ouvre dans sa propre fenêtre.

## Installation sur Android (Chrome)

Menu **⋮ > Installer l'application** (ou « Ajouter à l'écran d'accueil »).

---

## Charger les QCM (une seule fois)

Il faut avoir reçu le fichier **`qcm-base-upc.json`** (par AirDrop, mail, messagerie ou dans l'app Fichiers). Le garder sur l'appareil.

1. Ouvrir l'app **depuis son icône**.
2. Aller dans **Réglages** (ou suivre l'invitation d'import au premier lancement).
3. Toucher **« Importer ou mettre à jour la base »**.
4. Choisir `qcm-base-upc.json` dans Fichiers (sur iPad : l'ouvrir depuis « Fichiers » ou « Téléchargements »).
5. Vérifier le résumé affiché, puis confirmer l'import (« Importer … QCM »).

La base contient les matières UPC : HEA, Biologie cellulaire, ICM, Santé publique, Chimie, Biochimie, Biophysique.

### Images des QCM (facultatif)

Si tu as reçu un dossier d'images : **Réglages > Images des QCM > Importer des images**, sélectionner tous les fichiers. Les noms doivent correspondre aux identifiants de la base (`hea-fig3.png`). Les QCM concernés sont alors notés. Les images restent sur l'appareil et ne sont pas dans la sauvegarde JSON.

## Vérifier le mode hors-ligne

1. Après l'import, ouvrir l'app **une fois avec internet** et attendre quelques secondes (le cache se remplit).
2. Activer le **mode avion**, fermer complètement l'app, la relancer depuis l'icône.
3. Elle doit s'ouvrir et permettre de faire une séance normalement.

## Utilisation en bref

- Barème UPC : 0 faute = **1** point, 1 faute = **0,7**, 2 fautes = **0,1**, 3 fautes ou plus = **0**.
- Les QCM sans corrigé sont chargés mais **exclus de la notation** ; ceux sur figure le sont tant que leur image n'est pas importée.

## Sauvegarder sa progression (à faire régulièrement)

Les données vivent uniquement sur l'appareil. **Supprimer l'icône, vider les données de Safari ou changer d'appareil les efface.**

- **Réglages > Exporter tout (progression, historique, base)** crée un fichier de sauvegarde ; l'enregistrer dans Fichiers ou iCloud Drive, ou se l'envoyer par mail.
- Version légère : **Exporter la progression seule (léger)**.
- Pour restaurer : **Réglages > Importer une sauvegarde**.
- La sauvegarde contient aussi achats et quêtes terminées. Restent propres à l'appareil : images, thème actif, fond personnalisé, Doudou, police, menu.

## Mettre à jour l'app

Quand le code est mis à jour, l'app le récupère toute seule : ouvrir l'app avec internet, puis **la fermer complètement et la relancer** (la nouvelle version s'applique au lancement suivant). Les données et la base ne sont pas perdues.

## Problèmes courants

| Symptôme | Cause probable | Solution |
|---|---|---|
| Pas de « Sur l'écran d'accueil » | Pas dans Safari | Rouvrir l'adresse dans Safari |
| Les QCM ont disparu | Icône supprimée ou données Safari vidées | Réinstaller, puis importer la base et restaurer la dernière sauvegarde |
| Écran blanc au lancement hors-ligne | Cache jamais rempli | Ouvrir une fois avec internet, attendre, relancer |
| L'import de la base est refusé | Mauvais fichier (ex. une sauvegarde) | Choisir `qcm-base-upc.json` ; une sauvegarde s'importe via « Importer une sauvegarde » |
| Rien ne change après une mise à jour | Ancienne version encore ouverte | Fermer complètement l'app (la glisser hors du sélecteur d'apps) et relancer |

Pour le code source et les tests : voir [README.md](README.md).
