# Plan de portage : `qcm` → `qcm-upc-p1-s1`

Établi le 3 décembre 2026, à partir des choix validés dans la liste cochable (43 features), des réponses aux 4 questions, et d'une lecture du code des deux dépôts.

Les numéros (1 à 74, 101 à 112) renvoient à la liste cochable.

---

## 1. Décisions prises

| Question | Réponse | Effet sur le plan |
|---|---|---|
| 1. QCM à figure : notés ou non ? | **Notés** | On ajoute la feature **105** : un QCM à figure entre dans la note dès que son image est présente sur l'appareil. |
| 2. Ajouter la maîtrise par chapitre (30) ? | **Oui** | La 30 rejoint la sélection : médailles Bronze / Argent / Or par chapitre, badge « chapitre en or ». |
| 3. Pièces sans coffres, gacha ni gels ? | **Oui** | Les pièces viennent de l'XP, des quêtes, des badges, des séries et de la maîtrise. Les features 34, 35 et 40 ne sont pas portées. |
| 4. Réécrire le guide pour l'UPC ? | **Oui** | Le guide (70) reprend le moteur de `qcm`, mais tout son contenu est réécrit. |

Sélection finale : **45 features** (les 43 cochées, plus 30 et 105).

---

## 2. Ce que la lecture du code a appris

Ces constats changent le travail par rapport à la première estimation.

1. **La bibliothèque par chapitre existe déjà dans `s1-p1`.** `train.js` a un onglet « Chapitres », avec recherche et multi-sélection. `gamify.js` calcule déjà la maîtrise Bronze / Argent / Or par chapitre (`mastery`, `masteryTier`). Les features 2, 3 et 30 sont donc surtout à **corriger et compléter**, pas à porter.
2. **Risque de collision des chapitres entre matières.** Partout, un chapitre est identifié par son seul numéro (`it.tut.ch`), par exemple dans `mastery()`, `recommend()`, `train.js` et le carnet d'erreurs. Dans `qcm`, il n'y a qu'une matière (l'anatomie), donc ce n'est pas un problème. À l'UPC, si le « Ch 3 » de HEA et le « Ch 3 » de Biocell existent tous les deux, ils fusionnent aujourd'hui en un seul chapitre. **C'est le premier chantier** (feature 101).
3. **Le barème de `qcm` est codé en dur dans plusieurs modules.** C'est le barème anatomie : 1 / 0,5 / 0,2 / 0. On le retrouve dans `fsrs.js` (`grade` : `sc === 0.5`), `predict.js` (`SC = [1, 0.5, 0.2, 0]`) et certaines quêtes et certains badges. L'UPC utilise 1 / 0,7 / 0,1 / 0. Chaque module porté doit lire le barème depuis `scoring.js`.
4. **Le total d'examen est fixé à 36 dans `qcm`.** Les badges « 25 / 36 » et « 36 / 36 », et la prévision de note, supposent 36 QCM. Dans `s1-p1`, le total vient du champ `exam` de la base (`examTotal`). Les seuils doivent devenir des proportions.
5. **La boutique de `qcm` est très couplée.** `shop.js` (586 lignes) importe le studio, le marché, le gacha, les événements et le profil, qui ne sont pas retenus. On écrira une **boutique allégée** qui réutilise les modules purs (`themes.js`, `catalog.js`), pas `shop.js` tel quel.
6. **`learn.js` dépend des combos japonais** (`comboui.js`, non retenus) pour 2 lignes. On retire cet appel au moment du portage.
7. **Fondations techniques nécessaires mais non cochées.**
   - `anim.js` (boucle d'animation unique, 100 lignes) : il est nécessaire aux fonds animés (52), à Doudou (44) et au mode focus (68). On le porte comme infrastructure, sans le réglage 30/60/120 i/s (63).
   - `drag.js` : nécessaire pour la 46.
8. **`sw.js` liste les fichiers en cache un par un.** Chaque nouveau module doit y être ajouté, et la version `CACHE` doit changer à chaque ajout ou retrait de fichier. Sinon l'app hors-ligne casse.

---

## 3. Règles communes à tout le portage

- **Le dépôt est public, le contenu est protégé.** Aucun QCM, aucune image et aucun corrigé dans le dépôt. Les tests utilisent des QCM fictifs.
- **Modules purs d'abord.** La logique se trouve dans des fonctions sans DOM, testées par `node --test`. L'affichage est dans un module `…ui.js` ou dans `app.js`. C'est déjà la convention des deux dépôts.
- **Barème unique.** Toute note passe par `scoring.js`. On y ajoute une constante exportée `LEVELS = [1, 0.7, 0.1, 0]` (elle n'existe pas encore : le barème est aujourd'hui seulement dans `scoreFromFautes`). Aucun module porté ne garde de constante de barème locale.
- **Identifiant de chapitre unique.** On n'utilise jamais `it.tut.ch` directement : on passe par `chKey(it)` (voir la phase 1).
- **Rien de stocké qui se recalcule.** XP, pièces gagnées, maîtrise et badges se recalculent depuis les réponses, comme dans `qcm`. On n'enregistre que les achats, les quêtes terminées et les réglages.
- **Sauvegarde.** Tout nouveau magasin de données (achats, quêtes, Doudou, signalements, Mes QCM, images) est ajouté à `backup.js`, à l'export, à la fusion et à la validation. Il faut aussi un test de va-et-vient (export, puis import, puis données identiques).
- **Chaque phase se termine par** :
  - `node --test` au vert ;
  - mise à jour de `sw.js` (liste des fichiers et version du cache) ;
  - mise à jour du `README.md` (liste des fonctionnalités) ;
  - un essai à la main sur iPad (ou en simulation tactile) : installation, hors-ligne, une séance complète.

---

## 4. Les phases

L'ordre suit les dépendances. Chaque phase peut être livrée et utilisée seule.

### Phase 1 : chapitres par matière (fondations)

Features : **101, 102, 2, 3, 30, 15, 29**

**101. Champ chapitre dans le format de la base**
- Format accepté, rétro-compatible (`schemaVersion` reste à 1, les champs sont facultatifs) :
  ```json
  "tut": { "chapters": [{ "blk": "hea", "n": 3, "name": "Tissu épithélial", "p": [40, 58] }] },
  "items": [{ "id": "…", "blk": "hea", "tut": { "ch": 3, "name": "Tissu épithélial", "conf": "base" } }]
  ```
- Clé de chapitre : `chKey(it) = it.blk + ':' + it.tut.ch` quand le chapitre porte une matière, sinon `String(it.tut.ch)` (ancienne base). C'est une fonction pure dans `select.js`, utilisée partout.
- `validate.js` :
  - un chapitre doit avoir `n` (entier ≥ 1) et `name` ;
  - si `blk` est présent, il doit exister dans `blocks` ;
  - si un QCM pointe vers un chapitre inconnu, on affiche un avertissement, sans bloquer l'import.
- Sites à migrer vers `chKey` :
  - `gamify.js` (`mastery`) ;
  - `recommend.js` (`byCh`) ;
  - `train.js` (`chName`, filtres `chs`) ;
  - `select.js` (`filterItems`) ;
  - `app.js` (carnet d'erreurs, `tutLabel`, groupe) ;
  - `cloud.js` et `group.js` (progression par chapitre envoyée au groupe).
- Migration des données : les filtres enregistrés (`S.filters.chs`) contiennent d'anciens numéros. On les convertit au chargement si la base a des chapitres par matière, sinon on les vide.
- Tests :
  - deux chapitres de même numéro dans deux matières restent séparés dans `mastery` et `recommend` ;
  - une ancienne base sans `blk` dans les chapitres fonctionne toujours.
- Documentation : section « Format de la base » dans `README.md` et `INSTALLATION.md`.

**102. Révision par matière puis par chapitre**
- Dans `train.js`, l'onglet « Chapitres » regroupe les chapitres par matière, avec des en-têtes repliables, dans l'ordre de `blocks`.
- Toucher une matière dans l'onglet « Blocs » ouvre ses chapitres. Ce lien existe déjà en partie (`#lfil`) ; on le rend direct.
- Sur l'accueil, toucher une ligne de matière ouvre ses chapitres, et non plus la bibliothèque entière.

**2 et 3. Entraînement en 3 étapes, bibliothèque par chapitre**
- La base est déjà là. Il reste :
  - « Comme la dernière fois » (5, en phase 2) ;
  - la recherche par nom de matière dans l'onglet « Chapitres » ;
  - le compteur « X chapitres choisis » cohérent avec `chKey`.

**30. Maîtrise par chapitre**
- La base est déjà là (`masteryTier`). Il reste :
  - afficher la médaille par chapitre dans les statistiques et le carnet ;
  - le badge « Bloc solide » calculé par matière avec `chKey` ;
  - un test des seuils (50 % vus et 0,5 de moyenne pour Bronze, 80 % et 0,7 pour Argent, 100 % et 0,85 pour Or).
- Point à vérifier : avec le barème UPC (0,7 pour une faute), le seuil Argent à 0,7 est atteint avec « une faute partout ». On garde ces seuils, mais on le signale dans le guide. On ajustera si l'usage montre que l'Argent est trop facile.

**15. Carnet d'erreurs par chapitre**
- Il existe déjà, groupé par `Ch`, mais pas par matière. On groupe par matière, puis par chapitre (`chKey`), avec le filtre « sûr de moi » (`S.sureOnly` existe déjà).
- On ajoute un bouton « S'entraîner sur ce chapitre » dans chaque groupe.

**29. Détail d'une session**
- Porté depuis `history.js` de `qcm` : origine, chapitres couverts (par `chKey`), progression, note provisoire, temps passé, liste des questions.
- On compare les deux `history.js` (224 lignes contre 178) pour ne reprendre que la vue détail.

**Livrable de la phase 1** : réviser par matière et par chapitre fonctionne sans collision, et les médailles par chapitre sont visibles.

---

### Phase 2 : mieux apprendre

Features : **6, 5, 10, 11, 12, 14, 16, 22, 27**

**6. Répétition espacée FSRS**
- Porter `fsrs.js` (42 lignes, pur) et le `scheduler.js` de `qcm` (qui l'appelle).
- **Adapter `grade()` au barème UPC** : 1 → 3 (ou 4 si « sûr de moi »), 0,7 → 2, 0,1 et 0 → 1.
- Réglage « rétention visée » (90 % par défaut, de 70 à 97 %) dans Réglages.
- **Migration** : à la première ouverture, l'historique des réponses est rejoué dans FSRS pour recalculer `s`, `d` et `due` de chaque QCM. `qcm` le fait déjà : on reprend `replayState` de son `analytics.js` et l'appel unique de son `app.js`. Les boîtes de Leitner (`box`) sont gardées pour l'affichage (`boxOf`).
- Tests : rejeu déterministe, plafond la veille de l'examen, barème UPC.

**5. « Comme la dernière fois »**
- On mémorise le dernier filtre lancé (`S.filters.last` existe déjà) et on ajoute un bouton dans l'étape « Recommandé ».

**10. Vrai / Faux éclair** et **11. Pièges récurrents** et **12. Recherche plein texte**
- Porter `traps.js` (40 lignes, pur), `search.js` (63 lignes, TF-IDF, pur) et la partie Vrai/Faux de `learn.js`.
- Retirer l'appel aux combos (`ComboUI`, 2 lignes).
- Vrai/Faux : 2 XP par bonne carte. Ça ne touche pas la répétition espacée.
- Pièges : une proposition ratée au moins 2 fois sort de la liste après 3 réussites de suite. On l'ajoute comme un onglet du carnet.
- Recherche : ajouter une commande dans la palette ⌘K (`palette.js`) et un champ dans « Entraîner ». Les accents sont ignorés.
- Les QCM jumeaux (13) ne sont pas retenus, mais `search.js` les rend possibles plus tard sans travail en plus.

**14. Mes QCM** et **16. Impression / PDF**
- Partie « notes et étiquettes » de `learn.js`, et `print.js` (31 lignes).
- `s1-p1` a déjà un magasin `notes` dans IndexedDB : on l'étend avec `fav`, `tutor`, `tags` et `memo`, plutôt que de créer un nouveau magasin.
- Export CSV.
- Impression : énoncé, bonne réponse, ta dernière réponse, chapitre et pages.

**22. Signalements**
- Porter `reports.js` (250 lignes, local uniquement, export JSON).
- Adapter les motifs : « Mauvaise page TutAnat » devient « Mauvais chapitre ou mauvaises pages ».
- Changer le format d'export : `kind` passe de `qcmpro-reports` à `qcm-upc-reports`, pour ne pas mélanger les deux apps.

**27. Prévision de note**
- Porter `predict.js` (32 lignes).
- Remplacer `SC = [1, 0.5, 0.2, 0]` par le barème UPC.
- Répartition par bloc depuis `S.examBlocks`.
- Affichage dans Stats : médiane et fourchette à 80 %, sur le total de l'examen (36 par défaut).

**Livrable de la phase 2** : FSRS actif, Vrai/Faux, pièges, recherche, Mes QCM, impression, signalements et prévision.

---

### Phase 3 : images dans les QCM

Features : **103, 104, 105**

**Format**
- Dans la base, un QCM à figure garde `flags: ["image"]` et gagne `img` : un identifiant d'image (ou une liste `imgs` si plusieurs figures).
  - Exemple : `"img": "hea-2024-q12"`.
  - Facultatif : `"imgIn": "q"` (la figure est dans l'énoncé, par défaut) ou `"c"` (dans la correction).
- Les images ne sont jamais dans le dépôt ni dans `qcm-base-upc.json`.

**104. Import des images**
- Dans Réglages, « Importer des images » ouvre un sélecteur de fichiers multiple (`accept="image/*"`, `multiple`).
- Chaque fichier est nommé `<identifiant>.webp`, `.png` ou `.jpg`.
- On ne prend pas de zip : ça éviterait d'embarquer une bibliothèque de décompression. Sur iPad, on peut sélectionner plusieurs fichiers depuis l'app Fichiers.
- Stockage : nouveau magasin IndexedDB `imgs` (clé = identifiant, valeur = Blob). Il faut monter la version de la base dans `db.js` et gérer la mise à jour.
- À l'import :
  - réduction à 1600 px de côté au plus, en WebP ou JPEG à 0,85, via `canvas` ;
  - rapport du type « 182 images importées, 3 sans QCM correspondant, 12 QCM à figure toujours sans image ».
- Sauvegarde : les images ne sont pas dans l'export léger. Elles sont dans l'export complet, en option (case à cocher, avec la taille affichée).

**103. Affichage**
- Figure sous l'énoncé (ou dans la correction), avec la largeur du texte et une hauteur limitée pour garder l'écran sans défilement.
- Toucher la figure l'ouvre en plein écran : zoom par pincement, double toucher, molette et glisser sur PC, Échap pour fermer.
- Le brouillon au stylet (20) n'est pas retenu, donc on ne dessine pas sur la figure.
- Si un QCM à figure n'a pas son image, on affiche un encart « Figure absente : importe les images dans Réglages ».

**105. Notation des QCM à figure**
- `scorable(it)` devient : `Array.isArray(it.key) && (!flags.includes('image') || hasImg(it))`.
- `hasImg` lit un `Set` des identifiants présents, chargé au démarrage.
- Conséquences, à tester :
  - la séance du jour, l'examen blanc, la maîtrise, les statistiques et la prévision incluent ces QCM dès que leur image arrive ;
  - si une image est supprimée, le QCM sort à nouveau de la note, sans perdre son historique.
- Le texte d'accueil « X sur schéma exclus » devient « X sur schéma sans image ».

**Livrable de la phase 3** : QCM à figure affichés, zoomables et notés.

---

### Phase 4 : récompenses, boutique et Doudou

Features : **33, 41, 42, 51, 52, 48, 44, 45, 46, 32**

Ordre interne : pièces → quêtes → badges → boutique → thèmes et fonds → Doudou.

**41. Pièces**
- Porter `coinsEarned`, `spent`, `balance`, `owns`, `canBuy` et `buy` de `themes.js`. Le module est pur, on le découpe dans un `coins.js` sans le reste.
- Sources de pièces (réponse 3 : sans coffres ni gacha) :
  - 1 pièce pour 10 XP ;
  - primes de badges ;
  - paliers de série (3, 7 et 30 jours) ;
  - examens blancs terminés ;
  - maîtrise Bronze / Argent / Or des chapitres (avec `chKey`) ;
  - quêtes.
- Seuls les achats sont enregistrés (magasin `kv`, clé `purchases`). Ils sont ajoutés à la sauvegarde.

**33. Quêtes du jour et de la semaine**
- Porter `quests.js` (64 lignes, pur, tirage fixé par date).
- Retirer les modèles qui dépendent de features non retenues (cartes du gacha, combos, duels). On garde : nombre de QCM, sans-faute, Vrai/Faux, chapitre travaillé, examen blanc, série.
- Une quête terminée est enregistrée une fois pour toutes.

**32. Badges**
- Fusionner les 16 badges de `s1-p1` avec ceux de `qcm` qui ne dépendent que de features retenues. On vise environ 30 badges, dont quelques badges secrets, et la vitrine de 3 badges sur l'accueil.
- Remplacer les seuils « 25 / 36 » et « 36 / 36 » par des proportions du total d'examen.
- Badges de chapitre et de matière avec `chKey`.

**42 et 51. Boutique allégée et thèmes achetables**
- **Écrire un nouveau `shop.js` court**, sans le studio, le marché, le gacha, les événements ni le profil.
- Onglets : Thèmes, Doudou, Effets (si les packs d'effets de `fx` sont repris), Collection.
- Contenu : sous-ensemble de `catalog.js` (`THEME_ITEMS`, `ACC_ITEMS`), sans les cadres et titres de profil (le profil 54 n'est pas retenu).
- Aperçu de 15 s avant achat, comme dans `qcm`.
- Le passe-droit ADMIN (43) n'est pas repris : `codeLevel` et les empreintes de code sont retirés.

**52. Fonds animés** et **48. Thème perso photo / GIF**
- Porter `anim.js` (boucle unique) et `bgfx.js` (fonds animés dessinés en direct).
- Retirer de `bgfx.js` ce qui sert au studio de thèmes v2 (couches, `layers.js`) : on ne garde que les scènes du catalogue et l'image perso.
- Thème perso : une photo ou un GIF en fond (4 Mo au plus, image fixe en « animations réduites »).
  - Palettes assorties proposées : `suggestPalettes` de `themes.js`.
  - `gifdec.js` n'est nécessaire que pour l'éditeur de pixel art, non retenu. Un GIF animé s'affiche directement en `<img>`.
- Contraste : `ensureContrast` et `checkPalette` garantissent la lisibilité sur les nouvelles palettes.

**44, 45 et 46. Doudou, son cerveau, et le glisser**
- Porter `doudou.js` (373 lignes), `doudou-brain.js` (176), `doudou-lines.js` (155) et `drag.js` (195).
- **Réécrire les phrases** de `doudou-lines.js` qui citent le TutAnat, l'anatomie ou le concours de LAS1 Sorbonne. Elles deviennent génériques ou parlent des matières UPC.
- Le cerveau perçoit : chapitre fragile, chapitre qui stagne ou décolle (avec `chKey`), erreurs « sûr de moi », absences, série en danger, jours avant l'examen.
- Accessoires achetés en pièces (`ACC_ITEMS`). Stades de croissance liés au niveau.
- Glisser au doigt, au stylet ou à la souris, avec aimantation aux bords (`drag.js`).
- Sans le mode focus, `drag.js` ne sert qu'à Doudou. Le focus (68) arrive en phase 5 et le réutilise.

**Livrable de la phase 4** : pièces, quêtes, badges, boutique, fonds animés, thème photo et Doudou.

---

### Phase 5 : confort

Features : **61, 65, 68, 69, 70**

**61. Menu repensé et masquable**
- Groupes *Réviser* (Accueil, Entraîner, Examen, Carnet, Stats) et *Moi* (Boutique, Doudou, Groupe), puis Réglages.
- Bouton pour masquer le menu, raccourci ⌘ / Ctrl + `\`, et glissement depuis le bord pour le rappeler.
- Adapter au fichier `style.css` de `s1-p1` (553 lignes), plutôt que de copier celui de `qcm`.

**65. Lecture**
- 6 polices (Inter, Atkinson Hyperlegible, OpenDyslexic, Lexend, Literata, police du système), 5 tailles, 3 interlignes, pour les questions ou toute l'app.
- Les fichiers de polices (`woff2`) s'ajoutent dans `fonts/` et dans `sw.js`. Leurs licences (OFL) le permettent, et on garde le fichier de licence.

**68. Mode focus**
- Porter `focus.js` (97 lignes) : minuteur travail / pause (25 / 5 par défaut), mini-fenêtre déplaçable (`drag.js`), journal des sessions.

**69. Pastille sur l'icône**
- `navigator.setAppBadge(nombre de QCM à revoir)`, mis à jour à chaque réponse et au démarrage.
- Option dans Réglages. Sur iPadOS, elle demande l'autorisation des notifications, mais aucune notification n'est envoyée.

**70. Guide et FAQ**
- Porter le moteur de `guide.js` et `guideui.js` : recherche tolérante, accordéons, boutons qui amènent au bon endroit, liens `#/guide/<question>`.
- **Réécrire tout le contenu** pour `s1-p1` :
  - installation et import de la base ;
  - import des images ;
  - barème UPC ;
  - matières et chapitres ;
  - répétition espacée ;
  - pièces et boutique ;
  - Doudou ;
  - sauvegarde ;
  - groupe.
- Retirer les dépendances de `guide.js` à `loot`, `gacha`, `events`, `market` et `themev2`.
- Reprendre le ton et les consignes de `INSTALLATION.md`.

**Livrable de la phase 5** : menu, lecture, focus, pastille et guide.

---

### Phase transversale : tests (112)

- **Pendant chaque phase**, chaque module pur porté arrive avec son test, adapté de `qcm/tests/` quand il existe (`learn`, `plan`, `select`, `suggest`, `themes`, `gamify`, `guide`, `reports`…).
- **Tests propres à `s1-p1`** :
  - barème UPC dans FSRS, la prévision et les badges ;
  - `chKey` et les collisions entre matières ;
  - notation des QCM à figure selon la présence de l'image ;
  - va-et-vient de la sauvegarde avec les nouveaux magasins ;
  - `validate.js` sur le nouveau format (chapitres par matière, `img`).
- **Contrôle `sw.js`** : un test vérifie que chaque fichier `.js` importé par `app.js` (et ses imports) est dans la liste `FILES`. Il attrape l'oubli le plus fréquent.
- **Objectif** : passer de 3 à environ 20 fichiers de test.

---

## 5. Ce qui n'est pas porté

| N° | Feature | Raison |
|---|---|---|
| 7, 8 | Planning et pipeline par chapitre | Non cochés. Le pipeline est écrit pour le TutAnat. |
| 9 | Boss de chapitre | Non coché. Facile à ajouter après la phase 1 (`loot.js` est pur). |
| 13 | QCM jumeaux | Non coché. Possible après la phase 2 sans travail en plus (`search.js`). |
| 18 | Repère de cours avancé (page perso) | Non coché. L'affichage actuel du chapitre et des pages reste. |
| 20 | Barrer, surligner, brouillon au stylet | Non coché. |
| 24, 25 | Simulation concours, course en groupe | Non cochés. |
| 34, 35, 40 | Coffres, gels de série, gacha | Réponse 3. |
| 36, 38, 39, 43 | Combos, ligue et duels, Noël, ADMIN200 | Non cochés. |
| 47, 49, 50, 53, 54 | Studio de thèmes, marché, couleurs avancées, intro, profil | Non cochés. |
| 56 à 60, 62 à 64, 71, 73, 74 | Groupe avancé, synchro, Supabase, lanceur, animations à haute fréquence, glisser entre écrans, codes d'erreur, bandeau de version, sons | Non cochés. |
| 106 à 111 | Cartes schéma, occlusion, carte de couverture, filtre par source, corrigés depuis l'app, liens vers fiches | Non cochés. 106 et 107 deviennent faciles après la phase 3. |

Les features déjà présentes et cochées (1, 4, 17, 19, 21, 23, 26, 28, 31, 37) restent telles quelles. Elles sont seulement adaptées à `chKey` (phase 1) et à FSRS (phase 2) là où elles en dépendent. Le groupe (55) et l'apparence (66), présents mais non cochés, restent aussi. On ne les retire pas.

---

## 6. Risques et points de vigilance

1. **Format réel de `qcm-base-upc.json` inconnu ici.** Le fichier n'est pas dans le dépôt. Avant la phase 1, il faut vérifier sur un vrai fichier si les numéros de chapitre recommencent à 1 dans chaque matière, et si `tut.chapters` porte la matière. `chKey` est conçu pour les deux cas.
2. **Taille de l'app.** `s1-p1` fait 3 400 lignes. Après le portage, il faut compter environ 7 000 à 8 000 lignes, surtout à cause de Doudou, `bgfx` et la boutique. Ça reste loin des 1,25 Mo de `qcm`. On surveille le temps de démarrage sur iPad.
3. **Images et stockage iPad.** Safari peut effacer les données d'une PWA peu utilisée. Le guide rappelle de faire un export complet avec les images. On affiche la place occupée par les images dans Réglages.
4. **Migration FSRS.** Le rejeu doit être idempotent et ne se faire qu'une fois (marqueur `fsrsMigrated` dans `kv`). On le teste sur un historique fictif de plusieurs milliers de réponses.
5. **`app.js` grossit.** Il fait déjà 930 lignes. Les nouveaux écrans vont dans des modules dédiés (`learn.js`, `shop.js`, `guideui.js`…), branchés par contexte comme `train.js`, pour ne pas reproduire les 197 Ko du `app.js` de `qcm`.
6. **Phrases et textes hérités de l'anatomie.** On cherche « TutAnat », « UE5 », « anatomie », « Sorbonne » et « LAS1 » dans tout le code porté, avant chaque livraison.

---

## 7. Résumé de l'ordre de travail

| Phase | Contenu | Features |
|---|---|---|
| 1 | Chapitres par matière | 101, 102, 2, 3, 30, 15, 29 |
| 2 | Mieux apprendre | 6, 5, 10, 11, 12, 14, 16, 22, 27 |
| 3 | Images dans les QCM | 103, 104, 105 |
| 4 | Récompenses, boutique, Doudou | 41, 33, 32, 42, 51, 52, 48, 44, 45, 46 |
| 5 | Confort | 61, 65, 68, 69, 70 |
| Toutes | Tests | 112 |

Les phases 2 et 3 sont indépendantes l'une de l'autre et peuvent s'inverser si les images sont prioritaires.


## Écarts constatés pendant la réalisation

- **Images hors sauvegarde JSON** : volontaire (poids). Elles se réimportent depuis le dossier d'origine ; c'est écrit dans Réglages, le README et le guide.
- **Mode groupe / serveur** : toujours indexé par le numéro de chapitre (`tut.ch`), le serveur n'étant pas dans ce dépôt. Limite connue : deux matières avec un même numéro y sont confondues.
- **GIF en fond** : affichés tels quels par le navigateur (animés), sans décodeur dédié ; 6 Mo maximum.
- **Doudou** : version compacte (humeur, accessoires, glisser-déposer) ; le « cerveau » de l'original est réduit à `moodFor` et aux répliques.
- **Badges** : seuils d'examen proportionnels (70 % et 100 %) au lieu de 25 / 36 et 36 / 36.
