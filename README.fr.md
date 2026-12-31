# NarrowbandStarless

**Un script PixInsight qui applique le même pipeline linéaire à chaque master bande étroite.**
Choisis tes images SII, Ha et OIII, coche les outils, clique *Exécuter* : chaque canal passe par le
retrait de gradient, BlurXTerminator, StarXTerminator et NoiseXTerminator, l'un après l'autre, avec
les mêmes réglages. Les images sources ne sont jamais modifiées.

*English version: [README.md](README.md)*

Conçu pour la chaîne de traitement de l'auteur (masters issus de CommonCrop, puis ce script, puis
la combinaison SHO). Partagé tel quel.

Le script et son dépôt de mises à jour sont signés avec mon identité de développeur certifié PixInsight
(Certified PixInsight Developer), `jps-34`.

## Ce qu'il fait

Pour chaque canal coché, sur une copie de l'image choisie :

1. **Retrait de gradient**, avec MultiscaleGradientCorrection et la base MARS sur le Ha, et à l'aide de l'image Ha
   sur le SII et l'OIII.
2. **BlurXTerminator** : déconvolution.
3. **StarXTerminator** : retrait des étoiles (avec, en option, une image séparée des étoiles).
4. **NoiseXTerminator** : réduction du bruit, avec des bords d'image propres.
5. **Auto STF** (optionnel, activé par défaut) : une STF automatique liée sur chaque résultat et
   chaque modèle de fond, pour que les images s'ouvrent prêtes à examiner. Affichage seulement : les
   pixels ne sont pas modifiés. Les images d'étoiles ne sont pas concernées (RC Astro déconseille
   de les étirer automatiquement).

Chaque outil est lancé seul (pas de ProcessContainer), avec la durée de chaque étape dans la console
et *Pause/Abort* pris en compte entre deux étapes. Les résultats s'appellent `Starless_SII`,
`Starless_Ha` et `Starless_OIII` par défaut (modifiables). Les fenêtres annexes s'appellent
`Background_<canal>` (modèle de gradient, en option) et `Stars_<canal>` (StarXTerminator *Generate Star
Image*). Les copies gardent les mots-clés FITS et la solution astrométrique de leur source.

**Laisse une image Ha choisie, même si tu ne la traites pas** : le retrait de gradient du SII et de l'OIII s'en sert.
Elle doit être alignée sur les autres et avoir les mêmes dimensions.

## Prérequis

| Élément | Version |
|---|---|
| PixInsight | 1.9.6 et suivants, à jour |
| BlurXTerminator, StarXTerminator, NoiseXTerminator | RC Astro, licences à part |
| StarNet2 | optionnel, seulement pour *Plus de précision* ; carte graphique fortement conseillée |

Seuls les outils activés doivent être installés.

Recommandé, pour le retrait de gradient du Ha :

| Élément | Rôle |
|---|---|
| Base MARS (fichiers `.xmars`) | référence du ciel de MultiscaleGradientCorrection |
| Catalogue Gaia DR4/SP ou DR3/SP (fichiers XPSD locaux) | calibration du flux |
| Catalogue Gaia DR4 ou DR3 (fichiers XPSD locaux), ou connexion internet | ImageSolver ; avec seulement une base DR4/SP ou DR3/SP locale, ImageSolver s'en sert avant d'aller en ligne |

## Installation

### Par le dépôt de mises à jour PixInsight (recommandé)

1. *Resources > Updates > Manage Repositories*, ajouter
   `https://jps-34.github.io/NarrowbandStarless/`
2. *Resources > Updates > Check for Updates*, puis redémarrer PixInsight.
3. Le script apparaît dans *Script > JPS > NarrowbandStarless* (*Script > Utilities* jusqu'à la 1.0.1).

Le dépôt et le script sont signés avec l'identité `jps-34`. Si PixInsight signale une **identité de
signature inconnue** (*unknown code signing identity*), installe d'abord la mise à jour de PixInsight
(*Check for Updates*, redémarrage), puis relance la recherche de mises à jour.

### Manuelle

Télécharger `scripts/NarrowbandStarless.js`, puis le lancer par *Script > Execute Script File*, ou
ajouter son dossier par *Script > Feature Scripts > Add* pour l'avoir dans *Script > JPS*. Garde
`NarrowbandStarless.xsgn` à côté, pour que sa signature soit vérifiée.

### Base MARS (recommandée, à faire une seule fois)

1. Avec ton compte PixInsight, télécharge les fichiers MARS (`.xmars`) sur la
   [PixInsight Software Distribution](https://pixinsight.com/dist/) : la version courante des données,
   plus le fichier complémentaire `MARS-u` s'il est proposé. Le projet : [MARS](https://pixinsight.com/mars/).
2. Range-les dans un dossier à toi, hors du dossier d'installation de PixInsight, qui est remplacé à
   chaque réinstallation.
3. Dans PixInsight, ouvre *Process > MultiscaleGradientCorrection*, clique sur la clé à molette
   (préférences), *Default MARS Database Files*, ajoute les fichiers `.xmars` et valide.
4. Configure une base Gaia spectrophotométrique locale (DR4/SP ou DR3/SP, celle de SPCC) dans les
   préférences du process *Gaia*.

## Prise en main

1. Ouvrir les trois **masters linéaires avec étoiles** (par exemple `SII_crop`, `Ha_crop`,
   `OIII_crop`). Le script présélectionne les images dont le nom contient SII, Ha ou OIII.
2. Vérifier l'image de chaque canal dans le groupe *Images* ; décocher un canal pour l'ignorer. Laisser
   une image Ha choisie : elle guide le retrait de gradient du SII et de l'OIII.
3. Cocher les outils à lancer. Garder *Travailler sur une copie* pour laisser les sources intactes.
4. *Exécuter*. L'avancement et les durées s'affichent dans la Process Console.

Les réglages sont mémorisés d'une session à l'autre. *Réinitialiser* remet les valeurs par défaut en
gardant les images choisies. Glisser le triangle *New Instance* sur le bureau enregistre tous les
réglages et les noms d'images dans une icône de process ; un double-clic sur l'icône rouvre le
dialogue avec ces réglages.

## Réglages

L'interface est en anglais ou en français (menu *Langue / Language*). **Les réglages des outils
gardent les noms utilisés par les outils eux-mêmes**, dans les deux langues, pour s'y retrouver un
pour un.

Le *Mode avancé* affiche :

| Outil | Réglages |
|---|---|
| Retrait de gradient | Méthode du Ha (MultiscaleGradientCorrection / GradientCorrection), méthode de l'OIII (guidé par le Ha / MultiscaleGradientCorrection / moyenne des deux), Afficher le modèle de gradient |
| MultiscaleGradientCorrection | ImageSolver même si l'image est déjà résolue (activé par défaut), largeur de tes filtres (Bandwidth) et courbe QE de ton capteur (calibration du flux), Gradient scale, Structure separation, Model smoothness, Edge correction, Edge aggressiveness |
| BlurXTerminator | Correct Only, Sharpen Stars, Adjust Star Halos, Automatic PSF, PSF Diameter, Sharpen Nonstellar |
| StarXTerminator | Generate Star Image, Unscreen Stars, Afficher les filaments récupérés (*Plus de précision*) |
| Auto STF | Shadows clipping (-2.80 par défaut, en MAD normalisées), Target background (0.25 par défaut) |
| NoiseXTerminator | Intensity/color separation, Frequency separation, puis uniquement les réglages utilisés par ce mode (Denoise ; Denoise HF / LF ; Denoise HF / LF intensity et color), Frequency scale, Detail, Iterations |

Remarques :

* **Masters drizzle 2x.** Uniquement si tes masters sont déjà en drizzle 2x : les étoiles sont retirées en 2x et le résultat a
  les dimensions d'un master normal. Décoche l'option pour garder la taille 2x. Les masters sont reconnus grâce à leur
  historique PixInsight : une image refaite par un autre logiciel est traitée comme un master normal.
* **OIII sans Ha.** Si une zone riche en OIII et pauvre en Ha perd de la lumière, essaie *Moyenne des deux* pour le gradient de
  l'OIII.
* **Petites étoiles.** Le dialogue affiche la largeur des étoiles. Sous 2,5 pixels, un master drizzle 2x donne un retrait plus
  propre.
* **Plus de précision (expérimental).** StarXTerminator peut retirer de fins filaments de nébuleuse avec les étoiles ; cette
  option les récupère. Elle est faite pour les champs riches en filaments. Compare avec le résultat normal. *Afficher les
  filaments récupérés* ouvre une fenêtre `Filaments_<canal>` avec uniquement ce qui a été ajouté : tout ce qui est noir n'a
  pas été modifié.
* NoiseXTerminator *Intensity/color separation* ne fonctionne que sur une image couleur
  (documentation RC Astro). Désactivé par défaut, car les masters SII, Ha et OIII sont
  monochromes.
* StarXTerminator *Unscreen Stars* est prévu pour les images étirées ; RC Astro déconseille de
  l'utiliser sur des données linéaires.

## Licence

Copyright (c) 2026 Jacques Pouyaud. Publié sous
[licence publique générale GNU, version 3 ou ultérieure](LICENSE) (GPL-3.0-or-later) : il peut être
utilisé, étudié, partagé et modifié ; toute œuvre distribuée qui intègre ce code doit être publiée
sous la même licence, avec son code source. Les versions jusqu'à 1.0.0 ont été publiées sous licence
MIT, qui reste valable pour les copies de ces versions.

**Demande de crédit.** En cas de reprise de la méthode ou du code de NarrowbandStarless, dans un
script, une application ou un tutoriel, merci de le citer par son nom avec un lien vers ce dépôt.
C'est une demande, pas une condition de la licence ; quand le code lui-même est repris, la GPL
impose déjà de conserver la mention de copyright.

## Crédits

*Code écrit par Claude (Anthropic), sous la direction de Jacques Pouyaud, qui a défini le besoin,
l'a testé sur ses propres données et en a validé les résultats.*
