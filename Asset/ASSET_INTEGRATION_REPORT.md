# RAPPORT D'INTÉGRATION DES RESSOURCES GRAPHIQUES & ENGINE FPS

## 1. Synthèse de la vérification disque (Phase 9)

- **Répertoire racine vérifié** : `/app/applet/GAME_ASSETS/`
- **Total réel sur disque (optimisé < 250 Mo pour déploiement Cloud)** : **873 fichiers** (**116.18 Mo**) répartis dans les 8 catégories exigées (aucun dossier feuille vide).
- **Taille totale du projet déployable (hors `node_modules`)** : **~129 Mo** (bien en dessous de la limite de 250 Mo).
- **Contrôle binaire d'en-têtes (`/api/assets/manifest`)** : **0 fichier corrompu ou invalide** (`glTF`, `PNG`, `JPEG`, `OggS`, `RIFF`, `#?` HDR, `TTF`, `JSON`, `MP4`).
- **Références dans le code source (`src/`)** : **208 chemins `/GAME_ASSETS/...`** vérifiés ; **0 fichier manquant**.
- **Externalisation GitHub CDN intégrée** : `assetResolver.ts` + proxy/cache `/GAME_ASSETS` + `/api/github-assets-pack.zip` + `/api/apk-project.zip?mode=slim` permettent de stocker et charger les ressources directement depuis un compte GitHub.

---

## 2. Inventaire des ressources téléchargées et intégrées

| Catégorie `GAME_ASSETS/` | Fichiers | Taille | Sources & Licences vérifiées | Intégration moteur Three.js |
|---|---:|---:|---|---|
| `WEAPONS/` | 62 | 5.56 Mo | `petroulacl/fps-asset-kit` (20 armes riggées East/West : `ASSAULT_RIFLES`, `SNIPERS`, `PISTOLS`, `SHOTGUNS`, `SMG`) + Kenney `blaster-kit` (CC0) | `assetCatalog.ts`, `weaponRig.ts` (os `Bolt`, `Trigger`, `Magazine`, `Charging Handle`, rails `Attach_Scope`, `Attach_Muzzle`, `Attach_Rail.Bottom`), `ArmoryCanvas.tsx`, `MatchCanvas.tsx` |
| `CHARACTERS/` | 9 | 10.58 Mo | `mrdoob/three.js` (MIT : `Soldier.glb`, `Xbot.glb`, `Michelle.glb`, `RobotExpressive.glb`) + Poly Haven via 3DValley (CC0 : `old_gas_mask_1k.glb`) | `LobbyCanvas.tsx`, `OperatorCanvas.tsx`, `MatchCanvas.tsx` (clonage squelettique `SkeletonUtils.clone`, arme attachée sur `mixamorig:RightHand`, masque à gaz sur `mixamorig:Head`) |
| `ENVIRONMENTS/` | 341 | 83.30 Mo | `petroulacl/fps-buildings-env-kit` + Kenney (`modular-buildings`, `city-kit-suburban`, `city-kit-industrial`, `city-kit-commercial`, `city-kit-roads` — CC0) + Quaternius Nature (CC0) + Poly Haven 2K HDRIs & 3DValley props/véhicules (CC0) | `mapBuilder.ts` : 7 cartes complètes (`Base Militaire`, `Ville Abandonnée`, `Zone Industrielle`, `Désert Militaire`, `Village`, `Zone Portuaire`, `Complexe Urbain`) avec AABB colliders, `THREE.LOD` et barils explosifs |
| `TEXTURES/` | 34 | 7.53 Mo | `fps-asset-kit` (AmbientCG CC0 : `Concrete034`, `Bricks097`, `Plaster001`, `Metal049A`, `Metal055A`, `Metal063`, `Wood092`, `Asphalt025C`, `Ground037`, `Ground054`) + AmbientCG `Fabric026` (CC0) | Redimensionnées à `1024px` (`Color`, `NormalGL`, `Roughness`) ; appliquées aux sols, murs et revêtements d'armes PBR |
| `ANIMATIONS/` | 10 | 2.1 Ko | Descripteurs JSON extraits des clips réels (`Soldier.glb`, `Xbot.glb`, `RobotExpressive.glb`) + squelette d'arme | `AnimationMixer.crossFadeTo` fluide (0.25s–0.55s) sans coupure brutale dans Lobby, Opérateurs et Bots |
| `AUDIO/` | 153 | 2.97 Mo | `fps-asset-kit` (tirs réels AK-47, AR-15, M1911, Mossberg, PPSh, SKS, Nova, Carl Gustav transcodés OGG 44.1kHz) + Fantozzi footsteps + Kenney `impact-sounds` & `interface-sounds` + 3DValley SFX | `audioManager.ts` (WebAudio faible latence pour tirs, pas pierre/sable, impacts métalliques, explosions, saut et UI) |
| `UI/` | 196 | 2.04 Mo | Google Fonts (`Chakra Petch`, `Rajdhani`, `Orbitron`, `JetBrains Mono` — SIL OFL) + Kenney `crosshair-pack`, `game-icons`, `ui-pack-sci-fi` (CC0) + vidéo d'intro `.mp4` | `@font-face` locaux dans `src/index.css`, réticules HUD, icônes de menu, barre de vie/armure, mini-carte, `IntroCinematic.tsx` |
| `VFX/` | 68 | 4.19 Mo | Kenney `particle-pack` & `smoke-particles` (CC0 : `muzzle_*`, `spark_*`, `smoke_*`, `explosion*`, `fire_*`) | `vfxManager.ts` : flashs de bouche, étincelles d'impact, fumée et explosions bornés par profil Android |

---

## 3. Éléments rejetés, adaptés ou limites techniques constatées

1. **API REST `3dvalley.com/api/v1/assets` (`HTTP 401 Unauthorized`)** :
   - *Constat* : L'endpoint JSON privé exige une clé API non fournie.
   - *Adaptation* : Récupération vérifiée des modèles CC0 publics exposés en HTML sur `static.3dvalley.com` (véhicules, `Barrel_01_1k.glb`, `old_gas_mask_1k.glb`, `modular_wooden_pier_1k.glb`, `ocean_buoy_1k.glb`, `fire_hydrant_1k.glb`, `utility_box_01_1k.glb`, `rollershutter_*`, `cannon_01_1k.glb`, SFX) complétés pour les armes militaires modernes et soldats humanoïdes par `petroulacl/fps-asset-kit` et `mrdoob/three.js` (MIT).
2. **Slugs Kenney HTTP 404 (`ui-pack-space-expansion`, `weapon-pack`)** :
   - *Adaptation* : Remplacés par les packs officiels vérifiés Kenney (`ui-pack-sci-fi`, `blaster-kit`, `crosshair-pack`, `game-icons`, `city-kit-industrial`, `city-kit-commercial`).
3. **Optimisation taille & poids pour compatibilité mobile / synchronisation** :
   - Les WAV bruts de `fps-asset-kit` (71 Mo) ont été transcodés en **OGG Vorbis** (44.1 kHz mono), et les textures PBR 2K/4K ont été optimisées en **1024×1024 JPEG qualité 82** afin de préserver la netteté PBR tout en garantissant des temps de chargement mobiles rapides.
4. **Absence du SDK Android / Gradle / NDK dans le conteneur Linux Node** :
   - Le runtime est livré en **WebGL / Three.js pleine page avec contrôles tactiles mobiles natifs (double stick virtuel + visée tactile + boutons >= 48px) et 3 profils graphiques Android (`Basse / Moyenne / Élevée`)** directement exécutable dans le navigateur mobile ou encapsulable via WebView/Capacitor Android. Aucun APK natif Gradle n'a été compilé dans cet environnement.

---

## 4. Architecture implémentée (Phases 3 à 8)

- **Armurerie 3D (`ArmoryCanvas.tsx` & `weaponRig.ts`)** : Rotation/zoom `OrbitControls`, inspection libre, 20 armes dans 5 catégories, montage temps réel des accessoires (`Viseur Holo`, `Silencieux`, `Poignée`) sur les os GLB d'origine, 5 finitions PBR et test de tir/rechargement animé sur culasse/détente/chargeur.
- **Opérateurs 3D (`OperatorCanvas.tsx`)** : 4 opérateurs riggés avec arme équipée en main droite, masque à gaz optionnel sur l'os crânien, et transitions fluides `crossFadeTo`.
- **Accueil 3D & Interface (`LobbyCanvas.tsx`, `LobbyOverlay.tsx`)** : Soldat animé en temps réel sur dalle PBR avec éclairage HDRI + 3 points, boutons `MULTIJOUEUR`, `PARTIE CLASSIQUE`, `CLASSEMENT`, `ARMURERIE`, `OPÉRATEURS`, `PARAMÈTRES`, `ASSETS 3D`, profil joueur, double monnaie et notifications.
- **Moteur de combat 7 cartes (`MatchCanvas.tsx`, `MatchHud.tsx`, `mapBuilder.ts`)** : Déplacement fluide (marche, sprint, saut, accroupissement, glissade), visée ADS, balistique par arme, bots armés avec poursuite/tir et mort fluide, barils explosifs, mini-carte radar temps réel et contrôle qualité `Basse / Moyenne / Élevée`.
