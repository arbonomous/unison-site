# unison-site

Public landing page, installer script, update manifests, and automated release workflows for **Unison**.

> **Important:** The `beta-1` GitHub release is read directly by installed macOS and Windows Unison apps for update checks and downloads. **Do not rename or delete the `beta-1` release** or break its stable asset URLs.

## Repository Layout

```
├── index.html                           # Public landing page & interactive Build 63 preview
├── styles.css                           # macOS Sequoia-inspired dark/translucent styling
├── app.js                               # Live update.json hydration, clipboard & preview logic
├── install.sh                           # SHA-256 verified macOS DMG installer
├── assets/
│   └── unison-icon.svg                  # Vector Unison app mark
└── .github/workflows/
    ├── pages.yml                        # GitHub Pages static deployment on push to main
    ├── publish-dmg.yml                  # macOS universal DMG + update.json publisher
    └── publish-windows.yml              # Windows x64 Setup .exe + update-windows.json publisher
```

## Landing Page & GitHub Pages

The static site (`index.html`, `styles.css`, `app.js`, `assets/unison-icon.svg`, and `install.sh`) deploys automatically via [`.github/workflows/pages.yml`](.github/workflows/pages.yml) on pushes to `main` (or manual `workflow_dispatch`) using:

- `actions/configure-pages`
- `actions/upload-pages-artifact` (from a staged `_site/` directory with `.nojekyll`)
- `actions/deploy-pages`

### GitHub Pages Repository Setup

1. Open **Settings → Pages** in `arbonomous/unison-site`.
2. Set **Source** to **GitHub Actions**.
3. Push to `main` (or run the **pages** workflow manually) to publish the site.

### Live Manifest Behavior

`app.js` fetches `https://github.com/arbonomous/unison-site/releases/download/beta-1/update.json` (plus `update-windows.json` and release asset metadata) to display current version/build/size details, gracefully falling back to static defaults (`1.0.3` build `63`) when offline or if browser CORS blocks release redirects.

## macOS Terminal Installer (`install.sh`)

```sh
curl -fsSL https://raw.githubusercontent.com/arbonomous/unison-site/main/install.sh | bash
```

What [`install.sh`](install.sh) does:
1. Fetches `beta-1/update.json`, verifies the download URL points strictly to `https://github.com/arbonomous/unison-site/...`, and downloads `Unison.dmg` to a temporary directory.
2. Verifies the SHA-256 digest of `Unison.dmg` (against `update.json` or the `beta-1` GitHub Release API asset digest) and runs `hdiutil verify`.
3. Mounts `Unison.dmg`, copies `Unison.app` cleanly into `/Applications` via `ditto`, and unmounts/deletes all temporary files via a `trap` on `EXIT INT TERM`.
4. Prints honest Gatekeeper instructions for ad-hoc signed beta builds (**System Settings → Privacy & Security → Open Anyway**) without ever disabling Gatekeeper.

## Release Publish Workflows (`beta-1`)

Both platform pipelines are triggered via `repository_dispatch` from the private source repository (`arbonomous/unison`) or manually via `workflow_dispatch`.

### macOS (`publish-dmg.yml`)

- **Trigger:** `repository_dispatch` (`event_type: publish-dmg`) with `client_payload: { dmg_url, build }`, or `workflow_dispatch`.
- **Guard:** Skips if `build <= live .build` in `beta-1/update.json`.
- **Assets uploaded to `beta-1`:**
  1. `Unison.dmg` (uploaded first)
  2. `update.json` (uploaded second so clients never see an un-downloadable release)

### Windows (`publish-windows.yml`)

- **Trigger:** `repository_dispatch` (`event_type: publish-windows`) with `client_payload: { installer_url, build }`, or `workflow_dispatch` (matching `arbonomous/unison`'s `build-windows.yml`).
- **Guard:** Validates numeric `build` (`1..1000000`) and skips if `build <= live .build` in `beta-1/update-windows.json`.
- **Verification & Manifest:** Unzips the artifact, verifies the `*Setup.exe` size (`>= 10,000,000` bytes), normalizes its asset name to `Unison-Windows-Setup.exe`, computes its 64-char lowercase SHA-256 checksum, and writes `update-windows.json` matching `windows/src/updater.js`:
  ```json
  {
    "version": "1.0.0-beta.4",
    "build": 4,
    "architecture": "x64",
    "status": "beta",
    "sha256": "<64-char-hex>",
    "url": "https://github.com/arbonomous/unison-site/releases/download/beta-1/Unison-Windows-Setup.exe"
  }
  ```
- **Assets uploaded to `beta-1`:**
  1. `Unison-Windows-Setup.exe` (uploaded first)
  2. `update-windows.json` (uploaded second)

## Beta & Licensing Note

Unison is unofficial beta software (not affiliated with Apple, Telegram, or WhatsApp). Public macOS builds are ad-hoc signed (not Developer ID notarized) and Windows builds are unsigned NSIS x64 installers.
