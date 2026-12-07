# TrueGlide 2026.12.1 — version d'essai (pré-version)

Firmware TRUEGLIDE 2026.12.1, révision 38f9f5353, sur la base Betaflight 2026.12.1 (MSP API 1.49). Modèle STANDARD, 33 cartes : la même liste que TrueGlide 2026.6.2.

## État des cartes
- **SPEEDYBEEF405MINI : essayée.** Essais au banc (carte seule, puis drone complet avec batterie, hélices retirées) et un premier vol de test de 28 s en mode ANGLE sur un drone d'exemple : vol stable, rien dans le journal n'indique un défaut du firmware. Cette validation repose sur ce seul vol court, sans coup de gaz franc.
- **Les 32 autres cartes : version de test, jamais essayées en vrai.** Compilées sans erreur, avec les tests automatiques réussis.

## Avant de flasher
1. Hélices retirées.
2. Avec l'ancien firmware : `diff all`, et garder le texte.
3. Logiciel : TrueGlide Configurator, page d'essai https://jschmiedd.github.io/TrueGlide-Configurator/test-2612/ (elle aussi en essai, comme ce firmware ; fermer les autres onglets TrueGlide, puis Ctrl + F5). La page /app/ ne sait pas encore écrire sur une carte 2026.12.1.
4. Flasher avec « Effacement complet de la puce ». Refuser la restauration proposée, puis coller ses réglages dans le CLI et `save`.

## À savoir
- La ligne `serial` est remplacée par des réglages par fonction (`msp_1_uart`, `rx_uart`, `vtx_uart`, `osd_uart`…). Une ancienne ligne `serial` collée est encore convertie (message « 'serial' is deprecated »). Vérifier ensuite `get _uart` et l'onglet Ports.
- Après un effacement complet, `feature LED_STRIP` revient : `feature -LED_STRIP`, `save` si la carte n'a pas de LED.
- Constaté une fois à l'essai : batterie branchée après l'USB, la carte a compté une seule cellule. Brancher la batterie avant l'USB, et vérifier le nombre de cellules dans l'OSD.
- Les commandes aux manches de Betaflight (menu OSD, trims) restent actives quand le drone est désarmé : un manche à la fois, jamais en coin.
- Premier vol : terrain dégagé, mode ANGLE, stationnaire bas et court, puis lire le journal Blackbox.

## Fichiers
Un fichier .hex par carte, et l'archive `trueglide-STANDARD-2026.12.1-38f9f5353.tar.xz` (les 33 fichiers). Compilés par la CI n° 46 du dépôt. Empreintes SHA-256 :

```
7aa7fe04ce84d8d9b91e35262973630dbc3f13d16dcc695887d26d5490fad4fe  trueglide_2026.12.1_AT32F435G_JHEF435.hex
4b88aa102b67a60cd1fd40cb734fc9eb17ccc4e6f43e0c9c1131d868f8d2d169  trueglide_2026.12.1_STM32F405_BETAFPVF405.hex
d2a8582ee2feb0b979b14539b37844080db32148310c22f7c41542fc71fc8d67  trueglide_2026.12.1_STM32F405_FLYWOOF405S_AIO.hex
492d5ee3745576f723b6aeac61fdef9273ad198394bfc6ebad7d957846b00437  trueglide_2026.12.1_STM32F405_GEPRCF405.hex
d896ba1d2360ea69efce4b79ec7b0aa5d8916e1ec62759ff6e56462482c2a195  trueglide_2026.12.1_STM32F405_JHEF405PRO.hex
3b470e69870954c538be6e6c2f9b45b4e7c40d86b9c19b37f690ae2e131fa056  trueglide_2026.12.1_STM32F405_MAMBAF405US.hex
60d9cfc1bd9035b1c68099419002a5eeb5560bd564972f39edec80ad22f89b5a  trueglide_2026.12.1_STM32F405_MATEKF405SE.hex
bb3c41b9d490674ab8c14c18574d93047aab3e5c30fa1b04d33b18b07d9b276c  trueglide_2026.12.1_STM32F405_SPEEDYBEEF405AIO.hex
d436241466b67c05e30f795cd956bb99e8620b01d58383dae087777ddb54eb73  trueglide_2026.12.1_STM32F405_SPEEDYBEEF405MINI.hex
b23037f15ed6368866183c3f5fb960e603ff7b81ec905af11e34a7e605e7fc0e  trueglide_2026.12.1_STM32F405_SPEEDYBEEF405V3.hex
a1f198556ddbd89038f93e6f4e595a13720999c08cfa576f7eda61503c54139c  trueglide_2026.12.1_STM32F405_SPEEDYBEEF405V4.hex
f2ece1ec4c4ee3564583ce49c55b0c2de2121a078f0aa59253fb4fb262134f73  trueglide_2026.12.1_STM32F411_BETAFPVF4SX1280.hex
6bad8b04260c0f8e3e40e6e7798806bfe20d296b9c20f5db705a684144d5d62a  trueglide_2026.12.1_STM32F722_FOXEERF722V4.hex
cb2aa6201b890cde83359656acd0048230145c1a56eaaa17d27d439fcd642195  trueglide_2026.12.1_STM32F722_GEPRCF722.hex
1014bf5346a99eee293002b8ab3ed95a2aa6ba88f9e7ad978266e94bd6ab6f50  trueglide_2026.12.1_STM32F722_HAKRCF722.hex
2c9336ff68a68dc2b673333b2078b7dc8cf62e79b58ef6e075883e3ff9c0ea13  trueglide_2026.12.1_STM32F722_HOBBYWING_XROTORF7CONV.hex
5bcd42386ba1c79cfe6890b450121b47425ca966fd7b1147f7a7ae7e7f766aa8  trueglide_2026.12.1_STM32F722_IFLIGHT_BLITZ_F722.hex
f63b05c360048b8a8e163c1157dd50c3589ccdd95ccf0e00f9e8c74a4690e38e  trueglide_2026.12.1_STM32F722_MAMBAF722.hex
a022458c9c5863c36a074c042a3c4ebe602f7ec15d1c55f5252e77df6e1d4325  trueglide_2026.12.1_STM32F722_MATEKF722SE.hex
11c6bd6494db09dac9e4b81158404bbe57e1590862c7740a36b928e0a3690b86  trueglide_2026.12.1_STM32F722_SPEEDYBEEF7MINI.hex
79ac7f0949916d4a27c490e48ba3a81ad6f3a15d9ad9fb2df81b60cfb069dfb9  trueglide_2026.12.1_STM32F722_SPEEDYBEEF7V3.hex
aac904b7892daf5d0230f7aeb8cb9b3ff9c562aa423c2defd35eb179e335eb13  trueglide_2026.12.1_STM32F722_TMOTORF7.hex
5b78c9d672d7f49a5fdb71bff54ce2f3b33996d34749a428e16abf17fe6c60db  trueglide_2026.12.1_STM32F722_TMOTORVELOXF7SE.hex
0fc026475b87050d5b85a2fd4d7889d4515b4988d3cd4f92708906abc31d8f47  trueglide_2026.12.1_STM32F745_FLYWOOF745.hex
7e1b34deb0670098e7a923606d1dfe279528be8fca66f702b3be46ba11d0b4a3  trueglide_2026.12.1_STM32H743_DAKEFPVH743.hex
2f46cd9b28ffe0e786bb056b8718b419c84fdceb204555841f5f336621319661  trueglide_2026.12.1_STM32H743_FOXEERH743.hex
2715e740cb18c4c069ddaf74d22147e9744495b0c190a37631ebaa7c750f3484  trueglide_2026.12.1_STM32H743_IFLIGHT_BLITZ_H7_PRO.hex
c7eba2c4fc83d74fd07cc2ec828ade662b386760ffb1df969bdfc9be312952bc  trueglide_2026.12.1_STM32H743_KAKUTEH7.hex
f90f98b5440beec27f4c52cf2a247eee51e1440b3f82041a694be888a49ef5c6  trueglide_2026.12.1_STM32H743_KAKUTEH7MINI.hex
c50b0bdaeced5ac2d3fecdcf7475222ba27dccd5aac7b8c152890e1d42de21c7  trueglide_2026.12.1_STM32H743_KAKUTEH7V2.hex
8319ee211a8dc8a2c73c832164a9a6f9c2f6f402835df182a27e56c58492c380  trueglide_2026.12.1_STM32H743_MAMBAH743.hex
3a248e94c9e1d74369bbc2062a78c0a450d62f3f2c70699ec4e5ef4319083d46  trueglide_2026.12.1_STM32H743_MATEKH743.hex
8ff5057af29c7a0c1077f56d4dfb6119120c8962e8afaf87dc21c050b64a01db  trueglide_2026.12.1_STM32H743_SKYSTARSH7HD.hex
```
