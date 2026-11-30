import os
import sys
import zipfile

ROOT = os.getcwd()
OUT_ZIP = sys.argv[1] if len(sys.argv) > 1 else "/tmp/VANGUARD_OPS_APK_GITHUB_ACTION.zip"

INCLUDE_FILES = [
    "package.json",
    "tsconfig.json",
    "vite.config.ts",
    "index.html",
    "capacitor.config.json",
    "server.ts",
    "metadata.json",
    ".env.example",
    ".gitignore",
    "ASSET_INTEGRATION_REPORT.md",
    "APK_BUILD_GUIDE.md",
    ".github/workflows/build-android-apk.yml",
]

INCLUDE_DIRS = [
    "src",
    "public",
    "GAME_ASSETS",
    "scripts",
]

os.makedirs(os.path.dirname(OUT_ZIP), exist_ok=True)
tmp_zip = OUT_ZIP + ".tmp"

with zipfile.ZipFile(tmp_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=3) as zf:
    for rel in INCLUDE_FILES:
        full = os.path.join(ROOT, rel)
        if os.path.isfile(full):
            zf.write(full, rel)

    for d in INCLUDE_DIRS:
        base = os.path.join(ROOT, d)
        if not os.path.isdir(base):
            continue
        for dp, _, fns in os.walk(base):
            for fn in sorted(fns):
                full = os.path.join(dp, fn)
                rel = os.path.relpath(full, ROOT)
                zf.write(full, rel)

os.replace(tmp_zip, OUT_ZIP)
print(f"Created {OUT_ZIP}: {os.path.getsize(OUT_ZIP) / 1024 / 1024:.2f} MB")
