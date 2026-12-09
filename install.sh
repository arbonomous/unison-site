#!/usr/bin/env bash
# Unison macOS beta installer.
# Fetches update.json from beta-1, downloads Unison.dmg from the trusted
# GitHub release URL, verifies SHA-256 integrity, mounts and copies
# Unison.app into /Applications, cleans up temp/mount cleanly via trap,
# and prints honest Gatekeeper instructions (never disables Gatekeeper).
set -euo pipefail

REPO="arbonomous/unison-site"
TAG="beta-1"
MANIFEST_URL="https://github.com/${REPO}/releases/download/${TAG}/update.json"
RELEASE_API_URL="https://api.github.com/repos/${REPO}/releases/tags/${TAG}"
APP_DEST="/Applications/Unison.app"

SKIP_SHA256=0
for arg in "$@"; do
  case "$arg" in
    --skip-sha256) SKIP_SHA256=1 ;;
    -h|--help)
      cat <<'USAGE'
Usage: install.sh [--skip-sha256]

Fetches the latest Unison macOS beta manifest, verifies the DMG SHA-256 digest,
and installs Unison.app into /Applications.

Options:
  --skip-sha256   Allow installation if GitHub API digest lookup is unavailable
                  (DMG internal checksum verification still runs).
USAGE
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 1
      ;;
  esac
done

if [ "$(uname -s)" != "Darwin" ]; then
  echo "Error: Unison macOS installer requires macOS (Darwin)." >&2
  exit 1
fi

for cmd in curl hdiutil shasum ditto mktemp awk tr; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Error: required command '$cmd' not found." >&2
    exit 1
  fi
done

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/unison-install.XXXXXX")"
MNT_DIR="$TMP_DIR/mnt"
DMG_PATH="$TMP_DIR/Unison.dmg"
MANIFEST_PATH="$TMP_DIR/update.json"
RELEASE_JSON_PATH="$TMP_DIR/release.json"
MOUNTED=0

cleanup() {
  if [ "$MOUNTED" -eq 1 ]; then
    hdiutil detach "$MNT_DIR" -quiet 2>/dev/null || hdiutil detach "$MNT_DIR" -force -quiet 2>/dev/null || true
    MOUNTED=0
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT INT TERM

json_get() {
  local file="$1"
  local key="$2"
  if command -v jq >/dev/null 2>&1; then
    jq -r --arg k "$key" '.[$k] // empty' "$file"
  elif command -v osascript >/dev/null 2>&1; then
    osascript -l JavaScript -e '
      ObjC.import("Foundation");
      function run(argv) {
        var data = $.NSData.dataWithContentsOfFile(argv[0]);
        if (!data) return "";
        var str = $.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding).js;
        var obj = JSON.parse(str);
        var val = obj[argv[1]];
        return (val === undefined || val === null) ? "" : String(val);
      }
    ' "$file" "$key"
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c 'import json,sys; d=json.load(open(sys.argv[1],"r",encoding="utf-8")); v=d.get(sys.argv[2],""); print("" if v is None else v)' "$file" "$key"
  elif command -v node >/dev/null 2>&1; then
    node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const v=d[process.argv[2]]; process.stdout.write(v==null?"":String(v));' "$file" "$key"
  else
    echo "Error: no JSON parser available (expected osascript, jq, python3, or node)." >&2
    return 1
  fi
}

release_asset_sha256() {
  local file="$1"
  local asset_name="$2"
  local raw=""
  if command -v jq >/dev/null 2>&1; then
    raw="$(jq -r --arg n "$asset_name" '.assets[]? | select(.name == $n) | .digest // empty' "$file" | head -n 1)"
  elif command -v osascript >/dev/null 2>&1; then
    raw="$(osascript -l JavaScript -e '
      ObjC.import("Foundation");
      function run(argv) {
        var data = $.NSData.dataWithContentsOfFile(argv[0]);
        if (!data) return "";
        var str = $.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding).js;
        var obj = JSON.parse(str);
        var assets = Array.isArray(obj.assets) ? obj.assets : [];
        for (var i = 0; i < assets.length; i++) {
          if (assets[i] && assets[i].name === argv[1] && assets[i].digest) {
            return String(assets[i].digest);
          }
        }
        return "";
      }
    ' "$file" "$asset_name")"
  elif command -v python3 >/dev/null 2>&1; then
    raw="$(python3 -c 'import json,sys; d=json.load(open(sys.argv[1],"r",encoding="utf-8")); hits=[a.get("digest","") for a in d.get("assets",[]) if a.get("name")==sys.argv[2]]; print(hits[0] if hits else "")' "$file" "$asset_name")"
  elif command -v node >/dev/null 2>&1; then
    raw="$(node -e 'const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const a=(d.assets||[]).find(x=>x&&x.name===process.argv[2]); process.stdout.write(a&&a.digest?String(a.digest):"");' "$file" "$asset_name")"
  fi
  raw="${raw#sha256:}"
  printf '%s' "$raw" | tr '[:upper:]' '[:lower:]'
}

echo "==> Fetching Unison release manifest (${TAG})..."
curl -fsSL --connect-timeout 15 --max-time 30 \
  -H "Cache-Control: no-cache" \
  "${MANIFEST_URL}?v=$(date +%s)" -o "$MANIFEST_PATH"

VERSION="$(json_get "$MANIFEST_PATH" "version")"
BUILD="$(json_get "$MANIFEST_PATH" "build")"
DMG_URL="$(json_get "$MANIFEST_PATH" "url")"
MANIFEST_SHA256="$(json_get "$MANIFEST_PATH" "sha256" | tr '[:upper:]' '[:lower:]')"
NOTES="$(json_get "$MANIFEST_PATH" "notes")"

if [ -z "$VERSION" ] || [ -z "$BUILD" ] || [ -z "$DMG_URL" ]; then
  echo "Error: update.json is missing required fields (version, build, url)." >&2
  exit 1
fi

case "$DMG_URL" in
  "https://github.com/${REPO}/"*)
    ;;
  *)
    echo "Error: untrusted download URL in update.json: $DMG_URL" >&2
    exit 1
    ;;
esac

echo "    Found Unison ${VERSION} (build ${BUILD})"
if [ -n "$NOTES" ]; then
  echo "    Notes: ${NOTES}"
fi

echo "==> Downloading Unison.dmg..."
curl -fL --progress-bar --connect-timeout 15 --max-time 300 \
  -H "Cache-Control: no-cache" \
  "${DMG_URL}?v=$(date +%s)" -o "$DMG_PATH"

DMG_BYTES="$(wc -c < "$DMG_PATH" | tr -d '[:space:]')"
if [ "${DMG_BYTES:-0}" -lt 100000 ]; then
  echo "Error: downloaded DMG is unexpectedly small (${DMG_BYTES:-0} bytes)." >&2
  exit 1
fi

ACTUAL_SHA256="$(shasum -a 256 "$DMG_PATH" | awk '{print tolower($1)}')"
EXPECTED_SHA256=""

if [[ "$MANIFEST_SHA256" =~ ^[0-9a-f]{64}$ ]]; then
  EXPECTED_SHA256="$MANIFEST_SHA256"
else
  if curl -fsSL --connect-timeout 10 --max-time 20 \
    -H "Accept: application/vnd.github+json" \
    "$RELEASE_API_URL" -o "$RELEASE_JSON_PATH" 2>/dev/null; then
    CANDIDATE_SHA256="$(release_asset_sha256 "$RELEASE_JSON_PATH" "Unison.dmg")"
    if [[ "$CANDIDATE_SHA256" =~ ^[0-9a-f]{64}$ ]]; then
      EXPECTED_SHA256="$CANDIDATE_SHA256"
    fi
  fi
  if [ -z "$EXPECTED_SHA256" ]; then
    CANDIDATE_SHA256="$(
      curl -fsSL --connect-timeout 10 --max-time 20 \
        "https://github.com/${REPO}/releases/expanded_assets/${TAG}" 2>/dev/null \
        | grep -oE 'aria-label="Copy to clipboard digest for Unison\.dmg"[^>]*value="sha256:[0-9a-fA-F]{64}"' \
        | head -n 1 \
        | sed -E 's/.*value="sha256:([0-9a-fA-F]{64})".*/\1/' \
        | tr '[:upper:]' '[:lower:]' || true
    )"
    if [[ "$CANDIDATE_SHA256" =~ ^[0-9a-f]{64}$ ]]; then
      EXPECTED_SHA256="$CANDIDATE_SHA256"
    fi
  fi
fi

if [ -n "$EXPECTED_SHA256" ]; then
  if [ "$ACTUAL_SHA256" != "$EXPECTED_SHA256" ]; then
    echo "Error: SHA-256 checksum mismatch for Unison.dmg!" >&2
    echo "  Expected: $EXPECTED_SHA256" >&2
    echo "  Actual:   $ACTUAL_SHA256" >&2
    exit 1
  fi
  echo "==> Verified SHA-256: ${ACTUAL_SHA256}"
elif [ "$SKIP_SHA256" -eq 1 ]; then
  echo "Warning: could not fetch reference SHA-256; verifying DMG container checksum instead." >&2
  echo "    Computed SHA-256: ${ACTUAL_SHA256}"
else
  echo "Error: could not retrieve expected SHA-256 from update.json or GitHub Releases API." >&2
  echo "Computed SHA-256: ${ACTUAL_SHA256}" >&2
  echo "Try again shortly, or pass --skip-sha256 to rely on DMG container verification only." >&2
  exit 1
fi

echo "==> Verifying disk image..."
hdiutil verify "$DMG_PATH" -quiet

echo "==> Mounting Unison.dmg..."
mkdir -p "$MNT_DIR"
hdiutil attach "$DMG_PATH" -nobrowse -readonly -mountpoint "$MNT_DIR" -quiet
MOUNTED=1

SRC_APP="$MNT_DIR/Unison.app"
if [ ! -x "$SRC_APP/Contents/MacOS/Unison" ]; then
  echo "Error: Unison.app not found inside mounted disk image." >&2
  exit 1
fi

echo "==> Installing Unison.app to /Applications..."
if [ ! -w "/Applications" ]; then
  echo "Error: /Applications is not writable by $(id -un). Run from an administrator account." >&2
  exit 1
fi

WAS_RUNNING=0
if pgrep -x "Unison" >/dev/null 2>&1; then
  WAS_RUNNING=1
fi

STAGE_APP="/Applications/.Unison.app.staging.$$"
BACKUP_APP="/Applications/.Unison.app.backup.$$"
rm -rf "$STAGE_APP" "$BACKUP_APP"
ditto "$SRC_APP" "$STAGE_APP"

if [ -e "$APP_DEST" ]; then
  mv "$APP_DEST" "$BACKUP_APP"
fi

if mv "$STAGE_APP" "$APP_DEST"; then
  rm -rf "$BACKUP_APP"
else
  if [ -e "$BACKUP_APP" ] && [ ! -e "$APP_DEST" ]; then
    mv "$BACKUP_APP" "$APP_DEST"
  fi
  rm -rf "$STAGE_APP"
  echo "Error: failed to move Unison.app into /Applications." >&2
  exit 1
fi

hdiutil detach "$MNT_DIR" -quiet || hdiutil detach "$MNT_DIR" -force -quiet || true
MOUNTED=0

cat <<EOF

Unison ${VERSION} (build ${BUILD}) installed to ${APP_DEST}

Next steps (Gatekeeper & Permissions):
  1. Launch Unison from /Applications or Spotlight.
  2. Beta signing note: Unison is currently ad-hoc signed (not Developer ID
     notarized). If macOS blocks the first launch:
       - Open System Settings -> Privacy & Security
       - Scroll to Security and click "Open Anyway" next to Unison
       (On older macOS, Control-click Unison.app in Finder and pick Open.)
     Never disable Gatekeeper globally (do not run spctl --master-disable).
  3. Optional Apple Messages (iMessage & SMS) setup:
       - Grant Full Disk Access in System Settings -> Privacy & Security
       - Approve Automation permission for Messages when prompted
EOF

if [ "$WAS_RUNNING" -eq 1 ]; then
  echo ""
  echo "Note: An earlier Unison process is still running. Quit and reopen Unison to use build ${BUILD}."
fi
