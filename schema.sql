-- Clip Ops database (SQLite). All times are UTC, 'YYYY-MM-DD HH:MM:SS'.
-- Never store passwords or access tokens here: connection_ref is only an id.
PRAGMA foreign_keys = ON;

CREATE TABLE campaigns (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  source_url    TEXT,
  brief_text    TEXT,                          -- the original brief, kept word for word
  pay_model     TEXT NOT NULL DEFAULT 'cpm' CHECK (pay_model IN ('cpm','per_post','retainer','pool')),
  rate_usd      REAL,                          -- per 1,000 views for cpm, per clip for per_post
  earlier_rates TEXT,                          -- JSON [{"before": "YYYY-MM-DD HH:MM:SS", "usd": 0.75}]: clips submitted before then keep that rate
  min_views     INTEGER NOT NULL DEFAULT 0,
  max_pay_usd   REAL,                          -- cap per post, NULL = none
  fee_pct       REAL NOT NULL DEFAULT 10,
  submit_within_min INTEGER NOT NULL DEFAULT 30,
  folder        TEXT,                          -- where finished videos land on this Mac
  caption_template TEXT,                       -- {title} is replaced by the clip title
  multi_channel INTEGER NOT NULL DEFAULT 1 CHECK (multi_channel IN (0,1)),   -- may one clip go to several channels?
  budget_usd    REAL,                          -- the campaign's whole budget, as its page on Content Rewards shows it
  budget_used_usd REAL,                        -- how much of it is paid out or taken
  budget_at     TEXT,                          -- when Claude last read it
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft','active','paused','ended')),
  hidden        INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0,1)),   -- 1 = off every screen, nothing is lost
  created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE rules (
  id          INTEGER PRIMARY KEY,
  campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('must','must_not')),
  text        TEXT NOT NULL,
  auto        TEXT,                            -- 'caption:#DEMO' or 'seconds:20-60', NULL = someone looks
  confirmed   INTEGER NOT NULL DEFAULT 0 CHECK (confirmed IN (0,1))
);

CREATE TABLE accounts (
  id             INTEGER PRIMARY KEY,
  platform       TEXT NOT NULL CHECK (platform IN ('youtube','tiktok','instagram','google_drive','whop')),
  handle         TEXT NOT NULL,
  chrome_name    TEXT,                         -- the name you see in Chrome
  chrome_profile TEXT,                         -- its folder, for example 'Profile 3'
  channel_ref    TEXT,                         -- YouTube's id for the channel, 'UC...'
  connection_ref TEXT,
  route          TEXT CHECK (route IN ('chrome','api','draft','iphone','manual')),   -- your choice, NULL = automatic
  active         INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  UNIQUE (platform, handle)
);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE campaign_accounts (
  campaign_id INTEGER NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  account_id  INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  PRIMARY KEY (campaign_id, account_id)
);

CREATE TABLE clips (
  id            INTEGER PRIMARY KEY,
  campaign_id   INTEGER NOT NULL REFERENCES campaigns(id),
  title         TEXT NOT NULL,
  post_title    TEXT,                          -- the title on YouTube, NULL = made from the clip title
  caption       TEXT,
  paid_partnership INTEGER CHECK (paid_partnership IN (0,1)),   -- turn it on when posting? NULL = what the campaign's rules ask for
  source_url    TEXT,
  file_path     TEXT UNIQUE,
  seconds       REAL,
  drive_file_id TEXT,
  render_on     TEXT NOT NULL DEFAULT 'box' CHECK (render_on IN ('box','mac')),
  status        TEXT NOT NULL DEFAULT 'idea'
                CHECK (status IN ('idea','editing','rendering','review','approved','rejected')),
  approved_at   TEXT,
  chat_id       TEXT,                          -- the Claude chat that makes it, 'local_...'
  chat_title    TEXT,
  doing         TEXT,                          -- what that chat is doing with it right now
  doing_at      TEXT,
  created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- One result per campaign rule. A clip needs 'pass' on every rule before approval.
CREATE TABLE clip_checks (
  clip_id    INTEGER NOT NULL REFERENCES clips(id) ON DELETE CASCADE,
  rule_id    INTEGER NOT NULL REFERENCES rules(id) ON DELETE CASCADE,
  result     TEXT NOT NULL CHECK (result IN ('pass','fail','unsure')),
  checked_by TEXT NOT NULL CHECK (checked_by IN ('system','you','claude')),   -- claude = checked while making the clip
  note       TEXT,
  PRIMARY KEY (clip_id, rule_id)
);

CREATE TABLE posts (
  id           INTEGER PRIMARY KEY,
  clip_id      INTEGER NOT NULL REFERENCES clips(id),
  account_id   INTEGER NOT NULL REFERENCES accounts(id),
  route        TEXT CHECK (route IN ('chrome','api','draft','iphone','manual')),     -- how this post goes out
  url          TEXT UNIQUE,
  status       TEXT NOT NULL DEFAULT 'queued'
               CHECK (status IN ('queued','posting','scheduled','draft_sent','posted','failed')),
  fail_note    TEXT,                          -- why posting or submitting stopped
  fail_part    TEXT CHECK (fail_part IN ('title','caption','video','channel','time')),   -- what you have to fix
  chat_id      TEXT,                          -- the Claude chat that posts it
  due_at       TEXT,                          -- the time you picked, NULL = none yet
  draft_sent_at TEXT,                          -- when a TikTok draft reached the phone
  posted_at    TEXT,
  submitted_at TEXT,
  review       TEXT NOT NULL DEFAULT 'not_submitted'
               CHECK (review IN ('not_submitted','pending','approved','rejected','deleted')),
  review_note  TEXT,
  UNIQUE (clip_id, account_id)                 -- stops the same clip going out twice
);

-- A post rejected until you send a recording of its analytics: what YouTube Studio said last, and the recording.
CREATE TABLE analytics (
  post_id       INTEGER PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
  submission_id TEXT,                         -- the short id Content Rewards shows under the rejection reason
  checked_at    TEXT,
  views         INTEGER,
  shorts_pct    REAL,                         -- share of the views from the Shorts feed, NULL = not shown yet
  countries     TEXT NOT NULL DEFAULT '[]',   -- [["United States", 26.2], ...], empty = not enough data yet
  recording     TEXT,
  recorded_at   TEXT,
  sent_at       TEXT
);

-- What is really on each channel, as Claude last saw it. `file` is the original file name, which identifies a clip.
CREATE TABLE channel_videos (
  account_id   INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  video_id     TEXT NOT NULL,
  file         TEXT,
  title        TEXT NOT NULL,
  privacy      TEXT NOT NULL CHECK (privacy IN ('public','unlisted','scheduled','private')),
  published_at TEXT,
  views        INTEGER,
  seen_at      TEXT NOT NULL,
  PRIMARY KEY (account_id, video_id)
);

-- Public view counts from YouTube's own channel lists, for the Channels screen. They never decide what's a duplicate: the table above does that.
CREATE TABLE feeds (
  channel_ref TEXT PRIMARY KEY,                -- 'UC...'
  name        TEXT,                            -- what YouTube calls the channel
  watched     INTEGER NOT NULL DEFAULT 0 CHECK (watched IN (0,1)),   -- 1 = added only to see its numbers, nothing is ever posted to it
  read_at     TEXT,                            -- the last time it worked
  error       TEXT                             -- why the last try didn't work, NULL = it did
);
CREATE TABLE feed_videos (                     -- what's in each list right now, the latest 15
  video_id     TEXT PRIMARY KEY,
  channel_ref  TEXT NOT NULL REFERENCES feeds(channel_ref) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  short        INTEGER NOT NULL CHECK (short IN (0,1)),
  published_at TEXT NOT NULL,
  views        INTEGER NOT NULL,
  likes        INTEGER
);
CREATE TABLE feed_views (                      -- older counts, at most one an hour and only when it changed
  video_id TEXT NOT NULL,
  views    INTEGER NOT NULL,
  taken_at TEXT NOT NULL,
  PRIMARY KEY (video_id, taken_at)
);

CREATE TABLE view_snapshots (
  id       INTEGER PRIMARY KEY,
  post_id  INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  source   TEXT NOT NULL CHECK (source IN ('platform','content_rewards')),
  views    INTEGER NOT NULL CHECK (views >= 0),
  taken_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_views ON view_snapshots (post_id, source, taken_at);

CREATE TABLE payouts (
  id       INTEGER PRIMARY KEY,
  post_id  INTEGER NOT NULL REFERENCES posts(id),
  net_usd  REAL NOT NULL,                      -- what reached the balance, after fees
  paid_at  TEXT NOT NULL
);

-- One row per post: views on both sides, expected pay and actual pay.
-- Expected pay is an estimate, before the campaign approves the clip.
CREATE VIEW post_results AS
WITH v AS (
  SELECT p.id AS post_id,
    (SELECT views FROM view_snapshots WHERE post_id = p.id AND source = 'platform'
      ORDER BY taken_at DESC, id DESC LIMIT 1) AS platform_views,
    (SELECT views FROM view_snapshots WHERE post_id = p.id AND source = 'content_rewards'
      ORDER BY taken_at DESC, id DESC LIMIT 1) AS cr_views,
    (SELECT COALESCE(SUM(net_usd), 0) FROM payouts WHERE post_id = p.id) AS paid_usd,
    COALESCE((SELECT json_extract(r.value, '$.usd') FROM json_each(COALESCE(c.earlier_rates, '[]')) r
      WHERE p.submitted_at < json_extract(r.value, '$.before') ORDER BY json_extract(r.value, '$.before') LIMIT 1), c.rate_usd) AS rate_usd
  FROM posts p
  JOIN clips cl ON cl.id = p.clip_id
  JOIN campaigns c ON c.id = cl.campaign_id
)
SELECT p.id AS post_id, c.name AS campaign, cl.title AS clip, a.platform, a.handle,
  p.url, p.review, v.platform_views, v.cr_views,
  v.platform_views - v.cr_views AS view_gap,
  CASE
    WHEN p.review IN ('rejected','deleted') THEN 0
    WHEN c.pay_model NOT IN ('cpm','per_post') THEN NULL
    WHEN COALESCE(v.cr_views, v.platform_views, 0) < c.min_views THEN 0
    WHEN c.pay_model = 'per_post' THEN ROUND(v.rate_usd * (1 - c.fee_pct / 100.0), 2)
    ELSE ROUND(MIN(COALESCE(v.cr_views, v.platform_views, 0) / 1000.0 * v.rate_usd,
                   COALESCE(c.max_pay_usd, 1e12)) * (1 - c.fee_pct / 100.0), 2)
  END AS expected_net_usd,
  v.paid_usd
FROM posts p
JOIN v ON v.post_id = p.id
JOIN clips cl ON cl.id = p.clip_id
JOIN campaigns c ON c.id = cl.campaign_id
JOIN accounts a ON a.id = p.account_id;

-- Posts whose link still has to be submitted, most urgent first.
CREATE VIEW submit_queue AS
SELECT p.id AS post_id, cl.title AS clip, a.platform, a.handle, p.url,
  datetime(p.posted_at, '+' || c.submit_within_min || ' minutes') AS deadline,
  CAST(ROUND((julianday(p.posted_at) - julianday('now')) * 1440 + c.submit_within_min) AS INTEGER) AS minutes_left
FROM posts p
JOIN clips cl ON cl.id = p.clip_id
JOIN campaigns c ON c.id = cl.campaign_id
JOIN accounts a ON a.id = p.account_id
WHERE p.status = 'posted' AND p.submitted_at IS NULL
ORDER BY deadline;
