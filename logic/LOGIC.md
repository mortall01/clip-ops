# How the system decides things

The rules live in [logic.ts](logic.ts) and are tested in [logic.test.ts](logic.test.ts). The dashboard and Claude both go through them. Run the tests with `npm run check`.

## A clip's life

```
idea -> editing -> rendering -> review -> approved
           ^                      |
           +---- sent back -------+        (drop it any time before approval, except mid-render)
```

Approval is the only way to post. You can take it back until a channel has the clip. After that it is final: to change the clip, make a new one.

Approving doesn't post anything by itself. A clip needs a time, or you tell Claude to post it now. Claude starts 10 minutes before its time on YouTube, uploads it as private and makes it public on time. Other routes start at their time. More than an hour late, it's held until you pick a new time.

## The board

| Column | Means |
|---|---|
| Making | Claude is making it. The card says what it's doing and which Claude chat it's in. Click the chat to open it |
| Your review | Yours to check and approve. Anything that stopped Claude after that comes back here in red, with the part to fix |
| Uploading | Approved, with a time. Claude's turn, or yours on a channel you post to yourself |
| Posted | Public, with its channel name. The link isn't submitted yet |
| Submitted | The link is in, on Content Rewards or wherever the campaign takes it |
| Printing | It has the campaign's minimum views. Content Rewards' count decides once there is one. A clip with enough views that's rejected until you show its analytics is here too, with a red outline and a Rejected sign. It counts as no money until it's approved again |
| Duplicates | The same video file is already public on every channel it could go to |
| Closed | Finished earning, dropped, or too late to submit |

**Back in red.** A failed upload, a missed time (over an hour), or a post Claude started and never confirmed. If it needs another title or caption, you can change it there as long as no channel has the clip. Picking a new time sends it on again. A clip that only needs a time or a channel comes back too, but not in red. If a public clip's link can't be submitted, it stays in Posted and turns red. Each problem also sends one notification on the Mac.

**Not submitted yet.** A clip isn't done until its link is in. After 8 minutes, or as soon as the run that posted it gets stuck, another Claude chat can take over the submit. After 12 minutes the Mac calls you, with a notification and out loud, and again every 4 minutes until it's submitted or the window closes. If only you can submit it, the calls start at once. The Mac stays awake until then.

**You can approve only when all of these are true**
- The campaign is active and you've confirmed its rules.
- Every rule passes. A broken rule means send it back. An "unsure" rule needs you to watch and tap "Looks fine".
- Who checked it is kept: the app (automatic rules like a hashtag), Claude while making the clip, or you. So you only watch the clip; the rules Claude marked unsure or broken are the only ones shown to you. Filing a new video clears the checks.
- The post caption is filled in.

YouTube uses the clip's own title when it has one. Otherwise it's the clip name without its number, plus #shorts.

**Paid partnership** is a switch on each clip. It starts on when a "must" rule of the campaign mentions paid partnership or paid promotion, and off otherwise. You can change it until posting starts. It only says whether the platform's own box gets ticked. Nothing is added to the video.

## The campaign folder

One folder per campaign, and one inside it for every video, such as `Video 02 - My Best Clip`. Save a new video loose in the campaign folder. About 2 minutes after it's finished saving, it goes to Your review and moves into its own folder. Videos older than the campaign, or already on a channel, wait until you add them. A new version of a clip still in review replaces it. `details.md` beside it has the title, the description and every place it was posted, with the date, time, channel and link. `README.md` in the campaign folder lists them all, so anyone who opens the folder knows what's what. The app writes these files after every change and never touches one it didn't write. An older version of a video moves to `Old versions`. Nothing is deleted.

## Where an approved clip goes

You pick from the accounts linked to its campaign. All of them start ticked. Each gets the clip once, and the database refuses a second copy.

Each account uses the route you chose, if it's ready. If not, YouTube uses your Chrome profile once it's set, and otherwise you post it yourself. The iPhone is only used when you chose it. The routes and the order of a run are in [POSTING.md](../POSTING.md).

Posting pauses at 100 YouTube uploads a day in total, 50 Instagram posts a day per account, or 5 unfinished TikTok drafts in 24 hours.

## Night slots

A fixed posting grid, set on the Schedule screen. Each channel you tick gets the same number of slots every night, a few hours apart, from the first slot's time. The channels follow each other a few minutes apart, in the order listed, so only one upload runs at a time. Example: 4 channels, 2 slots each, 3 hours apart, 10 minutes between channels, from 18:00 gives 18:00, 18:10, 18:20, 18:30, 21:00, 21:10, 21:20, 21:30.

- **Approve into a slot.** When night slots are on, the clip window offers "Next night slot": the app picks the night channel with the earliest free slot that doesn't have the clip yet, and gives the post that time. One channel per clip, so there are no duplicates.
- **Fill free slots.** Approved clips with no time yet are listed under "Waiting for a slot". One press puts each into the next free slot, on its own channel, or on the first free night channel if it has none.
- A slot is taken when a post on that channel has a time less than half the gap away (at most 30 minutes). A slot less than 15 minutes away is skipped, so Claude has time to get ready. The app looks 14 nights ahead.
- "Tonight" is the first night whose last slot isn't an hour past yet. So a night from 00:00 shows the one coming up, and a night from 18:00 still shows at 01:00 if its slots run that late.
- Only channels Claude posts to can have slots. Leave out a channel on hold. Saving a new plan never moves posts that already have a time.
- From there it's the usual: the watchdog starts a Claude run that posts each one at its time and submits the link.

## The 30-minute clock

It starts when the post goes live. When you post something yourself, pick how long ago it was when you paste the link.

| Time left | Looks |
|---|---|
| Over 15 min | Plain |
| 15 min or less | Amber |
| 5 min or less | Red |
| None | Missed. Content Rewards won't take it, so it leaves your list |

## What "Do next" shows first

1. Links to submit, least time first
2. Failed uploads, then posts that missed their time
3. Posts that are yours to put up
4. Approved clips that need a time
5. Clips to review
6. Campaign rules to confirm
7. View counts that don't match

## Money

- **Expected pay** = views / 1,000 x rate, up to the cap, minus the fee. Under the minimum it is $0.
- Content Rewards' view count is used when there is one, because that's what they pay on. Before that, the platform's count.
- Pools and retainers show no estimate, since pay depends on other people or on the whole cycle.
- If Content Rewards counts over 10% fewer views than the platform, the post is flagged. Their count is held against the platform's count from the same moment, not today's.
- A clip moves to Closed 40 days after submission: 30 days of earning, then a last 10-day payout round.
- **The money board on Today** estimates earnings from how fast views grow: what each post pays at its views now, minus what it paid at its views then. Between two readings the views are drawn as a straight line from the one to the other (from 0 when the clip went up), because readings are only taken when views are updated. Deleted and rejected posts count as $0. It shows the 7-day pace per day, the last 24 hours, views in 24 hours, the share of clips over 1,000 views, 14 days of bars and the five clips that grew most. The daily goal ($20) and the share goal (40%) are the user's, saved with `goal.save {perDay, over1kPct}`.

## Channel numbers

- They come from YouTube's public list of each channel: the latest 15 videos with views and likes. No login and no key. The app reads it only when asked: "Update views" on the Numbers screen, or `cli views` once per posting batch. The button then also starts one short Claude run that reads views and review status on Content Rewards (`server/numbers.md`), unless a clip is being posted within 15 minutes. There is no Channels screen any more (2026-12-16). The user turned the automatic 15-minute reading off on 2026-12-05.
- A failed try keeps the old numbers and says how old they are.
- **In 24 hours** = views now minus the views a day ago. A video posted in the last 24 hours starts from 0. An older video shows a dash until the app has watched it for a day.
- These lists only hold public videos and no file names, so they never decide what's a duplicate.
- A channel you only watch isn't an account: it can't be picked for a clip.

## Where a clip renders

[box](https://box.simular.ai), an optional cloud computer, if it's up and has at least 34 credits (about 10 minutes). Otherwise the Mac, but only with nothing else rendering, plugged in, and 10 GB free. Otherwise it waits and says why.

## Numbers I chose

These are my starting points, all at the top of `logic.ts` or in `submitWindow`: the 15 and 5 minute warnings, the 10% view gap, the 34 credits and the 10 GB limit.

## Hiding or deleting a campaign

- **Hide** takes a campaign, its clips, posts, views and pay off every screen, totals included. Only Channels still lists its live videos, since it shows what's on YouTube. Nothing is lost, and Campaigns lists it under Hidden to show it again. Its folder isn't watched and none of its clips can be queued while it's hidden. Claude still sees it in `state`, with `hidden: true`.
- **Hide on Channels** leaves single videos off that screen and out of its sums. They stay on YouTube and keep their counts, and the line under the list shows them again.
- **Delete** removes it for good with its rules, clips, posts, views and payments, after you type its name. A copy of the database goes to `data/backups` first. The videos on the Mac and anything live on a channel stay.
- Both are refused while one of its posts still has to go out, or went live in the last day without being submitted.

## Campaign budget

Claude reads each active campaign's budget from its Content Rewards page on a posting run when the last reading is over 3 hours old and saves what's used and the total. Under 70% used is plenty, so keep posting. From 70% it's getting low, from 90% it's almost gone, and at 100% posting more earns nothing. A reading over 5 hours old is shown as old.

## The watchdog

Clip Ops starts Claude's posting runs itself (since 2026-12-06; it replaced a Claude desktop task every 3 hours). It is a timer in the server, checked every 30 seconds, so it costs nothing while it waits.

- It wakes 10 minutes before each queued post with a time (not `manual`, not late, not already on the channel), 10 minutes after the time of a post that was started but never confirmed, and 8 minutes after a link went public without being submitted (unless a run already said it can't).
- The wake times come from the posts, so approving, moving or cancelling a post changes the next wake at once. Nothing has to be written down by Claude.
- One run at a time, 2 minutes apart. A run going for over 100 minutes is stopped. After 2 runs for the same thing it gives up and notifies you.
- It doesn't start a run while under 15% of the Mac's memory is free; it tries again 30 seconds later.
- Before each run it opens the Chrome profiles the run needs, in the background: Content Rewards' and every channel posting in the next 2 hours (`profilesToOpen`), A profile's Claude extension is only linked while it has a window, and Chrome only reopens the profiles that were open when it quit. Only profiles that aren't open get a plain new window (Chrome keeps an open profile's files open, so `lsof` tells which are), and then it waits 10 seconds. A profile that's already open gets nothing.
- Each run is `claude --chrome -p` with `server/run.md`, in Auto mode, at low priority. Its log is in `data/runs/`. Settings, Posting runs, shows the next wake and the latest runs, and turns it off.

## Showing the analytics

Campaigns look at a post's analytics while it's pending, and some reject a post until you send a screen recording of them. So every submitted post that's still pending is read, and every post rejected that way. Only a rejection whose reason mentions a screen recording and analytics counts; any other rejection is final. Only those rejected ones count as held money on the clip.

- **Not checked yet**: waits for the Check analytics button.
- **No data / not enough tier 1**: YouTube shows no countries or Shorts traffic yet, or tier 1 is under the minimum. Read again once a calendar day, from 10:00, at most two tries a day, and not when a post is due within 45 minutes.
- **Ready to record**: at least 30% of the views come from tier 1 (United States, United Kingdom, Canada, Australia, New Zealand; both are yours to change) and the Shorts feed share is known. The US share is shown beside it, because XSHOT's brief asks for 30% US.
- **Recorded**: Claude films it on this Mac when you press Record: only YouTube Studio in that channel's own profile, from the channel's dashboard to the last country. It needs 35% free memory and a window without other tabs, and never films your main profile. A file you made yourself, on the phone or here, can be added too. Then **Sent** when you say so.

The total uses YouTube's full country list (Advanced mode, the 50 biggest), not the top 5 on the Audience tab. When the campaign ends or is hidden, nothing is read any more. A recording never replaces an older file and is never taken for a clip.
