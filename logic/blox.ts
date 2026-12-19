// The BloxClips campaign's own sums. It has nothing to do with the other campaigns: own page, own data file.
export type BloxPlatform = 'tiktok' | 'instagram' | 'youtube';
/** new = on TikTok but not on BloxClips, ignored = yours, but not for this campaign. */
export type BloxStatus = 'approved' | 'pending' | 'rejected' | 'new' | 'ignored';
export interface BloxVideo {
  id: number; platform: BloxPlatform; url: string; title: string; bloxId: string | null; status: BloxStatus; note: string | null;
  postedAt: number | null; submittedAt: number | null; paid: number; unpaid: number;
  real: number | null; realAt: number | null; blox: number | null; bloxAt: number | null;   // views on the platform itself, and what BloxClips counts
  byHand: boolean;                                                                           // TikTok shows it only to people who are logged in
}
export interface BloxPayment { at: number; usd: number; videos: number }
export interface BloxPoint { videoId: number; at: number; views: number }

/** What the campaign page promises, read on 12 Dec 2026. */
export const TERMS: Record<BloxPlatform, { rate: number; minViews: number; max: number }> = { tiktok: { rate: 1.5, minViews: 1000, max: 1080 }, instagram: { rate: 1.5, minViews: 1000, max: 1080 }, youtube: { rate: 1, minViews: 5000, max: 1080 } };
/** What BloxClips keeps of every payment. The user knows this; their site doesn't say it. */
export const FEE = .08;
/** BloxClips credits views late, so a video this young says nothing about missing money yet. */
export const SETTLE_DAYS = 4;
const DAY = 86_400_000, cents = (v: number) => Math.round(v * 100) / 100;

const payFor = (p: BloxPlatform, n: number) => { const t = TERMS[p]; return n < t.minViews ? 0 : Math.min(t.max, n / 1000 * t.rate) * (1 - FEE); };
/** Both counts are lower bounds: the app rounds (195K) and can show an old number, BloxClips lags. So the higher one is the truest. */
export const viewsOf = (v: BloxVideo) => Math.max(v.real ?? 0, v.blox ?? 0);
/** What you should get for its views at the promised rate, after the fee, whatever its status. */
export const worth = (v: BloxVideo) => cents(payFor(v.platform, viewsOf(v)));
export const credited = (v: BloxVideo) => cents(v.paid + v.unpaid);
export const settled = (v: BloxVideo, now: number) => now - (v.submittedAt ?? v.postedAt ?? now) >= SETTLE_DAYS * DAY;
/** Money that should be there by now and isn't. null = too new to say, or not approved. */
export const missing = (v: BloxVideo, now: number) => v.status !== 'approved' || !settled(v, now) ? null : cents(worth(v) - credited(v));

const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);
export function bloxTotals(all: BloxVideo[], now: number) {
  const vs = all.filter(v => v.status !== 'ignored'), ok = vs.filter(v => v.status === 'approved'), old = ok.filter(v => settled(v, now)), both = vs.filter(v => v.real !== null && v.blox !== null), no = vs.filter(v => v.status === 'rejected');
  const oldViews = sum(old, viewsOf), young = ok.filter(v => !settled(v, now));
  return {
    views: sum(vs, viewsOf), bloxViews: sum(vs, v => v.blox ?? 0), uncounted: sum(both, v => Math.max(0, v.real! - v.blox!)),
    should: cents(sum(ok, worth)), credited: cents(sum(ok, credited)), paid: cents(sum(vs, v => v.paid)), unpaid: cents(sum(ok, v => v.unpaid)),
    missing: cents(sum(old, v => Math.max(0, missing(v, now)!))), settled: old.length, settledShould: cents(sum(old, worth)), young: young.length, youngGap: cents(sum(young, v => worth(v) - credited(v))),
    perK: oldViews ? cents(sum(old, credited) / oldViews * 1000) : null, promisedPerK: oldViews ? cents(sum(old, worth) / oldViews * 1000) : null,
    rejected: no.length, rejectedWorth: cents(sum(no, worth)), rejectedViews: sum(no, viewsOf), fresh: vs.filter(v => v.status === 'new').length,
  };
}
/** BloxClips money that its own website doesn't show, as read on `at`. `extra` = payments only the Whop wallet lists, `cr` = BloxClips' campaigns on Content Rewards (what was really paid out, after the fee). Other brands never come in here. */
export interface Earned { at: number; extra: { at: number; usd: number }[]; cr?: { paid: number; payouts: number; coming: number } }
/** Everything BloxClips has earned the user: for videos on its website, paid extra, on Content Rewards, and not paid yet. */
export function earnedTotals(e: Earned | null, payments: BloxPayment[], unpaid: number) {
  const videos = cents(sum(payments, p => p.usd)), extra = cents(sum(e?.extra ?? [], p => p.usd)), cr = e?.cr?.paid ?? 0, crComing = e?.cr?.coming ?? 0, paid = cents(videos + extra + cr), coming = cents(unpaid + crComing);
  return { videos, extra, cr, unpaid: cents(unpaid), crComing, paid, coming, all: cents(paid + coming) };
}
/** The automatic reading: once per calendar day, at the first chance. After a failed try it waits an hour. Pressing the button counts as that day's reading. */
export const dailyDue = (checkedAt: number | null, triedAt: number | null, now: number) => (checkedAt === null || new Date(checkedAt).toDateString() !== new Date(now).toDateString()) && (triedAt === null || now - triedAt >= 3_600_000);
/** Each video's readings, from the app and from BloxClips together, in time order and never going down: a lower reading after a higher one is a rounded or old count, not lost views. */
export function climb(points: BloxPoint[]) {
  const by = new Map<number, BloxPoint[]>();
  for (const p of [...points].sort((a, b) => a.at - b.at)) { const ps = by.get(p.videoId) ?? [], top = Math.max(p.views, ps.at(-1)?.views ?? 0); if (ps.at(-1)?.at === p.at) ps.at(-1)!.views = top; else ps.push({ ...p, views: top }); by.set(p.videoId, ps); }
  return by;
}
/** Views of all videos together at each moment in `ends`. A video counts from its first reading. */
export function viewsAt(points: BloxPoint[], ends: number[]) {
  const by = climb(points);
  return ends.map(end => sum([...by.values()], ps => ps.findLast(p => p.at <= end)?.views ?? 0));
}
/** The daily goal until the user sets another one. */
export const GOAL = 20;
/** A video's views at any time: 0 when it went up, straight lines between the readings, then flat. */
function viewsThen(v: BloxVideo, by: Map<number, BloxPoint[]>, t: number): number {
  const from = v.postedAt ?? v.submittedAt; if (from === null || t <= from) return 0;
  const own = (by.get(v.id) ?? []).filter(p => p.at > from).map(p => [p.at, p.views]), pts = [[from, 0], ...(own.length ? own : v.bloxAt ? [[Math.max(v.bloxAt, from + 1), viewsOf(v)]] : [])];
  const k = pts.findIndex(([at]) => at >= t); if (k < 0) return pts.at(-1)![1];
  const [t0, v0] = pts[k - 1], [t1, v1] = pts[k]; return v0 + (v1 - v0) * (t - t0) / (t1 - t0);
}
/** What the views earned per day, after the fee: worth at the day's end minus worth at its start. Rejected videos and ones that aren't on BloxClips earn nothing.
 * Days before the first reading (`from`) are an estimate. Even growth puts too little money there, so it's raised to what BloxClips had really paid by then. */
export function dailyMoney(videos: BloxVideo[], points: BloxPoint[], payments: BloxPayment[], now: number) {
  const ok = videos.filter(v => v.status === 'approved' || v.status === 'pending'), by = climb(points), line = (t: number) => sum(ok, v => payFor(v.platform, viewsThen(v, by, t)));
  const from = points.length ? Math.min(...points.map(p => p.at)) : now, start = Math.min(from, ...ok.map(v => v.postedAt ?? v.submittedAt ?? from)); let paid = 0;
  const lift = [[start, 0], ...[...payments].sort((a, b) => a.at - b.at).filter(p => p.at > start && p.at < from).map(p => [p.at, Math.max(0, (paid += p.usd) - line(p.at))]), [from, 0]];
  const at = (t: number) => { const k = lift.findIndex(([x]) => x >= t); if (k < 1) return line(t); const [t0, v0] = lift[k - 1], [t1, v1] = lift[k]; return line(t) + v0 + (v1 - v0) * (t - t0) / (t1 - t0 || 1); };
  const days = Array.from({ length: 14 }, (_, k) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 13 + k); return d.getTime(); });
  const all = [...days, now].map(at), [end, week, two] = [now, now - 7 * DAY, now - 14 * DAY].map(at);
  return { from, days: days.map((d, k) => ({ at: d, usd: Math.max(0, all[k + 1] - all[k]) })), today: Math.max(0, end - all[13]), average: Math.max(0, end - week) / 7, before: Math.max(0, week - two) / 7 };
}
/** When a Reel was posted: its code is a number that starts with the time. */
export function reelTime(code: string): number | null {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'; let n = 0n; if (!/^[\w-]{11}$/.test(code)) return null;
  for (const c of code) n = n * 64n + BigInt(abc.indexOf(c)); const t = Number(n >> 23n) + 1_314_220_021_721; return t > Date.UTC(2015, 0) && t < Date.UTC(2100, 0) ? t : null;
}
/** The video behind a link, without tracking bits. null = not a link to one video. */
export function bloxLink(s: string): { platform: BloxPlatform; url: string; key: string } | null {
  let u: URL; try { u = new URL(s.trim()); } catch { return null; } if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.replace(/^(www|m)\./, ''), tt = /^\/(@[\w.-]+)\/video\/(\d{8,25})\/?$/.exec(u.pathname), ig = /^\/(?:[\w.]+\/)?(?:reel|reels|p)\/([\w-]{5,20})\/?$/.exec(u.pathname), yt = /^\/shorts\/([\w-]{11})\/?$/.exec(u.pathname);
  if (host === 'tiktok.com' && tt) return { platform: 'tiktok', url: `https://www.tiktok.com/${tt[1]}/video/${tt[2]}`, key: tt[2] };
  if (host === 'instagram.com' && ig) return { platform: 'instagram', url: `https://www.instagram.com/reel/${ig[1]}/`, key: ig[1] };
  if (host === 'youtube.com' && yt) return { platform: 'youtube', url: `https://www.youtube.com/shorts/${yt[1]}`, key: yt[1] };
  return null;
}

/** The Radar: other people's ForgeGUI videos from BloxClips' own radar (toolbox.bloxclips.com/radar). It hides who posted them, so the app looks for the same video on public accounts. */
export interface RadarRow { id: string; platform: BloxPlatform; postedAt: number; views: number; perDay: number; outlier: number; length: number | null; sig?: string | null }   // length in seconds and the first frame's fingerprint, from the radar's own copy
/** One video on a public account, as its public list shows it at `at`. */
export interface RadarSeen { platform: BloxPlatform; key: string; url: string; account: string; accountUrl: string; postedAt: number; views: number; at: number; length: number | null; sig?: string | null }
export interface RadarVideo extends RadarRow { seenAt: number; thumb: boolean; account: string | null; accountUrl: string | null; url: string | null; foundAt: number | null }
/** Whether a public video's post time fits the radar's. The radar cuts TikTok times down to the hour (seen on the user's own TikToks) and rounds YouTube's to the nearest hour. */
const sameHour = (r: RadarRow, s: RadarSeen) => { const d = s.postedAt - r.postedAt; return r.platform === 'tiktok' ? d >= -5 * 60_000 && d < 65 * 60_000 : Math.abs(d) <= 35 * 60_000; };
/** Radar videos with fewer views say too little to be told apart by their count. */
export const RADAR_MIN = 1000;
/** How different two first-frame fingerprints (6×10 RGB, base64) are: the average difference of a colour value, 0 to 255. */
export function sigGap(a: string, b: string): number {
  const x = Buffer.from(a, 'base64'), y = Buffer.from(b, 'base64'); if (x.length !== y.length || !x.length) return 255;
  let d = 0; for (let i = 0; i < x.length; i++) d += Math.abs(x[i] - y[i]); return d / x.length;
}
/** First frames this alike back up a looser view count. The radar's frame and YouTube's preview strip are not the same picture: true pairs measured 25-81, a wrong one 69 (checked by hand, 2026-12-19). */
export const SIG_SAME = 45;
/** Views this close (about 6%) on a YouTube video of the same hour and length are enough without the first frame. */
const SURE = .06;
const score = (r: RadarRow, s: RadarSeen, readAt: number) => Math.abs(Math.log(s.views / (r.views + r.perDay * Math.max(0, s.at - readAt) / DAY)));
/** Public videos that could be this radar video: same platform, posted in the same hour, about the views it should have by now (counted at `readAt`, growing at its daily pace). Both counts can be some hours old and TikTok rounds. */
const near = (r: RadarRow, seen: RadarSeen[], readAt: number) => r.platform === 'instagram' || r.views < RADAR_MIN ? [] : seen.filter(s => s.platform === r.platform && sameHour(r, s) && score(r, s, readAt) < .2);
/** Public videos whose length is still needed to tell whether they are a radar video. */
export const radarNeedLength = (rows: RadarRow[], seen: RadarSeen[], readAt: number) => [...new Set(rows.filter(r => r.length !== null).flatMap(r => near(r, seen, readAt).filter(s => s.length === null || (r.platform === 'youtube' && s.sig === null && s.length !== -1 && Math.abs(s.length - r.length!) <= 1))))];
/** Pairs radar videos with public videos: posted in the same hour, about the same views, and the same length to the second.
 * Many videos go up at the full hour with similar views and length, so on YouTube both first frames must be readable, and the views must be within about 6% or the frames must look alike too (checked by hand: a 10 s Short with 4% different views and no readable frame was another video). TikTok lists are read per account, so there are far fewer to mix up. Two public videos that fit about as well mean no answer. */
export function radarMatch(rows: RadarRow[], seen: RadarSeen[], readAt: number): Map<string, RadarSeen> {
  const pairs: { id: string; s: RadarSeen; score: number }[] = [], out = new Map<string, RadarSeen>(), used = new Set<string>();
  for (const r of rows) {
    if (r.length === null) continue;
    const fit = near(r, seen, readAt).filter(s => s.length !== null && Math.abs(s.length - r.length!) <= 1 && (r.platform !== 'youtube' || (!!r.sig && !!s.sig && (score(r, s, readAt) < SURE || sigGap(r.sig, s.sig) < SIG_SAME)))).map(s => ({ s, score: score(r, s, readAt) })).sort((a, b) => a.score - b.score);
    if (fit.length && (fit.length === 1 || fit[1].score - fit[0].score > .05)) pairs.push({ id: r.id, ...fit[0] });
  }
  for (const p of pairs.sort((a, b) => a.score - b.score)) if (!used.has(p.s.key) && !out.has(p.id)) { out.set(p.id, p.s); used.add(p.s.key); }
  return out;
}
/** The handle a creator probably uses on TikTok too: YouTube's own "-x7z" endings and characters TikTok doesn't allow are left off. */
export function tiktokGuess(handle: string): string | null {
  const h = handle.replace(/^@/, '').replace(/-[a-z\d]{3}$/i, '').toLowerCase(); return /^[a-z\d._]{2,24}$/.test(h) ? '@' + h : null;
}
