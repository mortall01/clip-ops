# Setting Clip Ops up again on a new Mac

GitHub holds the code. It never holds the data, the Chrome logins or this Mac's own rules. Keep those in your own backup.

## What GitHub does not have

| What | Where | Why it matters |
|---|---|---|
| The data | `~/clip-ops/data/` | `clipops.db` holds campaigns, clips, posts, views and money. `bloxclips.db` is the BloxClips tracker. `backups/` holds the daily copies and `runs/` the run logs. |
| This Mac's rules | `~/clip-ops/CLAUDE.local.md` | Which Chrome profile holds which channel. |
| Campaign folders | `~/Movies/CapCut/<campaign> Clipping` | The videos, with their `.md` titles and the analytics recordings. The database stores these paths, so put them back at the same paths. |
| Clip-making tools | `~/Clipper` | The make-clips side, such as `xshot/tools/vault.py`. |
| Claude setup | `~/.claude` (hooks, skills, settings, CLAUDE.md) and `~/Obsidian Vault` | The memory guard and the user's rules. |

To copy the databases safely, take the newest file in `data/backups/`, or stop the app first:

```
launchctl bootout gui/$(id -u)/local.clip-ops
```

## Steps

1. Install Homebrew. Then run `brew install node ffmpeg yt-dlp`. You need Node 24 or newer.
2. Run `git clone https://github.com/mortall01/clip-ops.git ~/clip-ops`.
3. Put `data/` and `CLAUDE.local.md` back into `~/clip-ops`.
4. Run `cd ~/clip-ops && npm install && npm run check`.
5. Run `cp setup/local.clip-ops.plist ~/Library/LaunchAgents/`. Check that the npm path inside it matches `which npm` on the new Mac. Then run `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.clip-ops.plist`. This keeps the app running at http://localhost:4180, and its log is in `~/Library/Logs/clip-ops.log`.
6. Put the campaign folders and `~/Clipper` back.
7. Make the Chrome profiles again. Sign in to each channel in its own profile and to Content Rewards in yours, and turn on the Claude extension in each one. If the profile numbers changed, update them in the app's accounts.
8. Give macOS's Screen Recording permission. The analytics recordings need it.
9. Open the app and check that the clips, posts and money are all there.

Nothing in this repo holds a password, token or key. All logins live in Chrome only.

## How it runs

- The one command is `npm run -s cli -- …`. `CLAUDE.md` is the manual, and `logic/LOGIC.md` holds the rules.
- The server's timers only run while the app does:
  - the watchdog, which starts `claude --chrome -p` posting runs from `server/run.md` and is switched with `watch.save {on}`
  - the daily analytics read
  - the daily BloxClips check
- Claude run prompts are in `server/*.md`. Page readers are in `server/*-reader.js`.
