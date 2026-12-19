#!/bin/bash
# Saves where Clip Ops is right now into backup/ and pushes code + backup/ to
# the PRIVATE repo only (the general code repo never gets backup/). Run it before resetting the Mac:
#   bash setup/snapshot.sh
# Videos are left out (too big for git); their names and sizes are listed so
# nothing is lost track of. Keep the videos in your own backup.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
B="$ROOT/backup"
PRIVATE_URL="https://github.com/mortall01/clip-ops-private.git"
CAMPAIGNS=("$HOME/Movies/CapCut/XSHOT Clipping")

rm -rf "$B"
mkdir -p "$B"/{db,data,local,launchd,claude/memory,claude/hooks,claude/scheduled-tasks,claude/skills,campaigns,clipper,state}

# 1. Databases, copied safely while the app runs.
sqlite3 data/clipops.db ".backup '$B/db/clipops.db'"
sqlite3 data/bloxclips.db ".backup '$B/db/bloxclips.db'"
for d in radar posters runs; do [ -d "data/$d" ] && cp -R "data/$d" "$B/data/"; done

# 2. This Mac's rules and the launch file that keeps the app running.
cp CLAUDE.local.md "$B/local/"
cp "$HOME/Library/LaunchAgents/local.clip-ops.plist" "$B/launchd/"

# 3. Claude's own setup: rules, memory guard, memory, scheduled tasks, clip skill.
cp "$HOME/.claude/CLAUDE.md" "$B/claude/" 2>/dev/null || true
cp "$HOME/.claude/settings.json" "$B/claude/" 2>/dev/null || true
cp "$HOME/.claude/hooks/"*.py "$B/claude/hooks/" 2>/dev/null || true
cp -R "$HOME/Obsidian Vault/Claude/Memory/." "$B/claude/memory/" 2>/dev/null || true
for t in "$HOME/.claude/scheduled-tasks/"*/; do
  n=$(basename "$t"); mkdir -p "$B/claude/scheduled-tasks/$n"; cp "$t"*.md "$B/claude/scheduled-tasks/$n/" 2>/dev/null || true
done
cp -R "$HOME/.claude/skills/make-clips" "$B/claude/skills/" 2>/dev/null || true

# 4. Campaign folders: every text file (titles, descriptions, notes) and a list of the videos.
for c in "${CAMPAIGNS[@]}"; do
  [ -d "$c" ] || continue
  name=$(basename "$c"); dest="$B/campaigns/$name"; mkdir -p "$dest"
  (cd "$c" && find . -type f \( -name "*.md" -o -name "*.txt" -o -name "*.json" \) -print0 | xargs -0 -I{} rsync -R "{}" "$dest/")
  (cd "$c" && find . -type f \( -name "*.mp4" -o -name "*.mov" \) -exec stat -f "%z	%N" {} \; | sort -k2) > "$dest/VIDEOS.tsv"
done

# 5. Clip-making scripts and plans (text only, no videos or models).
(cd "$HOME/Clipper" && find tools xshot/tools xshot/plans xshot/clips campaigns settings.json watchlist.txt -type f -size -2M \
  \( -name "*.py" -o -name "*.md" -o -name "*.json" -o -name "*.txt" -o -name "*.sh" -o -name "*.ts" -o -name "*.js" -o -name "*.yaml" \) \
  -print0 2>/dev/null | xargs -0 -I{} rsync -R "{}" "$B/clipper/")

# 6. Where things stand, readable by people and by Claude.
for s in campaigns accounts clips posts night watch; do
  npm run -s cli -- state "$s" > "$B/state/$s.txt" 2>&1 || true
done
npm run -s cli -- due > "$B/state/due.txt" 2>&1 || true
{
  echo "# Clip Ops snapshot"
  echo
  echo "Taken $(date '+%Y-%m-%d %H:%M %Z') on $(scutil --get ComputerName 2>/dev/null || hostname)."
  echo "Git commit of the code: $(git rev-parse --short HEAD)."
  echo
  echo "The full state is in backup/state/*.txt (straight from the app) and backup/db/."
  echo "To set up a new Mac, follow setup/RESTORE.md."
} > "$B/STATUS.md"

# 7. Commit and push, only to the private repo. The code branch never holds
# backup/: the snapshot commit is built in a separate index from the current
# code (committed or not) plus backup/, on top of the private repo's last one.
TMP_INDEX=$(mktemp); trap 'rm -f "$TMP_INDEX"' EXIT
export GIT_INDEX_FILE="$TMP_INDEX"
git read-tree HEAD
git add -A .
git add -f backup
TREE=$(git write-tree)
unset GIT_INDEX_FILE
PARENTS=(-p HEAD)
if git fetch -q "$PRIVATE_URL" main 2>/dev/null; then PARENTS=(-p FETCH_HEAD -p HEAD); fi
COMMIT=$(git -c user.name="$(git log -1 --format=%an)" -c user.email="$(git log -1 --format=%ae)" \
  commit-tree "$TREE" "${PARENTS[@]}" -m "Snapshot $(date '+%Y-%m-%d %H:%M')")
git push "$PRIVATE_URL" "$COMMIT:refs/heads/main"
echo "Saved and pushed to $PRIVATE_URL"
