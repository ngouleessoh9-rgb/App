# Guide de compilation APK Android via GitHub Actions — Vanguard Strike FPS

## Archives disponibles
- **`VANGUARD_OPS_APK_GITHUB_ACTION.zip`** (`/api/apk-project.zip`) : Projet complet prêt à pousser sur GitHub pour compiler un APK Android autonome (avec `GAME_ASSETS/` inclus).
- **`VANGUARD_OPS_APK_SLIM_GITHUB_ACTION.zip`** (`/api/apk-project.zip?mode=slim`) : Projet léger (~1 Mo sans `GAME_ASSETS/`) qui télécharge les ressources 3D depuis votre dépôt GitHub dédié.
- **`VANGUARD_GITHUB_ASSETS_PACK.zip`** (`/api/github-assets-pack.zip`) : Pack des ressources 3D/Audio (`GAME_ASSETS/` + workflow Release) à héberger sur votre compte GitHub.

## Étapes pour générer l'APK sur GitHub
1. Téléchargez l'archive souhaitée depuis le bouton **PROJET APK (.ZIP)** dans le menu principal ou dans **Paramètres**.
2. Extrayez l'archive et poussez les fichiers (y compris `.github/workflows/`) vers un dépôt GitHub.
3. Dans l'onglet **Actions** de GitHub, lancez **Build Android APK (Vanguard Ops FPS)** (ou poussez sur `main`).
   - Optionnel : renseignez `github_assets_repo` (ex. `moncompte/vanguard-game-assets`) et choisissez `bundle_assets_in_apk` (`true` = APK autonome hors-ligne, `false` = APK léger connecté à GitHub CDN).
4. Une fois terminé, téléchargez l'artefact **`vanguard-ops-fps-apk`** contenant `app-debug.apk`.
5. Dans l'application Android, l'écran **Paramètres** permet aussi de changer à chaud l'URL du serveur Multijoueur/Battle Royale (`VITE_SERVER_URL`) et votre dépôt GitHub de ressources sans recompiler.
