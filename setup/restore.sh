#!/bin/bash
# Sets Clip Ops up again on a fresh Mac from this private repo:
#   git clone https://github.com/mortall01/clip-ops-private.git ~/clip-ops
#   bash ~/clip-ops/setup/restore.sh
# It never overwrites something that is already there; it says so instead.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
B="$ROOT/backup"
step_title() { printf '\n== %s\n' "$1"; }
put() { # put <from> <to>: copy only when the target is missing
  if [ -e "$2" ]; then echo "  kept (already there): $2"; else mkdir -p "$(dirname "$2")"; cp -R "$1" "$2"; echo "  restored: $2"; fi
}

step_title "1. Tools"
command -v brew >/dev/null || { echo "Install Homebrew first: https://brew.sh, then run this again."; exit 1; }
for p in node ffmpeg yt-dlp sqlite3 gh; do command -v "$p" >/dev/null || brew install "$p"; done
node -e 'process.exit(+process.versions.node.split(".")[0] >= 24 ? 0 : 1)' || { echo "Node 24 or newer is needed: brew upgrade node"; exit 1; }

step_title "2. The app"
npm install
npm run check

step_title "3. Data and this Mac's rules"
mkdir -p data
put "$B/db/clipops.db" data/clipops.db
put "$B/db/bloxclips.db" data/bloxclips.db
for d in radar posters runs; do [ -d "$B/data/$d" ] && put "$B/data/$d" "data/$d"; done
put "$B/local/CLAUDE.local.md" CLAUDE.local.md

step_title "4. Keep the app running (launchd)"
PLIST="$HOME/Library/LaunchAgents/local.clip-ops.plist"
if [ -e "$PLIST" ]; then echo "  kept (already there): $PLIST"; else
  mkdir -p "$HOME/Library/LaunchAgents"
  NPM=$(command -v npm); BIN=$(dirname "$NPM")
  sed -e "s#/Users/[^/<]*/.local/bin/npm#$NPM#" -e "s#/Users/[^/<]*/clip-ops#$ROOT#" \
      -e "s#/Users/[^/<]*/Library/Logs#$HOME/Library/Logs#g" -e "s#<string>/Users/[^/<]*/.local/bin:#<string>$BIN:#" \
      "$B/launchd/local.clip-ops.plist" > "$PLIST"
  launchctl bootstrap "gui/$(id -u)" "$PLIST" && echo "  started: http://localhost:4180"
fi

step_title "5. Claude's setup (rules, memory guard, memory, skill, scheduled tasks)"
put "$B/claude/CLAUDE.md" "$HOME/.claude/CLAUDE.md"
put "$B/claude/settings.json" "$HOME/.claude/settings.json"
for f in "$B/claude/hooks/"*; do put "$f" "$HOME/.claude/hooks/$(basename "$f")"; done
put "$B/claude/skills/make-clips" "$HOME/.claude/skills/make-clips"
MEM="$HOME/Obsidian Vault/Claude/Memory"
put "$B/claude/memory" "$MEM"
PROJ="$HOME/.claude/projects/$(echo "$ROOT" | tr '/' '-')"
mkdir -p "$PROJ"; [ -e "$PROJ/memory" ] || ln -s "$MEM" "$PROJ/memory"
for t in "$B/claude/scheduled-tasks/"*/; do put "$t" "$HOME/.claude/scheduled-tasks/$(basename "$t")"; done
echo "  Scheduled tasks are only files here: check them in the Claude app (clip-ops-posting and lubebre-reels-daily stay OFF)."

step_title "6. Clip-making scripts and campaign notes"
mkdir -p "$HOME/Clipper"; (cd "$B/clipper" && find . -type f -print0 | xargs -0 -I{} sh -c '[ -e "$HOME/Clipper/{}" ] || rsync -R "{}" "$HOME/Clipper/"')
for c in "$B/campaigns/"*/; do
  name=$(basename "$c"); dest="$HOME/Movies/CapCut/$name"; mkdir -p "$dest"
  (cd "$c" && find . -type f ! -name VIDEOS.tsv -print0 | xargs -0 -I{} sh -c '[ -e "'"$dest"'/{}" ] || rsync -R "{}" "'"$dest"'/"')
  missing=$(cut -f2 "$c/VIDEOS.tsv" | while read -r v; do [ -e "$dest/$v" ] || echo x; done | wc -l | tr -d ' ')
  echo "  $name: $missing videos still to copy back from your own backup (list: backup/campaigns/$name/VIDEOS.tsv)"
done

step_title "7. Safety: this repo may only be pushed to the private repo"
cp setup/pre-push .git/hooks/pre-push && chmod +x .git/hooks/pre-push && echo "  installed"

step_title "8. Code from the general repo (so new code work never carries your data)"
CODE_URL="https://github.com/mortall01/clip-ops.git"
if git ls-files --error-unmatch backup/STATUS.md >/dev/null 2>&1; then
  KEEP=$(mktemp -d); mv backup "$KEEP/"
  git remote add code "$CODE_URL" 2>/dev/null || true
  git fetch -q code main && git checkout -q -f -B main code/main
  mv "$KEEP/backup" backup; rmdir "$KEEP"
  echo "  code branch: main from $CODE_URL; backup/ stays on disk, untracked"
fi

step_title "Still yours to do"
cat <<'EOF'
  - Make the Chrome profiles again and sign in: one per YouTube channel, plus mortall_01 for
    Content Rewards and BloxClips. Turn on the Claude extension in each. If the profile numbers
    change, tell Claude so it updates the accounts in the app.
  - Give macOS Screen Recording permission (analytics recordings) when asked.
  - Copy the videos back (see the counts above), then open http://localhost:4180.
  - Then tell Claude: "read backup/STATUS.md and the state files, and tell me where we are".
EOF
