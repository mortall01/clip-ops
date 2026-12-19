# Setting Clip Ops up again on a new Mac

Two repos:

- **github.com/mortall01/clip-ops** is the general Clip Ops. It holds code only: always the latest, ready to start for anyone, with no personal data. Code changes go here.
- **github.com/mortall01/clip-ops-private** holds your own setup. Each snapshot there is the code at that moment plus `backup/`.

The private repo holds three things:

- the code
- `backup/`, a snapshot of everything Clip Ops runs on
- the setup scripts

A push guard refuses to send any commit holding `backup/` anywhere but the private repo. After restoring, `restore.sh` switches the code to the general repo's `main`, and `backup/` stays on disk.

## Before you reset the Mac

```
cd ~/clip-ops && bash setup/snapshot.sh
```

It saves a fresh snapshot into `backup/`, commits it and pushes it to the private repo. Check that it says "Saved and pushed".

The snapshot holds the following:

| In `backup/` | What it is |
|---|---|
| `db/clipops.db`, `db/bloxclips.db` | All the data: campaigns, rules, clips, posts, views, money, rate history, accounts (channels and their Chrome profiles), the night plan, watchdog settings, and BloxClips. |
| `data/` | The radar, the posters and the run logs. |
| `local/CLAUDE.local.md` | This Mac's rules: which Chrome profile holds which channel. |
| `launchd/local.clip-ops.plist` | The launch file that keeps the app running. That keeps its timers going: the watchdog, the daily analytics read and the daily BloxClips check. |
| `claude/` | Your global CLAUDE.md, the memory guard (`hooks/mac_guard.py`) and `settings.json`. Also Claude's memory, the scheduled tasks and the make-clips skill. |
| `campaigns/<name>/` | Every title, description and note of each campaign folder. `VIDEOS.tsv` lists each video by name and size. |
| `clipper/` | The clip-making scripts and plans from `~/Clipper`, text only. |
| `state/*.txt`, `STATUS.md` | Where things stand, straight from the app, when the snapshot was taken. |

**Not in the repo** (too big for git, so keep them in your own backup):

- the videos in `~/Movies/CapCut/<campaign>`. The Desktop zip has them.
- the source videos, models and venv in `~/Clipper`
- `data/uploads`, which the app remakes on its own

## On the new Mac

1. Install Homebrew from https://brew.sh. Then run `brew install gh` and `gh auth login`.
2. Clone the repo:
   ```
   git clone https://github.com/mortall01/clip-ops-private.git ~/clip-ops
   ```
3. Run the restore script:
   ```
   bash ~/clip-ops/setup/restore.sh
   ```
   It does all of this:
   - installs node, ffmpeg, yt-dlp and sqlite3
   - runs `npm install` and the tests
   - puts the data and `CLAUDE.local.md` back
   - starts the app through launchd at http://localhost:4180
   - restores the Claude setup and memory, the clip scripts and the campaign notes
   - installs the push guard

   It never overwrites anything that's already there.
4. Copy the videos back into `~/Movies/CapCut/<campaign>`. The script says how many are missing.
5. Make the Chrome profiles again and sign in: one per YouTube channel, plus mortall_01 for Content Rewards and BloxClips. Turn on the Claude extension in each. If the profile numbers changed, ask Claude to update them in the app.
6. Open Claude Code in `~/clip-ops` and say: "read backup/STATUS.md and the state files, and tell me where we are".

## How it runs

- The one command is `npm run -s cli -- …`. `CLAUDE.md` is the manual, and `logic/LOGIC.md` holds the rules.
- The server's timers only run while the app does, which is why the launch file matters:
  - the watchdog starts `claude --chrome -p` posting runs from `server/run.md`, and is switched with `watch.save {on}`
  - the daily analytics read
  - the daily BloxClips check
- Claude run prompts are in `server/*.md`. Page readers are in `server/*-reader.js`.
- No password, token or key is stored anywhere. All logins live in Chrome.
