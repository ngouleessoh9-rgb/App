# Guide Stockage & Téléchargement Direct depuis GitHub (`GAME_ASSETS`)

## Pourquoi ce système existe ?
Les déploiements Cloud / AI Studio imposent une limite maximale de **250 Mo** par application.
En plus d'avoir déjà optimisé et nettoyé le projet local pour qu'il reste **sous ~135 Mo**, vous pouvez externaliser ou compléter vos ressources 3D lourdes (`GAME_ASSETS/`) directement sur **votre compte GitHub** afin que l'application web et l'APK Android les téléchargent automatiquement depuis GitHub / jsDelivr CDN.

---

## Étape 1 : Créer le dépôt GitHub de ressources
1. Téléchargez **`VANGUARD_GITHUB_ASSETS_PACK.zip`** depuis le menu **Paramètres** du jeu (ou `/api/github-assets-pack.zip`).
2. Sur votre compte GitHub, créez un nouveau dépôt **Public**, par exemple : `vanguard-game-assets`.
3. Décompressez l'archive et poussez son contenu (`GAME_ASSETS/` + `.github/workflows/publish-assets-release.yml`) sur la branche `main` de ce dépôt :
   ```bash
   git init
   git add .
   git commit -m "Upload Vanguard Strike 3D GAME_ASSETS"
   git branch -M main
   git remote add origin https://github.com/VOTRE_COMPTE/vanguard-game-assets.git
   git push -u origin main
   ```

> **Note taille GitHub** : chaque fichier dans `GAME_ASSETS/` fait moins de 25 Mo (bien en dessous de la limite GitHub de 100 Mo par fichier).

---

## Étape 2 : Connecter le dépôt à l'application (Sans recompiler !)
Dans l'application (**Paramètres -> Stockage Ressources GitHub**) :
- Saisissez simplement **`VOTRE_COMPTE/vanguard-game-assets`** (ou l'URL complète `https://cdn.jsdelivr.net/gh/VOTRE_COMPTE/vanguard-game-assets@main/GAME_ASSETS`).
- Cliquez sur **TESTER & ACTIVER**.
- L'application vérifiera immédiatement la connexion HTTP 200 avec GitHub, puis chargera les modèles `.glb`, textures PBR, HDRIs et sons `.ogg` directement depuis GitHub CDN (avec repli automatique local en cas de coupure réseau).

---

## Étape 3 : Compilation APK Android ultra-légère ou autonome
Dans `.github/workflows/build-android-apk.yml`, vous pouvez déclencher la compilation avec :
- **`github_assets_repo`** (ex: `VOTRE_COMPTE/vanguard-game-assets`) :
  - Option 1 (`bundle_assets = true`) : GitHub Actions télécharge `GAME_ASSETS/` depuis votre dépôt de ressources pendant la compilation pour produire un APK 100% hors-ligne.
  - Option 2 (`bundle_assets = false`) : L'APK compilé reste très léger (~10 Mo) et télécharge dynamiquement toutes les ressources 3D/Audio depuis votre compte GitHub au démarrage.

---

## Configuration côté Serveur (`.env`)
Pour héberger l'application elle-même en mode ultra-léger (< 5 Mo sans `GAME_ASSETS/` local) :
```env
GITHUB_ASSETS_BASE_URL="https://cdn.jsdelivr.net/gh/VOTRE_COMPTE/vanguard-game-assets@main/GAME_ASSETS"
VITE_GITHUB_ASSETS_BASE_URL="https://cdn.jsdelivr.net/gh/VOTRE_COMPTE/vanguard-game-assets@main/GAME_ASSETS"
```
Le serveur Express (`/GAME_ASSETS/*`) téléchargera et mettra en cache à la volée tout fichier manquant localement depuis votre compte GitHub.
