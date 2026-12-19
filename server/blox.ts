// The BloxClips dashboard's own data file (data/bloxclips.db) and its reading of TikTok's and YouTube's public lists. Separate from the rest of the app on purpose.
import { DatabaseSync } from 'node:sqlite';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { Refused } from './store.ts';
import { readFeed } from './feeds.ts';
import { GOAL, RADAR_MIN, bloxLink, dailyDue, radarMatch, radarNeedLength, reelTime, tiktokGuess, type RadarRow, type RadarSeen, type RadarVideo, type BloxPayment, type BloxPoint, type BloxStatus, type BloxVideo, type Earned } from '../logic/blox.ts';

const no = (why: string): never => { throw new Refused(why); };
const STATUS: BloxStatus[] = ['approved', 'pending', 'rejected', 'new', 'ignored'];
export interface Seen { key: string; title: string; postedAt: number; views: number }
export interface Read { (handle: string): Promise<Seen[]> }
/** The channel's newest Shorts, and the ones in `known` that its list no longer has. */
export interface ReadTube { (ref: string, known: string[]): Promise<Seen[]> }

/** TikTok's public list of an account, with view counts. No login. Videos TikTok keeps behind a login aren't in it. */
export const readTikTok: Read = async handle => {
  const { stdout } = await promisify(execFile)('nice', ['-n', '15', 'yt-dlp', '--flat-playlist', '--playlist-end', '60', '-J', `https://www.tiktok.com/${handle}`], { timeout: 90_000, maxBuffer: 1 << 26 })
    .catch((e: any) => no(e.code === 'ENOENT' || e.code === 127 ? 'yt-dlp isn\'t installed, and it reads the TikTok views.' : 'TikTok didn\'t answer. Try again in a few minutes.'));
  let list: any; try { list = JSON.parse(stdout); } catch { return no('TikTok sent something that isn\'t a list of videos.'); }
  return (list?.entries ?? []).filter((e: any) => /^\d{8,25}$/.test(e?.id) && Number.isInteger(e.view_count) && e.view_count >= 0 && Number.isFinite(e.timestamp)).map((e: any) => ({ key: e.id, title: String(e.title ?? '').trim(), postedAt: e.timestamp * 1000, views: e.view_count }));
};

/** YouTube's public list has exact views of the 15 newest videos. An older one is read from its own page, one at a time. No login. */
export const readYouTube: ReadTube = async (ref, known) => {
  const f = await readFeed(ref); if (!f.videos) return no(f.error ?? 'YouTube didn\'t answer.');
  const seen: Seen[] = f.videos.filter(v => v.short).map(v => ({ key: v.videoId, title: v.title, postedAt: v.publishedAt, views: v.views }));
  for (const key of known.filter(k => !seen.some(s => s.key === k)).slice(0, 10)) try {
    const { stdout } = await promisify(execFile)('nice', ['-n', '15', 'yt-dlp', '--skip-download', '--no-warnings', '--ignore-no-formats-error', '--print', '%(.{view_count,timestamp,title})j', `https://www.youtube.com/shorts/${key}`], { timeout: 40_000 }), v = JSON.parse(stdout);
    if (Number.isInteger(v.view_count) && Number.isFinite(v.timestamp)) seen.push({ key, title: String(v.title ?? '').trim(), postedAt: v.timestamp * 1000, views: v.view_count });
  } catch { /* private, removed or no answer: its last count stays */ }
  return seen;
};

/** Public places where ForgeGUI videos show who posted them. No login anywhere; one request at a time. */
export interface RadarFind {
  /** YouTube Shorts tagged #forgegui, newest first. */
  tagged(): Promise<string[]>;
  /** Who posted a YouTube video: its channel's @name. */
  owner(videoId: string): Promise<string | null>;
  /** YouTube's search: channels whose videos name ForgeGUI. */
  search(): Promise<{ handle: string; ref: string | null; name: string }[]>;
  /** A channel's UC… id from its public page. */
  ref(handle: string): Promise<string | null>;
  /** The 15 newest videos of a YouTube channel, with exact views. */
  feed(ref: string): Promise<{ name: string; videos: { key: string; postedAt: number; views: number; short: boolean }[] }>;
  /** A TikTok account's public list, with each video's length in seconds. */
  tiktok(handle: string): Promise<(Seen & { length: number | null })[]>;
  /** A YouTube Short's length in seconds and a fingerprint of its first frame (see `radarSig`), from its public page and preview strip. */
  inspect(videoId: string): Promise<{ length: number | null; sig: string | null }>;
}
const sh = (args: string[], ms = 120_000) => promisify(execFile)('nice', ['-n', '15', 'yt-dlp', ...args], { timeout: ms, maxBuffer: 1 << 26 }).then(r => r.stdout);
const page = async (url: string) => { const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0', 'accept-language': 'en' }, signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(String(r.status)); return r.text(); };
export const publicFind: RadarFind = {
  tagged: async () => (JSON.parse(await sh(['--flat-playlist', '-J', '--playlist-end', '400', 'https://www.youtube.com/hashtag/forgegui/shorts']))?.entries ?? []).map((e: any) => e?.id).filter((id: any) => /^[\w-]{11}$/.test(id)),
  owner: async id => { try { const j = JSON.parse(await page(`https://www.youtube.com/oembed?url=https://www.youtube.com/shorts/${id}&format=json`)); return /^https:\/\/www\.youtube\.com\/(@[\w.-]{2,40})$/.exec(j.author_url)?.[1] ?? null; } catch { return null; } },
  search: async () => {
    const out: { handle: string; ref: string | null; name: string }[] = [];
    for (const q of ['forgegui', 'forgegui mcp roblox']) for (const e of JSON.parse(await sh(['--flat-playlist', '-J', `ytsearch150:${q}`]))?.entries ?? [])
      if (/forge\s?gui/i.test(e?.title ?? '') && /^@[\w.-]{2,40}$/.test(e?.uploader_id ?? '')) out.push({ handle: e.uploader_id, ref: /^UC[\w-]{22}$/.test(e.channel_id) ? e.channel_id : null, name: String(e.channel ?? '') });
    return out;
  },
  ref: async handle => /"externalId":"(UC[\w-]{22})"/.exec(await page(`https://www.youtube.com/${handle}`))?.[1] ?? null,
  feed: async ref => { const f = await readFeed(ref); if (!f.videos) throw new Error(f.error); return { name: f.name ?? '', videos: f.videos.map(v => ({ key: v.videoId, postedAt: v.publishedAt, views: v.views, short: v.short })) }; },
  tiktok: async handle => { // like readTikTok, but a name that isn't there gives up sooner
    const list = JSON.parse(await sh(['--flat-playlist', '--playlist-end', '60', '-J', `https://www.tiktok.com/${handle}`], 45_000));
    return (list?.entries ?? []).filter((e: any) => /^\d{8,25}$/.test(e?.id) && Number.isInteger(e.view_count) && Number.isFinite(e.timestamp)).map((e: any) => ({ key: e.id, title: '', postedAt: e.timestamp * 1000, views: e.view_count, length: Number.isFinite(e.duration) ? e.duration : null }));
  },
  inspect: async id => {
    const html = await page(`https://www.youtube.com/shorts/${id}`), n = Number(/"lengthSeconds":"(\d+)"/.exec(html)?.[1]), length = Number.isFinite(n) && n > 0 ? n : null;
    // The preview strip ("storyboard") starts with the video's first frame, the same frame the radar shows. Its spec: base|w#h#count#cols#rows#ms#name#sigh|… per level.
    const spec = /"playerStoryboardSpecRenderer":\{"spec":"([^"]+)"/.exec(html)?.[1]?.replace(/\\u0026/g, '&'); if (!spec) return { length, sig: null };
    const [base, ...levels] = spec.split('|'), k = levels.findIndex(l => Number(l.split('#')[1]) >= 80); if (k < 0) return { length, sig: null };
    const [w, h, , , , , , sigh] = levels[k].split('#'), r = await fetch(`${base.replace('$L', String(k)).replace('$N', 'M0')}&sigh=${sigh}`, { signal: AbortSignal.timeout(15_000) }); if (!r.ok) return { length, sig: null };
    return { length, sig: await sigOf(Buffer.from(await r.arrayBuffer()), Number(w), Number(h)) };
  },
};
/** A tiny picture of the top-left w×h of a JPEG: 6×10 pixels, RGB, base64. Made with macOS's own `sips`, one small file at a time. */
async function sigOf(jpg: Buffer, w: number, h: number): Promise<string | null> {
  const dir = join(tmpdir(), `clipops-sig-${randomUUID().slice(0, 8)}`), a = join(dir, 'a.jpg'), b = join(dir, 'b.jpg'), c = join(dir, 'c.bmp'); mkdirSync(dir);
  try {
    writeFileSync(a, jpg); const run = (args: string[]) => promisify(execFile)('nice', ['-n', '15', 'sips', ...args], { timeout: 20_000 });
    await run(['-c', String(h), String(w), '--cropOffset', '0', '0', a, '--out', b]); await run(['-z', '10', '6', '-s', 'format', 'bmp', b, '--out', c]);
    const bmp = readFileSync(c), off = bmp.readUInt32LE(10), bw = bmp.readInt32LE(18), bh = bmp.readInt32LE(22), bits = bmp.readUInt16LE(28), px = bits / 8, stride = Math.ceil(bw * px / 4) * 4; if (bw !== 6 || Math.abs(bh) !== 10 || px < 3) return null;
    const out: number[] = []; for (let y = 0; y < 10; y++) { const row = off + (bh < 0 ? y : 9 - y) * stride; for (let x = 0; x < 6; x++) { const i = row + x * px; out.push(bmp[i + 2], bmp[i + 1], bmp[i]); } }
    return Buffer.from(out).toString('base64');
  } catch { return null; } finally { rmSync(dir, { recursive: true, force: true }); }
}
const DAY = 86_400_000;
/** Videos on the radar's page with a preview kept here. More would only fill the disk. */
export const RADAR_THUMBS = 120;

export class BloxStore {
  db: DatabaseSync; dir: string; read: Read; tube: ReadTube; find: RadarFind; private reading: Promise<{ read: number; added: number }> | null = null; private finding: Promise<unknown> | null = null;
  constructor(dir: string, read: Read = readTikTok, tube: ReadTube = readYouTube, find: RadarFind = publicFind) {
    this.dir = dir; this.read = read; this.tube = tube; this.find = find; if (dir !== ':memory:') mkdirSync(join(dir, 'backups'), { recursive: true });
    this.db = new DatabaseSync(dir === ':memory:' ? dir : join(dir, 'bloxclips.db'));
    this.db.exec(`PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS videos (id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, platform TEXT NOT NULL CHECK (platform IN ('tiktok','instagram','youtube')), url TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', blox_id TEXT,
        status TEXT NOT NULL CHECK (status IN ('approved','pending','rejected','new','ignored')), note TEXT, posted_at INTEGER, submitted_at INTEGER, paid REAL NOT NULL DEFAULT 0 CHECK (paid >= 0), unpaid REAL NOT NULL DEFAULT 0 CHECK (unpaid >= 0), by_hand INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS views (video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE, source TEXT NOT NULL CHECK (source IN ('real','blox')), views INTEGER NOT NULL CHECK (views >= 0), at INTEGER NOT NULL, PRIMARY KEY (video_id, source, at));
      CREATE TABLE IF NOT EXISTS payments (at INTEGER PRIMARY KEY, usd REAL NOT NULL, videos INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS partner_videos (id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, url TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', posted_at INTEGER, counts INTEGER NOT NULL DEFAULT 1 CHECK (counts IN (0,1)));
      CREATE TABLE IF NOT EXISTS partner_views (video_id INTEGER NOT NULL REFERENCES partner_videos(id) ON DELETE CASCADE, views INTEGER NOT NULL CHECK (views >= 0), at INTEGER NOT NULL, PRIMARY KEY (video_id, at));
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS radar_videos (id TEXT PRIMARY KEY, platform TEXT NOT NULL CHECK (platform IN ('tiktok','instagram','youtube')), posted_at INTEGER NOT NULL, views INTEGER NOT NULL, per_day INTEGER NOT NULL DEFAULT 0, outlier REAL NOT NULL DEFAULT 0, seen_at INTEGER NOT NULL, thumb INTEGER NOT NULL DEFAULT 0,
        account TEXT, account_url TEXT, url TEXT, found_at INTEGER);
      CREATE TABLE IF NOT EXISTS radar_accounts (platform TEXT NOT NULL CHECK (platform IN ('tiktok','youtube')), handle TEXT NOT NULL, ref TEXT, name TEXT NOT NULL DEFAULT '', source TEXT NOT NULL, checked_at INTEGER, error TEXT, PRIMARY KEY (platform, handle));
      CREATE TABLE IF NOT EXISTS radar_owners (video_id TEXT PRIMARY KEY, handle TEXT);
      CREATE TABLE IF NOT EXISTS radar_seen (platform TEXT NOT NULL, key TEXT NOT NULL, account TEXT NOT NULL, account_url TEXT NOT NULL, url TEXT NOT NULL, posted_at INTEGER NOT NULL, views INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (platform, key));`);
    for (const t of ['radar_videos', 'radar_seen']) for (const [col, type] of [['length', 'REAL'], ['sig', 'TEXT']]) if (!(this.db.prepare(`SELECT 1 FROM pragma_table_info('${t}') WHERE name=?`).get(col))) this.db.exec(`ALTER TABLE ${t} ADD COLUMN ${col} ${type}`); // added after the first version: seconds, and the first frame's fingerprint
  }
  setting(k: string): any { const r: any = this.db.prepare('SELECT value FROM settings WHERE key=?').get(k); return r ? JSON.parse(r.value) : null; }
  remember(k: string, v: unknown) { this.db.prepare('INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v)); }
  state() {
    const last = (id: number, s: string) => this.db.prepare('SELECT views, at FROM views WHERE video_id=? AND source=? ORDER BY at DESC LIMIT 1').get(id, s) as { views: number; at: number } | undefined;
    const videos: BloxVideo[] = (this.db.prepare('SELECT * FROM videos ORDER BY COALESCE(posted_at, submitted_at) DESC, id DESC').all() as any[]).map(r => { const a = last(r.id, 'real'), b = last(r.id, 'blox'); return { id: r.id, platform: r.platform, url: r.url, title: r.title, bloxId: r.blox_id, status: r.status, note: r.note, postedAt: r.posted_at ?? (r.platform === 'instagram' ? reelTime(r.key) : null), submittedAt: r.submitted_at, paid: r.paid, unpaid: r.unpaid, real: a?.views ?? null, realAt: a?.at ?? null, blox: b?.views ?? null, bloxAt: b?.at ?? null, byHand: !!r.by_hand }; });
    return { goal: (this.setting('goal') ?? GOAL) as number, earned: this.setting('earned') as Earned | null, videos, points: this.db.prepare('SELECT video_id videoId, at, views FROM views ORDER BY at').all() as unknown as BloxPoint[], payments: this.db.prepare('SELECT * FROM payments ORDER BY at DESC').all() as unknown as BloxPayment[], handle: this.setting('handle') as string | null, youtube: this.setting('youtube') as { handle: string; ref: string } | null, instagram: this.setting('instagram') as string | null, tube: this.setting('tube') as { at: number | null; error: string | null } | null, campaign: this.setting('campaign') as { name: string; url: string } | null, checkedAt: this.setting('checkedAt') as number | null, syncedAt: this.setting('syncedAt') as number | null, radar: this.radarState() };
  }
  private views(id: number, source: 'real' | 'blox', n: unknown, at: number) {
    if (!Number.isInteger(n) || (n as number) < 0) no('Views must be a whole number.');
    // Every reading is kept, also an unchanged one: it says when the count was true, so growth isn't spread over days it didn't happen in.
    this.db.prepare('INSERT INTO views VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET views=excluded.views').run(id, source, n as number, at);
  }
  private money(v: unknown) { if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) no('Money must be a number, 0 or more.'); return Math.round((v as number) * 100) / 100; }
  /** Adds a video by its link, or changes only the things that are given. */
  private put(p: any, now: number) {
    const l = bloxLink(String(p.url ?? '')) ?? no('That isn\'t a link to one TikTok, Reel or Short.'), has: any = this.db.prepare('SELECT id FROM videos WHERE key=?').get(l.key);
    if (p.status !== undefined && !STATUS.includes(p.status)) no('That status doesn\'t exist.');
    const id: number = has?.id ?? Number(this.db.prepare('INSERT INTO videos (key, platform, url, status, submitted_at) VALUES (?,?,?,?,?)').run(l.key, l.platform, l.url, p.status ?? 'pending', (p.status ?? 'pending') === 'new' ? null : now).lastInsertRowid);
    this.change(id, p, now); return id;
  }
  private change(id: number, p: any, now: number) {
    const set = (col: string, v: any) => this.db.prepare(`UPDATE videos SET ${col}=? WHERE id=?`).run(v, id);
    if (p.status !== undefined) { if (!STATUS.includes(p.status)) no('That status doesn\'t exist.'); set('status', p.status); }
    if (p.title) set('title', String(p.title).slice(0, 300)); if (p.bloxId) set('blox_id', String(p.bloxId).slice(0, 40)); if (p.note !== undefined) set('note', p.note ? String(p.note).slice(0, 500) : null);
    if (p.paid !== undefined) set('paid', this.money(p.paid)); if (p.unpaid !== undefined) set('unpaid', this.money(p.unpaid));
    for (const [k, col] of [['postedAt', 'posted_at'], ['submittedAt', 'submitted_at']]) if (p[k] !== undefined) { const t = typeof p[k] === 'number' ? p[k] : Date.parse(p[k]); if (!Number.isFinite(t)) no('That date can\'t be read.'); set(col, t); }
    if (p.real !== undefined && p.real !== null) { this.views(id, 'real', p.real, now); if (p.byHand !== undefined) set('by_hand', p.byHand ? 1 : 0); } if (p.blox !== undefined && p.blox !== null) this.views(id, 'blox', p.blox, now);
  }
  private all<T>(f: () => T) { this.db.exec('BEGIN'); try { const r = f(); this.db.exec('COMMIT'); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; } }
  private backup(now: number) { if (this.dir === ':memory:') return; const to = join(this.dir, 'backups', `bloxclips-${new Date(now).toISOString().slice(0, 10)}.db`); if (!existsSync(to)) this.db.prepare('VACUUM INTO ?').run(to); }

  async act(action: string, p: any, now = Date.now()): Promise<unknown> {
    if (action === 'check') return this.check(now);
    if (action === 'radar.match') { const was = !!this.finding; this.match(now); return { started: !was }; }
    this.backup(now);
    if (action === 'add') return { id: this.all(() => { const l = bloxLink(String(p.url ?? '')); if (l && this.db.prepare('SELECT 1 FROM videos WHERE key=? AND status NOT IN (\'new\',\'ignored\')').get(l.key)) no('That video is already here.'); return this.put({ url: p.url, status: 'pending' }, now); }) };
    if (action === 'edit') { const id = Number(p.id); if (!this.db.prepare('SELECT 1 FROM videos WHERE id=?').get(id)) no('That video doesn\'t exist.'); this.all(() => this.change(id, p, now)); return { id }; }
    if (action === 'sync') { // what Claude read on BloxClips: {handle?, campaign?, videos: [...], payments: [...]}
      this.all(() => {
        if (p.handle) { if (!/^@[\w.-]{2,30}$/.test(p.handle)) no('That isn\'t a TikTok name.'); this.remember('handle', p.handle); } if (p.youtube) { if (!/^@[\w.-]{2,30}$/.test(p.youtube.handle) || !/^UC[\w-]{22}$/.test(p.youtube.ref)) no('A YouTube channel needs its @name and its UC… id.'); this.remember('youtube', { handle: p.youtube.handle, ref: p.youtube.ref }); } if (p.instagram) { if (!/^@[\w.]{2,30}$/.test(p.instagram)) no('That isn\'t an Instagram name.'); this.remember('instagram', p.instagram); } if (p.campaign) this.remember('campaign', { name: String(p.campaign.name), url: String(p.campaign.url) });
        for (const v of p.videos ?? []) this.put(v, now);
        for (const x of p.payments ?? []) { const t = Date.parse(x.at); if (!Number.isFinite(t)) no('That date can\'t be read.'); if ((this.db.prepare('SELECT at FROM payments WHERE at<>? AND usd=?').all(t, this.money(x.usd)) as any[]).some(o => new Date(o.at).toDateString() === new Date(t).toDateString())) continue; /* the same payment, read without its time */ this.db.prepare('INSERT INTO payments VALUES (?,?,?) ON CONFLICT(at) DO UPDATE SET usd=excluded.usd, videos=excluded.videos').run(t, this.money(x.usd), Number(x.videos) || 0); }
        this.remember('syncedAt', now);
      }); return { videos: p.videos?.length ?? 0 };
    }
    if (action === 'reels') { // what Claude read on the user's own Instagram page: {account, videos: [{url, real, title?}]}. A newer Reel that isn't known yet is added as "not on BloxClips".
      if (!this.setting('instagram') || p.account !== this.setting('instagram')) no('That isn\'t your BloxClips Instagram account.');
      return this.all(() => { let read = 0, added = 0; const since = this.since();
        for (const v of p.videos ?? []) { const l = bloxLink(String(v.url ?? '')); if (l?.platform !== 'instagram') return no('That isn\'t a link to one Reel.');
          const has = this.db.prepare('SELECT title FROM videos WHERE key=?').get(l.key) as any; if (!has && (reelTime(l.key) ?? 0) <= since) continue; if (!has) added++;
          this.put({ url: v.url, ...(!has && { status: 'new' }), ...(!has?.title && v.title && { title: v.title }), real: v.real, byHand: true }, now); read++; }
        return { read, added };
      });
    }
    if (action === 'radar.save') return this.radarSave(p, now);
    if (action === 'goal') { const n = this.money(p.perDay); if (n <= 0) no('Give a daily goal above $0.'); this.remember('goal', n); return { perDay: n }; }
    if (action === 'earned') { // BloxClips money its website doesn't show: {extra?: [{at, usd}], cr?: {paid, payouts, coming}}. Only what's given changes; `extra` is always the full list.
      if (p.extra === undefined && !p.cr) no('Give the extra payments or the Content Rewards numbers.'); if (p.extra !== undefined && !Array.isArray(p.extra)) no('Give the extra payments as a list.');
      const old: Earned | null = this.setting('earned'), extra = p.extra ? (p.extra as any[]).map(x => { const t = Date.parse(x.at); if (!Number.isFinite(t)) no('That date can\'t be read.'); return { at: t, usd: this.money(x.usd) }; }) : old?.extra ?? [];
      const cr = p.cr ? { paid: this.money(p.cr.paid), payouts: Number(p.cr.payouts) || 0, coming: this.money(p.cr.coming) } : old?.cr, e: Earned = { at: now, extra, cr }; this.remember('earned', e); return e;
    }
    return no('That doesn\'t exist.');
  }
  private triedAt: number | null = null;
  /** Called every few minutes; reads TikTok only when today's reading is still missing. */
  async daily(now = Date.now()) { if (!this.setting('handle') || !dailyDue(this.setting('checkedAt'), this.triedAt, now)) return false; this.triedAt = now; await this.check(now); return true; }
  /** When the tracker took its first reading. Shorts and Reels from before that aren't added by themselves. */
  private since() { return (this.db.prepare('SELECT MIN(at) t FROM views').get() as any).t ?? Infinity; }
  /** Reads TikTok once, then YouTube. A video posted after tracking began that isn't known yet is added as "not on BloxClips". */
  check(now = Date.now()) {
    return this.reading ??= (async () => {
      const handle = this.setting('handle') ?? no('No TikTok account is set yet.'), seen = await this.read(handle); if (!seen.length) no('TikTok sent an empty list. Nothing was changed.');
      const yt = this.setting('youtube'), tube = yt ? await this.tube(yt.ref, (this.db.prepare('SELECT key FROM videos WHERE platform=\'youtube\' AND status<>\'ignored\'').all() as any[]).map(r => r.key)).then(list => ({ list, error: null }), e => ({ list: [] as Seen[], error: String(e.message) })) : null; // YouTube failing never loses the TikTok numbers
      return this.all(() => {
        const first = (this.db.prepare('SELECT MIN(COALESCE(posted_at, submitted_at)) t FROM videos WHERE platform=\'tiktok\'').get() as any).t ?? Infinity; let read = 0, added = 0;
        for (const s of seen) {
          let r: any = this.db.prepare('SELECT id FROM videos WHERE key=?').get(s.key);
          if (!r) { if (s.postedAt <= first) continue; r = { id: Number(this.db.prepare('INSERT INTO videos (key, platform, url, status) VALUES (?,\'tiktok\',?,\'new\')').run(s.key, `https://www.tiktok.com/${handle}/video/${s.key}`).lastInsertRowid) }; added++; }
          this.change(r.id, { title: s.title, postedAt: s.postedAt, real: s.views, byHand: false }, now); read++;
        }
        const since = this.since();
        for (const s of tube?.list ?? []) {
          let r: any = this.db.prepare('SELECT id FROM videos WHERE key=?').get(s.key);
          if (!r) { if (s.postedAt <= since || /\bin this (world|town)\b/i.test(s.title)) continue; /* the story Shorts on the same channel aren't for BloxClips */ r = { id: Number(this.db.prepare('INSERT INTO videos (key, platform, url, status) VALUES (?,\'youtube\',?,\'new\')').run(s.key, `https://www.youtube.com/shorts/${s.key}`).lastInsertRowid) }; added++; }
          this.change(r.id, { title: s.title, postedAt: s.postedAt, real: s.views, byHand: false }, now); read++;
        }
        if (tube) this.remember('tube', { at: tube.error ? this.setting('tube')?.at ?? null : now, error: tube.error });
        this.remember('checkedAt', now); return { read, added };
      });
    })().finally(() => { this.reading = null; });
  }

  /** The script a Claude run pastes into the radar page. It reads the radar the user is signed in to, then opens this tracker with the list in the address, so nothing has to be typed over. `word` lets only this script save. */
  reader(port: number, now = Date.now()) {
    const word = randomUUID().slice(0, 12); this.remember('radarWord', { word, until: now + 30 * 60_000 });
    return readFileSync(join(import.meta.dirname, 'radar-reader.js'), 'utf8').replace('WORD', word).replace('PORT', String(port)).replace('THUMBS', String(RADAR_THUMBS)).replace('MIN', String(RADAR_MIN));
  }
  /** What the reader brings: {word, at, rows: [[id, y|t|i, postedAt, views, perDay, outlier, length]], thumbs: {id: base64 jpg}}. ForgeGUI only. */
  private radarSave(p: any, now: number) {
    const w = this.setting('radarWord'); if (!w || w.word !== p.word || w.until < now) no('That radar list didn\'t come from this Mac\'s own reader. Press "Refresh radar" again.');
    const at = Date.parse(p.at), plat = { y: 'youtube', t: 'tiktok', i: 'instagram' } as const; if (!Number.isFinite(at) || !Array.isArray(p.rows) || !p.rows.length) no('The radar sent an empty list. Nothing was changed.');
    const rows: RadarRow[] = p.rows.map((r: any) => ({ id: String(r[0]), platform: plat[r[1] as 'y'], postedAt: Number(r[2]), views: Number(r[3]), perDay: Math.round(Number(r[4]) || 0), outlier: Number(r[5]) || 0, length: typeof r[6] === 'number' && r[6] > 0 ? r[6] : null, sig: typeof r[7] === 'string' && /^[\w+/]{240}$/.test(r[7]) ? r[7] : null }));
    if (rows.some(r => !/^[\da-f]{24}$/.test(r.id) || !r.platform || !Number.isFinite(r.postedAt) || !Number.isInteger(r.views) || r.views < 0)) no('The radar list can\'t be read.');
    const dir = join(this.dir, 'radar'), thumbs = Object.entries(p.thumbs ?? {}).filter(([id, b]) => /^[\da-f]{24}$/.test(id) && typeof b === 'string' && (b as string).length < 200_000);
    if (this.dir !== ':memory:') { mkdirSync(dir, { recursive: true }); for (const [id, b] of thumbs) writeFileSync(join(dir, `${id}.jpg`), Buffer.from(b as string, 'base64')); }
    this.all(() => {
      const put = this.db.prepare(`INSERT INTO radar_videos (id, platform, posted_at, views, per_day, outlier, seen_at, thumb, length, sig) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET views=MAX(views, excluded.views), per_day=excluded.per_day, outlier=excluded.outlier, seen_at=excluded.seen_at, thumb=MAX(thumb, excluded.thumb), length=COALESCE(excluded.length, length), sig=COALESCE(excluded.sig, sig)`), has = new Set(thumbs.map(t => t[0]));
      for (const r of rows) put.run(r.id, r.platform, r.postedAt, r.views, r.perDay, r.outlier, now, has.has(r.id) ? 1 : 0, r.length, r.sig ?? null);
      this.remember('radar', { ...this.setting('radar'), readAt: now, countedAt: at, read: rows.length }); this.remember('radarWord', null);
    });
    this.match(now); return { videos: rows.length, previews: thumbs.length };
  }
  /** Looks for the radar's videos on public accounts: YouTube channels that post #forgegui or name ForgeGUI, then the same names on TikTok. Runs in the background, one request at a time. */
  match(now = Date.now()) {
    return this.finding ??= (async () => {
      const f = this.find, acc = (platform: string, handle: string, source: string, ref: string | null = null, name = '') => this.db.prepare('INSERT INTO radar_accounts (platform, handle, ref, name, source) VALUES (?,?,?,?,?) ON CONFLICT DO UPDATE SET ref=COALESCE(radar_accounts.ref, excluded.ref)').run(platform, handle, ref, name, source);
      const note = (k: string, v: unknown) => this.remember('radar', { ...this.setting('radar'), [k]: v }), seen = (s: RadarSeen) => this.db.prepare('INSERT INTO radar_seen (platform, key, account, account_url, url, posted_at, views, at, length, sig) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET views=excluded.views, at=excluded.at, account=excluded.account, account_url=excluded.account_url, length=COALESCE(excluded.length, radar_seen.length), sig=COALESCE(excluded.sig, radar_seen.sig)').run(s.platform, s.key, s.account, s.accountUrl, s.url, s.postedAt, s.views, s.at, s.length, s.sig ?? null);
      note('matching', now); note('error', null); const errs: string[] = [];
      try { const ids = await f.tagged(); let n = 0; for (const id of ids) { if (this.db.prepare('SELECT 1 FROM radar_owners WHERE video_id=?').get(id) || n++ >= 400) continue; const h = await f.owner(id); this.db.prepare('INSERT OR REPLACE INTO radar_owners VALUES (?,?)').run(id, h); if (h) acc('youtube', h, 'tag'); } } catch { errs.push('YouTube\'s #forgegui list didn\'t answer'); }
      try { for (const c of await f.search()) acc('youtube', c.handle, 'search', c.ref, c.name); } catch { errs.push('YouTube search didn\'t answer'); }
      for (const a of this.db.prepare('SELECT handle, ref FROM radar_accounts WHERE platform=\'youtube\'').all() as any[]) {
        let ref = a.ref; try { ref ??= await f.ref(a.handle); if (!ref) continue; this.db.prepare('UPDATE radar_accounts SET ref=? WHERE platform=\'youtube\' AND handle=?').run(ref, a.handle);
          const l = await f.feed(ref), t = Date.now(); for (const v of l.videos.filter(v => !v.short)) this.db.prepare('DELETE FROM radar_seen WHERE platform=\'youtube\' AND key=?').run(v.key); // the radar has Shorts only
          for (const v of l.videos.filter(v => v.short)) seen({ platform: 'youtube', key: v.key, account: a.handle, accountUrl: `https://www.youtube.com/${a.handle}`, url: `https://www.youtube.com/shorts/${v.key}`, postedAt: v.postedAt, views: v.views, at: t, length: null, sig: null });
          this.db.prepare('UPDATE radar_accounts SET name=?, checked_at=?, error=NULL WHERE platform=\'youtube\' AND handle=?').run(l.name, t, a.handle);
        } catch (e) { this.db.prepare('UPDATE radar_accounts SET error=? WHERE platform=\'youtube\' AND handle=?').run(String((e as Error).message).slice(0, 200), a.handle); }
      }
      await this.lengths(now); this.pair(now);
      // The same names on TikTok. A few per round, those that already posted ForgeGUI videos first; a name that isn't there is tried again after a week.
      const names = (this.db.prepare(`SELECT a.handle, COUNT(v.id) n FROM radar_accounts a LEFT JOIN radar_videos v ON v.account=a.handle WHERE a.platform='youtube' GROUP BY a.handle ORDER BY n DESC`).all() as any[]).map(r => tiktokGuess(r.handle)).filter((h): h is string => !!h);
      let tries = 0;
      for (const h of [...new Set(names)]) {
        const was = this.db.prepare('SELECT checked_at, error FROM radar_accounts WHERE platform=\'tiktok\' AND handle=?').get(h) as any; if (was?.checked_at && Date.now() - was.checked_at < (was.error ? 7 : 1) * DAY) continue; if (tries++ >= 25) break;
        acc('tiktok', h, 'guess'); let error: string | null = null;
        try { const t = Date.now(); for (const v of await f.tiktok(h)) seen({ platform: 'tiktok', key: v.key, account: h, accountUrl: `https://www.tiktok.com/${h}`, url: `https://www.tiktok.com/${h}/video/${v.key}`, postedAt: v.postedAt, views: v.views, at: t, length: v.length, sig: null }); } catch (e) { error = String((e as Error).message).slice(0, 200); }
        this.db.prepare('UPDATE radar_accounts SET checked_at=?, error=? WHERE platform=\'tiktok\' AND handle=?').run(Date.now(), error, h);
      }
      this.pair(now); note('matchedAt', Date.now()); note('error', errs.length ? errs.join(', ') + '.' : null);
    })().catch(e => { this.remember('radar', { ...this.setting('radar'), error: `Finding accounts stopped: ${String(e.message).slice(0, 160)}` }); }).finally(() => { this.finding = null; this.remember('radar', { ...this.setting('radar'), matching: null }); });
  }
  /** Reads the length and first frame of each public Short that could be a radar video, since those tell videos of the same hour apart. Read once per video. */
  private async lengths(now: number) {
    const r = this.setting('radar'), rows = this.rows(), seen = this.seenAll();
    for (const s of radarNeedLength(rows, seen, r?.countedAt ?? now).filter(s => s.platform === 'youtube').slice(0, 400)) {
      const x = await this.find.inspect(s.key).catch(() => ({ length: null, sig: null })); this.db.prepare('UPDATE radar_seen SET length=?, sig=? WHERE platform=\'youtube\' AND key=?').run(x.length ?? -1, x.sig ?? '', s.key); // -1: read, but no length shown; '': no first frame
    }
  }
  private rows() { return this.db.prepare('SELECT id, platform, posted_at postedAt, views, per_day perDay, outlier, length, sig, url FROM radar_videos').all() as unknown as (RadarRow & { url: string | null })[]; }
  private seenAll() { return this.db.prepare('SELECT platform, key, account, account_url accountUrl, url, posted_at postedAt, views, at, length, sig FROM radar_seen').all() as unknown as RadarSeen[]; }
  /** Pairs every radar video again from all public videos read so far, so a better rule or a newer reading can also undo a pair. A pair that stays keeps the time it was first found. */
  private pair(now: number) {
    const r = this.setting('radar'), rows = this.rows(), seen = this.seenAll(), m = radarMatch(rows, seen, r?.countedAt ?? now);
    this.all(() => { for (const v of rows) { const s = m.get(v.id); if ((s?.url ?? null) !== v.url) this.db.prepare('UPDATE radar_videos SET account=?, account_url=?, url=?, found_at=? WHERE id=?').run(s?.account ?? null, s?.accountUrl ?? null, s?.url ?? null, s ? Date.now() : null, v.id); } });
    return m.size;
  }
  radarState() {
    const r = this.setting('radar') ?? {}, all = (this.db.prepare('SELECT * FROM radar_videos WHERE seen_at=(SELECT MAX(seen_at) FROM radar_videos) ORDER BY views DESC').all() as any[]);
    const videos: RadarVideo[] = all.filter((v, i) => i < 300 || v.account).map(v => ({ id: v.id, platform: v.platform, postedAt: v.posted_at, views: v.views, perDay: v.per_day, outlier: v.outlier, seenAt: v.seen_at, length: v.length, thumb: !!v.thumb, account: v.account, accountUrl: v.account_url, url: v.url, foundAt: v.found_at }));
    const by = new Map<string, { account: string; url: string; platform: string; videos: number; views: number; best: number }>();
    for (const v of all.filter(v => v.account_url)) { const c = by.get(v.account_url) ?? { account: v.account, url: v.account_url, platform: v.platform, videos: 0, views: 0, best: 0 }; c.videos++; c.views += v.views; c.best = Math.max(c.best, v.views); by.set(v.account_url, c); }
    const count = (p: string, found = false) => all.filter(v => v.platform === p && (!found || v.url)).length;
    return { readAt: r.readAt ?? null, countedAt: r.countedAt ?? null, matchedAt: r.matchedAt ?? null, matching: !!this.finding, error: r.error ?? null, total: all.length, small: all.filter(v => v.views < RADAR_MIN).length,
      platforms: Object.fromEntries(['youtube', 'tiktok', 'instagram'].map(p => [p, { all: count(p), found: count(p, true) }])), looked: (this.db.prepare('SELECT platform, COUNT(*) n FROM radar_accounts WHERE checked_at IS NOT NULL AND error IS NULL GROUP BY platform').all() as any[]).reduce((o, x) => ({ ...o, [x.platform]: x.n }), { youtube: 0, tiktok: 0 }),
      creators: [...by.values()].sort((a, b) => b.views - a.views), videos };
  }
}
