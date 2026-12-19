import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BloxStore, type Seen } from './blox.ts';
import { sigGap, bloxLink, bloxTotals, dailyMoney, earnedTotals, missing, reelTime, viewsAt, worth, type BloxVideo } from '../logic/blox.ts';

const DAY = 86_400_000, NOW = Date.parse('2026-12-13T12:00:00Z');
const v = (x: Partial<BloxVideo>): BloxVideo => ({ id: 1, platform: 'tiktok', url: '', title: '', bloxId: null, status: 'approved', note: null, postedAt: null, submittedAt: NOW - 10 * DAY, paid: 0, unpaid: 0, real: null, realAt: null, blox: null, bloxAt: null, byHand: false, ...x });

test('bloxclips: what views should pay', () => {
  assert.equal(worth(v({ real: 34600 })), 47.75); assert.equal(worth(v({ real: 999 })), 0); assert.equal(worth(v({ real: 5e6 })), 993.6); assert.equal(worth(v({ platform: 'youtube', real: 4999 })), 0);
  assert.equal(worth(v({ real: null, blox: 2484 })), 3.43); // no reading of our own: BloxClips' count is used
});
test('bloxclips: money is only missing once a video is old enough and approved', () => {
  assert.equal(missing(v({ real: 10000, paid: 12, unpaid: 1 }), NOW), .8);
  assert.equal(missing(v({ real: 10000, submittedAt: NOW - 2 * DAY }), NOW), null); assert.equal(missing(v({ real: 10000, status: 'rejected' }), NOW), null);
  const t = bloxTotals([v({ real: 10000, blox: 9000, paid: 13 }), v({ id: 2, real: 2000, submittedAt: NOW - DAY }), v({ id: 3, status: 'rejected', real: 4000 }), v({ id: 4, status: 'ignored', real: 9e5 })], NOW);
  assert.deepEqual([t.views, t.uncounted, t.should, t.credited, t.missing, t.youngGap, t.perK, t.promisedPerK, t.rejectedWorth], [16000, 1000, 16.56, 13, .8, 2.76, 1.3, 1.38, 5.52]);
});
test('bloxclips: the higher count wins, and a lower reading after a higher one is not lost views', () => {
  assert.equal(worth(v({ real: 195000, blox: 307551 })), worth(v({ real: 307551 }))); // Instagram showed an old "195K"
  assert.deepEqual(viewsAt([{ videoId: 1, at: 1, views: 95000 }, { videoId: 1, at: 1, views: 88584 }, { videoId: 1, at: 2, views: 186266 }, { videoId: 1, at: 3, views: 195000 }, { videoId: 1, at: 4, views: 190000 }], [1, 2, 3, 4]), [95000, 186266, 195000, 195000]);
  const now = new Date(2026, 11, 19, 12).getTime(), r = v({ id: 9, platform: 'instagram', postedAt: now - 30 * 3_600_000, real: 195000, blox: 307551 }), pts = [{ videoId: 9, at: now - 20 * 3_600_000, views: 195000 }, { videoId: 9, at: now - 10 * 3_600_000, views: 307551 }];
  assert.ok(dailyMoney([r], pts, [], now).days.reduce((n, d) => n + d.usd, 0) > 420); // BloxClips' later count is in the daily money too
});
test('bloxclips: views over time carry the last reading on', () => assert.deepEqual(viewsAt([{ videoId: 1, at: 1, views: 10 }, { videoId: 2, at: 3, views: 5 }, { videoId: 1, at: 4, views: 12 }], [0, 2, 3, 9]), [0, 10, 15, 17]));
test('bloxclips: the automatic reading runs once a day', async () => {
  const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime(); let n = 0, broken = true;
  const s = new BloxStore(':memory:', async () => { n++; if (broken) throw new Error('down'); return [{ key: '70000000001', title: 'a', postedAt: at(1, 1), views: 5 }]; });
  assert.equal(await s.daily(at(13, 1)), false); await s.act('sync', { handle: '@me', videos: [{ url: 'https://www.tiktok.com/@me/video/70000000001' }] }, at(13, 1));
  await assert.rejects(s.daily(at(13, 1))); assert.equal(await s.daily(at(13, 1) + 6e5), false); broken = false; // a failed try waits an hour
  assert.equal(await s.daily(at(13, 2)), true); assert.equal(await s.daily(at(13, 23)), false); assert.equal(await s.daily(at(14, 0)), true); assert.equal(n, 3);
});
test('bloxclips: links', () => {
  assert.equal(bloxLink('https://www.tiktok.com/@a.b/video/7718382372063874356?is_from=x')?.url, 'https://www.tiktok.com/@a.b/video/7718382372063874356'); assert.equal(bloxLink('https://youtube.com/shorts/ZX-1W4I8FdM')?.key, 'ZX-1W4I8FdM');
  for (const bad of ['', 'hello', 'javascript:alert(1)', 'https://tiktok.com.evil.com/@a/video/7718382372063874356', 'https://www.tiktok.com/@a']) assert.equal(bloxLink(bad), null);
});
test('bloxclips: sync, check and edit', async () => {
  const url = (k: number) => `https://www.tiktok.com/@me/video/${k}`, A = 70000000001, B = 70000000002, C = 70000000003, OLD = 70000000000; let list: Seen[] = [];
  const s = new BloxStore(':memory:', async () => list); await assert.rejects(s.act('check', {}), /No TikTok account/);
  await s.act('sync', { handle: '@me', videos: [{ url: url(A), status: 'approved', submittedAt: NOW - 9 * DAY, paid: 1.2, unpaid: .1, blox: 1000 }, { url: url(B), status: 'approved', submittedAt: NOW - 8 * DAY, real: 17300, byHand: true, blox: 15900 }], payments: [{ at: '2026-12-12', usd: 5, videos: 1 }] }, NOW);
  await assert.rejects(s.act('check', {}, NOW), /empty list/); assert.equal(s.state().checkedAt, null);
  list = [{ key: String(A), title: 'Hi', postedAt: NOW - 9 * DAY, views: 1100 }, { key: String(C), title: 'New one', postedAt: NOW - DAY, views: 50 }, { key: String(OLD), title: 'Old', postedAt: NOW - 90 * DAY, views: 9 }];
  assert.deepEqual(await s.act('check', {}, NOW), { read: 2, added: 1 });
  const by = (k: number) => s.state().videos.find(x => x.url === url(k))!;
  assert.equal(by(A).real, 1100); assert.equal(by(A).title, 'Hi'); assert.equal(by(B).real, 17300); assert.equal(by(B).byHand, true); assert.equal(by(C).status, 'new'); assert.equal(s.state().videos.length, 3);
  await s.act('edit', { id: by(C).id, status: 'ignored' }, NOW); await s.act('check', {}, NOW + 1); assert.equal(by(C).status, 'ignored');
  await s.act('sync', { videos: [{ url: url(A), paid: 1.5 }] }, NOW + 2); assert.equal(by(A).unpaid, .1); assert.equal(by(A).status, 'approved'); // only what's given changes
  await assert.rejects(s.act('sync', { videos: [{ url: url(A), paid: 9 }, { url: 'nope' }] }, NOW), /isn't a link/); assert.equal(by(A).paid, 1.5); // all or nothing
  await assert.rejects(s.act('add', { url: url(A) }), /already here/); await assert.rejects(s.act('edit', { id: by(A).id, real: -4 }), /whole number/); await assert.rejects(s.act('drop', {}), /doesn't exist/);
});

test('a payment read again without its time is not saved twice', async () => {
  const s = new BloxStore(':memory:', async () => []), pay = (at: string, usd: number) => s.act('sync', { payments: [{ at, usd, videos: 10 }] });
  await pay('2026-12-12T12:17:00', 54.98); await pay('2026-12-12T00:00:00', 54.98); await pay('2026-12-12T12:17:00', 54.98); assert.equal(s.state().payments.length, 1);
  await pay('2026-12-12T18:00:00', 3); await pay('2026-12-19T12:00:00', 54.98); assert.equal(s.state().payments.length, 3);
});
test('bloxclips: everything BloxClips has earned you', async () => {
  const s = new BloxStore(':memory:', async () => []), t = (unpaid: number) => earnedTotals(s.state().earned, s.state().payments, unpaid); assert.equal(t(0).all, 0);
  await s.act('sync', { payments: [{ at: '2026-12-12T12:17:00', usd: 54.98, videos: 10 }] }); await s.act('earned', { extra: [{ at: '2026-11-30', usd: 100 }] }, NOW); assert.equal(t(7).paid, 154.98); assert.equal(t(7).all, 161.98);
  await s.act('earned', { cr: { paid: 600.1, payouts: 200, coming: 12.3 } }, NOW + 1); assert.deepEqual(t(7), { videos: 54.98, extra: 100, cr: 600.1, unpaid: 7, crComing: 12.3, paid: 755.08, coming: 19.3, all: 774.38 }); // the extras stay
  await assert.rejects(s.act('earned', {}), /Give/); await assert.rejects(s.act('earned', { extra: [{ at: 'x', usd: 1 }] }), /date/); await assert.rejects(s.act('earned', { cr: { paid: 5 } }), /number/); assert.equal(t(0).extra, 100); assert.equal(t(0).cr, 600.1);
  await s.act('sync', { payments: [{ at: '2026-12-19T12:00:00', usd: 10, videos: 2 }] }); assert.equal(t(0).paid, 765.08); // a new payment joins by itself
});
test('bloxclips: money per day, the average and the goal', async () => {
  const now = new Date(2026, 11, 13, 12).getTime(), a = v({ id: 1, postedAt: now - 10 * DAY, real: 20000 }), pt = (videoId: number, at: number, views: number) => ({ videoId, at, views });
  const pts = [pt(1, now - 10 * DAY + 1, 10000), pt(1, now - DAY, 10000), pt(1, now, 20000)], m = dailyMoney([a], pts, [], now);
  assert.equal(m.today.toFixed(2), '6.90'); assert.equal(m.days[12].usd.toFixed(2), '6.90'); assert.equal(m.average.toFixed(2), (13.8 / 7).toFixed(2)); assert.equal(m.days.length, 14); assert.equal(m.days[8].usd, 0);
  assert.equal(dailyMoney([{ ...a, status: 'rejected' }, v({ id: 2, status: 'new', postedAt: now - DAY, real: 9000 })], pts, [], now).today, 0); // rejected, or not on BloxClips
  // before the first reading: at least what BloxClips had already paid by then
  const b = v({ id: 3, postedAt: now - 8 * DAY, real: 10000 }), one = [pt(3, now, 10000)], even = dailyMoney([b], one, [], now), real = dailyMoney([b], one, [{ at: now - 6 * DAY, usd: 10, videos: 1 }], now), all = (x: typeof even) => x.days.reduce((n, d) => n + d.usd, 0);
  assert.ok(real.average < even.average); assert.equal(all(real).toFixed(2), all(even).toFixed(2)); assert.equal(all(real).toFixed(2), '13.80'); assert.deepEqual(dailyMoney([], [], [], now).average, 0);
  assert.ok(Math.abs(reelTime('Dg3KrJpuaRx')! - 1797107460000) < 60_000); assert.equal(reelTime('nope'), null);
  const s = new BloxStore(':memory:', async () => []); assert.equal(s.state().goal, 20); await s.act('goal', { perDay: 12.5 }); assert.equal(s.state().goal, 12.5); await assert.rejects(s.act('goal', { perDay: 0 }), /above \$0/); await assert.rejects(s.act('goal', { perDay: 'x' }), /number/);
});
test('bloxclips: YouTube and new Reels', async () => {
  const yt = (k: string) => `https://www.youtube.com/shorts/${k}`, ref = 'UC' + 'a'.repeat(22), asked: string[][] = []; let down = false;
  const s = new BloxStore(':memory:', async () => [{ key: '70000000001', title: 'a', postedAt: NOW - DAY, views: 5 }], async (_, known) => { asked.push(known); if (down) throw new Error('YouTube is down'); return [
    { key: 'known000001', title: 'Mine', postedAt: NOW - 30 * DAY, views: 900 }, { key: 'new00000001', title: 'New Short', postedAt: NOW + DAY, views: 50 }, { key: 'story000001', title: 'In this World doors talk', postedAt: NOW + DAY, views: 7 }, { key: 'old00000001', title: 'Old', postedAt: NOW - 20 * DAY, views: 9 }]; });
  await assert.rejects(s.act('sync', { youtube: { handle: '@me', ref: 'nope' } }, NOW), /UC… id/);
  await s.act('sync', { handle: '@me', instagram: '@mine', youtube: { handle: '@me', ref }, videos: [{ url: yt('known000001'), status: 'rejected', blox: 800 }] }, NOW);
  assert.deepEqual(await s.act('check', {}, NOW + 2 * DAY), { read: 2, added: 1 }); assert.deepEqual(asked[0], ['known000001']);
  const by = (u: string) => s.state().videos.find(x => x.url === u); assert.equal(by(yt('known000001'))!.real, 900); assert.equal(by(yt('known000001'))!.status, 'rejected'); assert.equal(by(yt('new00000001'))!.status, 'new'); assert.equal(by(yt('old00000001')), undefined); assert.equal(by(yt('story000001')), undefined);
  down = true; await s.act('check', {}, NOW + 3 * DAY); assert.deepEqual(s.state().tube, { at: NOW + 2 * DAY, error: 'YouTube is down' }); assert.equal(s.state().checkedAt, NOW + 3 * DAY); assert.equal(by(yt('known000001'))!.real, 900);
  const ig = (c: string) => `https://www.instagram.com/reel/${c}/`, fresh = 'Dg9y-TShGre', old = 'DgHMFgvNLLc'; await assert.rejects(s.act('reels', { account: '@other', videos: [] }, NOW), /isn't your/);
  assert.deepEqual(await s.act('reels', { account: '@mine', videos: [{ url: ig(fresh), real: 10, title: 'Hi' }, { url: ig(old), real: 5 }] }, NOW + 4 * DAY), { read: 1, added: 1 }); assert.equal(by(ig(fresh))!.status, 'new'); assert.equal(by(ig(old)), undefined);
  await s.act('edit', { id: by(ig(fresh))!.id, status: 'approved' }, NOW); await s.act('reels', { account: '@mine', videos: [{ url: ig(fresh), real: 20, title: 'Other' }] }, NOW + 5 * DAY); assert.deepEqual([by(ig(fresh))!.status, by(ig(fresh))!.real, by(ig(fresh))!.title], ['approved', 20, 'Hi']);
});

test('radar: a video is matched by views and post time, and only when the match is clear', async () => {
  const { radarMatch, radarNeedLength, tiktokGuess } = await import('../logic/blox.ts'), H = 3_600_000, at = NOW - 2 * H;
  const P = Buffer.alloc(180, 90).toString('base64'), row = (id: string, platform: 'youtube' | 'tiktok' | 'instagram', views: number, postedAt = NOW - 3 * DAY, perDay = 0, length: number | null = 25.4) => ({ id, platform, postedAt, views, perDay, outlier: 1, length, sig: P });
  const s = (key: string, platform: 'youtube' | 'tiktok', views: number, postedAt = NOW - 3 * DAY, length: number | null = 25, sig: string | null = Buffer.alloc(180, 100).toString('base64')) => ({ platform, key, url: key, account: '@a', accountUrl: 'u', postedAt, views, at: NOW, length, sig });
  const m = radarMatch([row('a', 'youtube', 100_000, NOW - 3 * DAY, 24_000), row('b', 'tiktok', 2_200_000), row('c', 'youtube', 50_000), row('d', 'instagram', 9e5), row('e', 'youtube', 500)],
    [s('y1', 'youtube', 102_100), s('y2', 'youtube', 140_000), s('t1', 'tiktok', 2_300_000, NOW - 3 * DAY + 50 * 60_000), s('y3', 'youtube', 50_500), s('y4', 'youtube', 50_900), s('y5', 'youtube', 500)], at);
  assert.equal(m.get('a')?.key, 'y1'); assert.equal(m.get('b')?.key, 't1'); assert.ok(!m.has('c')); assert.ok(!m.has('d')); assert.ok(!m.has('e')); // c: two fit as well; d: Instagram; e: too few views
  assert.ok(!radarMatch([row('f', 'youtube', 100_000)], [s('y6', 'youtube', 100_200, NOW - 3 * DAY - 2 * 3_600_000)], at).size); // posted two hours apart
  assert.equal(radarMatch([row('g', 'youtube', 100_000)], [s('y7', 'youtube', 93_000)], at).size, 1); assert.ok(!radarMatch([row('g', 'youtube', 100_000)], [s('y7', 'youtube', 75_000)], at).size); // counts lag, but not by that much
  assert.ok(!radarMatch([row('h', 'tiktok', 10_000)], [s('t2', 'tiktok', 10_000, NOW - 3 * DAY - 20 * 60_000)], at).size); // TikTok's time is cut down to the hour, so it can't be earlier
  assert.ok(!radarMatch([row('i', 'youtube', 14_620)], [s('y8', 'youtube', 14_567, NOW - 3 * DAY, 24)], at).size); // same hour and views, but 24 s against 25.4 s: another video
  assert.ok(!radarMatch([row('j', 'youtube', 14_620, NOW - 3 * DAY, 0, null)], [s('y9', 'youtube', 14_620)], at).size); // no length, no answer
  assert.ok(!radarMatch([row('l', 'youtube', 14_620)], [s('y12', 'youtube', 16_000, NOW - 3 * DAY, 25, Buffer.alloc(180, 200).toString('base64'))], at).size); // same hour and length, views 9% apart and another first frame
  assert.equal(radarMatch([row('m', 'youtube', 14_620)], [s('y13', 'youtube', 14_700, NOW - 3 * DAY, 25, Buffer.alloc(180, 200).toString('base64'))], at).size, 1); // views this close need no matching first frame…
  assert.ok(!radarMatch([row('n', 'youtube', 14_620)], [s('y14', 'youtube', 14_700, NOW - 3 * DAY, 25, null)], at).size); // …but one must be readable
  assert.deepEqual(radarNeedLength([row('k', 'youtube', 5000)], [s('y10', 'youtube', 5100, NOW - 3 * DAY, null), s('y11', 'youtube', 9000, NOW - 3 * DAY, null)], at).map(x => x.key), ['y10']);
  assert.equal(sigGap(Buffer.alloc(180, 90).toString('base64'), Buffer.alloc(180, 100).toString('base64')), 10);
  assert.deepEqual([tiktokGuess('@BloxRush-i2m'), tiktokGuess('@Soul_senpai.'), tiktokGuess('@a-b-c-d')], ['@bloxrush', '@soul_senpai.', null]);
});
test('radar: only its own reader can save, and accounts are found from public lists', async () => {
  const SIG = Buffer.alloc(180, 100).toString('base64');
  const find = { tagged: async () => ['AAAAAAAAAAA'], owner: async () => '@Maker-x7z', search: async () => [], ref: async () => 'UC' + 'x'.repeat(22),
    feed: async () => ({ name: 'Maker', videos: [{ key: 'BBBBBBBBBBB', postedAt: NOW - DAY, views: 40_100, short: true }, { key: 'CCCCCCCCCCC', postedAt: NOW - DAY, views: 40_000, short: false }] }), tiktok: async (h: string) => h === '@maker' ? [{ key: '7000000000000000001', title: '', postedAt: NOW - 2 * DAY, views: 9_900, length: 12 }] : [], inspect: async (id: string) => ({ length: id === 'BBBBBBBBBBB' ? 31 : null, sig: SIG }) };
  const s = new BloxStore(':memory:', async () => [], async () => [], find), id = (n: number) => String(n).padStart(24, 'a');
  await assert.rejects(s.act('radar.save', { word: 'guess', at: new Date(NOW).toISOString(), rows: [[id(1), 'y', NOW - DAY, 40_000, 100, 1]] }, NOW), /reader/);
  assert.match(s.reader(4180, NOW), /localhost:4180\/bloxclips#radar=/); const word = s.setting('radarWord').word;
  await s.act('radar.save', { word, at: new Date(NOW).toISOString(), rows: [[id(1), 'y', NOW - DAY, 40_000, 100, 1, 30.6, SIG], [id(2), 't', NOW - 2 * DAY, 10_000, 10, 1, 12.2], [id(3), 'i', NOW, 5e5, 1, 1, null]] }, NOW);
  await assert.rejects(s.act('radar.save', { word, at: new Date(NOW).toISOString(), rows: [] }, NOW), /reader/); // a word works once
  await s.match(NOW); const r = s.radarState();
  assert.deepEqual(r.videos.map(v => [v.platform, v.account, v.url]), [['instagram', null, null], ['youtube', '@Maker-x7z', 'https://www.youtube.com/shorts/BBBBBBBBBBB'], ['tiktok', '@maker', 'https://www.tiktok.com/@maker/video/7000000000000000001']]);
  assert.deepEqual(r.creators.map(c => [c.account, c.videos]), [['@Maker-x7z', 1], ['@maker', 1]]);
});
