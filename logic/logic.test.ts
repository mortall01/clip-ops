import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as L from './logic.ts';

const now = Date.UTC(2026, 11, 4, 12);
const camp = (o = {}): L.Campaign => ({ id: 1, name: 'DEMO', payModel: 'cpm', rateUsd: 0.65, minViews: 5000, maxPayUsd: 500, feePct: 10,
  submitWithinMin: 30, status: 'active', rules: [{ id: 1, kind: 'must', text: 'Has #DEMO', confirmed: true }], ...o });
const acc = (id: number, platform: L.Platform, connected = true): L.Account => ({ id, platform, handle: 'h' + id, connected, campaignIds: [1] });
const clip = (o = {}): L.Clip => ({ id: 1, campaignId: 1, title: 't', caption: 'c', status: 'review', checks: { 1: 'pass' }, ...o });
const post = (o = {}): L.Post => ({ id: 1, clipId: 1, accountId: 1, status: 'posted', url: 'u', draftSentAt: null, postedAt: now, submittedAt: null,
  review: 'not_submitted', platformViews: null, crViews: null, paidUsd: 0, ...o });

test('approval needs every rule passed, confirmed, and an active campaign', () => {
  assert.deepEqual(L.approvalBlockers(clip(), camp()), []);
  for (const checks of [{ 1: 'fail' }, { 1: 'unsure' }, {}]) assert.equal(L.approvalBlockers(clip({ checks }), camp()).length, 1);
  assert.equal(L.approvalBlockers(clip({ caption: ' ' }), camp({ status: 'paused' })).length, 2);
  assert.ok(!L.canMove('editing', 'approved') && L.canMove('review', 'approved'));
});
test('submission window changes tone and closes at exactly 30 minutes', () => {
  const at = (m: number) => L.submitWindow(post({ postedAt: now - m * L.MIN }), camp(), now);
  assert.deepEqual([0, 15, 25, 29.9, 30].map(m => at(m)!.tone), ['calm', 'soon', 'urgent', 'urgent', 'missed']);
  assert.equal(at(29.9)!.minutesLeft, 1);
  assert.equal(L.submitWindow(post({ submittedAt: now }), camp(), now), null);
});
test('a live link that is not submitted is taken over, then you are called until it is', () => {
  const whop = { auto: true, linked: [], seenAt: null, user: 'u', chromeName: 'c', chromeProfile: 'p' };
  const w = (o = {}, x = {}) => ({ campaigns: [camp({ sourceUrl: 'https://contentrewards.com/c/campaigns/1' })], accounts: [acc(1, 'youtube')], clips: [clip({ status: 'approved' })], posts: [post(o)], whop, ...x }) as L.World;
  const left = (m: number, o = {}) => L.leftToSubmit(w({ postedAt: now - m * L.MIN, ...o }), now).length;
  assert.deepEqual([1, 7.9, 8, 29, 30].map(m => left(m)), [0, 0, 1, 1, 0]);
  assert.equal(left(1, { failNote: 'blocked' }), 1, 'straight away when the run got stuck');
  assert.equal(left(10, { submittedAt: now }), 0);
  const call = (m: number, o = {}, x = {}) => { const q = w({ postedAt: now - m * L.MIN, ...o }, x); return L.submitAlarm(q.posts[0], q, now)?.call ?? null; };
  assert.deepEqual([11, 12, 15, 16, 28, 30].map(m => call(m)), [null, 0, 0, 1, 4, null]);
  assert.equal(call(0, {}, { whop: { ...whop, auto: false } }), 0, 'at once when only you can submit it');
  assert.equal(call(20, { submittedAt: now }), null);
  assert.equal(L.awakeUntil(w({ postedAt: now - 5 * L.MIN, dueAt: now - 5 * L.MIN }), now), now + 25 * L.MIN, 'the Mac stays awake until it is submitted');
  assert.equal(L.awakeUntil(w({ postedAt: now - 5 * L.MIN, submittedAt: now }), now), null);
});
test('posting limits', () => {
  const tt = acc(1, 'tiktok');
  const drafts = (n: number, age = 0) => Array.from({ length: n }, (_, i) => post({ id: i, status: 'draft_sent', draftSentAt: now - age }));
  const w = (posts: L.Post[], accounts = [tt]) => ({ campaigns: [camp()], accounts, clips: [clip()], posts });
  assert.equal(L.postBlocker(tt, w(drafts(4)), now), null);
  assert.match(L.postBlocker(tt, w(drafts(5)), now)!, /draft/);
  assert.equal(L.postBlocker(tt, w(drafts(5, L.DAY)), now), null);
  const ig = acc(1, 'instagram');
  assert.match(L.postBlocker(ig, w(Array.from({ length: 50 }, (_, i) => post({ id: i })), [ig]), now)!, /Instagram/);
  assert.equal(L.routeFor(acc(1, 'tiktok', false)), 'manual');
  assert.equal(L.targetsFor(clip(), w([post()])).length, 0, 'never posts a clip twice to one account');
});
test('routes: the iPhone is used only when chosen and ready', () => {
  const phone = (ready: boolean): L.Device[] => [{ id: 1, kind: 'iphone', name: 'iPhone', ready }];
  const ig = acc(1, 'instagram', false);
  assert.equal(L.routeFor(ig, phone(true)), 'manual');
  assert.equal(L.routeFor({ ...ig, route: 'iphone' }, phone(true)), 'iphone');
  assert.equal(L.routeFor({ ...ig, connected: true, route: 'iphone' }, phone(false)), 'api');
  assert.ok(!L.routeOptions(acc(1, 'youtube'), phone(true)).some(o => o.route === 'iphone'));
});
test('only picked channels go out, and a live link is submitted before the next post', () => {
  const accounts = [acc(1, 'youtube'), acc(2, 'tiktok'), acc(3, 'instagram', false), acc(4, 'instagram')];
  const w: L.World = { campaigns: [camp()], accounts, clips: [clip()], posts: [] };
  const plan = L.planPosts(clip(), w, [1, 2, 3], now);
  assert.deepEqual([plan.go.map(g => [g.account.id, g.route]), plan.skip.map(s => s.account.id)], [[[1, 'api'], [2, 'draft'], [3, 'manual']], []]);
  plan.go.pop();
  w.posts = plan.go.map((g, i) => post({ id: i + 1, accountId: g.account.id, status: 'queued', postedAt: null, url: null, route: g.route }));
  const step = () => { const s = L.nextRunStep(w, 1, now); return s && s.do + s.post.id; };
  const seen = [step()]; Object.assign(w.posts[1], { status: 'draft_sent', draftSentAt: now });
  seen.push(step()); w.posts[0].status = 'posting';
  seen.push(step()); Object.assign(w.posts[0], { status: 'posted', postedAt: now, url: 'u' });
  w.posts.push(post({ id: 3, accountId: 4, status: 'queued', postedAt: null, url: null, route: 'api' }));
  seen.push(step()); w.posts[0].submittedAt = now;
  seen.push(step()); Object.assign(w.posts[2], { status: 'posted', postedAt: now, url: 'u', submittedAt: now });
  seen.push(step());
  assert.deepEqual(seen, ['hand_over2', 'post1', 'check1', 'submit1', 'post3', null]);
});
test('automatic rule checks', () => {
  const c = (caption: string, seconds: number | null = 30) => ({ caption, seconds });
  assert.deepEqual([L.autoCheck('caption:#DEMO', c('Hi\n#demo.')), L.autoCheck('caption:#DEMO', c('#DEMOfan')), L.autoCheck('seconds:20-60', c('', 61)), L.autoCheck('seconds:20-60', c('', null)), L.autoCheck(null, c(''))],
    ['pass', 'fail', 'fail', 'unsure', null]);
});
test('views over time: growth between two readings is spread evenly, not put on the day it was read', () => {
  const w = { campaigns: [], accounts: [acc(1, 'youtube')], clips: [], posts: [post()] }, d = [0, 1, 2].map(k => now + k * L.DAY);
  const at = (k: number, views: number) => ({ postId: 1, views, at: d[0] + k * L.DAY });
  assert.deepEqual(L.dailyGains([at(-.5, 100), at(.2, 150), at(.9, 180), at(2.1, 500)], w, d).youtube, [207, 266, 27]); // posted at the start of day 0; the reading before it doesn't count
  assert.deepEqual(L.viewTotals([at(-.5, 100), at(.2, 150), at(.9, 180), at(2.1, 500)], w, d).youtube, [207, 473, 500], 'the total at the end of each day');
  assert.deepEqual(L.viewTotals([at(.2, 150)], w, d, d[1] + L.DAY / 2).youtube, [150, 150, 150], 'today ends now, and nothing comes after the latest reading');
});
test('most urgent action comes first and missed windows are left out', () => {
  const w = { campaigns: [camp()], accounts: [acc(1, 'youtube'), acc(2, 'tiktok')], clips: [clip({ status: 'approved' }), clip({ id: 2 })],
    posts: [post({ id: 1, postedAt: now - 5 * L.MIN }), post({ id: 2, postedAt: now - 22 * L.MIN }), post({ id: 3, postedAt: now - 50 * L.MIN }),
      post({ id: 4, accountId: 2, status: 'draft_sent', postedAt: null, draftSentAt: now })] };
  assert.deepEqual(L.nextActions(w, now).map(a => a.postId ?? a.kind), [2, 1, 4, 'review']);
});
test('board and money stages', () => {
  const w = (...posts: L.Post[]) => ({ campaigns: [camp()], accounts: [acc(1, 'youtube')], clips: [], posts });
  const c = clip({ status: 'approved' });
  assert.equal(L.boardColumn(c, w(), now), 'review', 'no channel is yours to fix');
  const q = (o = {}) => post({ status: 'queued', postedAt: null, url: null, route: 'chrome', dueAt: now + L.HOUR, ...o }), at = (o = {}) => { const x = w(q(o)), n = L.needsYou(c, x, now)[0]; return [L.boardColumn(c, x, now), n?.tone, n?.part]; };
  assert.deepEqual([at(), at({ dueAt: null }), at({ dueAt: now - 2 * L.HOUR }), at({ status: 'failed', failPart: 'caption' }), at({ status: 'posting' }), at({ status: 'posting', dueAt: now - 2 * L.HOUR }), at({ route: 'manual', dueAt: null })],
    [['posting', undefined, undefined], ['review', 'soon', 'time'], ['review', 'urgent', 'time'], ['review', 'urgent', 'caption'], ['posting', undefined, undefined], ['review', 'urgent', 'channel'], ['posting', undefined, undefined]]);
  assert.equal(L.boardColumn(c, w(post()), now), 'posted');
  assert.equal(L.boardColumn(c, w(post({ submittedAt: now, platformViews: 4999 })), now), 'submitted');
  assert.equal(L.boardColumn(c, w(post({ submittedAt: now, platformViews: 5000 })), now), 'printing');
  assert.equal(L.boardColumn(c, w(post({ submittedAt: now, platformViews: 9000, crViews: 4000 })), now), 'submitted', 'their count decides');
  const held = (o = {}) => post({ submittedAt: now, platformViews: 5000, review: 'rejected', reviewNote: 'send a clear screen recording of your analytics', ...o });
  assert.deepEqual([held(), held({ platformViews: 4999 }), held({ reviewNote: 'Not approved' }), held({ review: 'deleted' }), held({ postedAt: now - 99 * L.DAY, submittedAt: now - 99 * L.DAY })].map(p => L.boardColumn(c, w(p), now)),
    ['printing', 'closed', 'closed', 'closed', 'closed'], 'only a rejection that waits for analytics stays in Printing');
  assert.equal(L.moneyStage(held(), camp(), now), 'lost', 'it counts as no money until it is approved again');
  assert.equal(L.boardColumn(c, w(post({ postedAt: now - L.HOUR })), now), 'closed');
  const s = (o: object) => L.moneyStage(post({ submittedAt: now, review: 'approved', ...o }), camp(), now);
  assert.deepEqual([s({ review: 'pending' }), s({ crViews: 4999 }), s({ crViews: 10000 }), s({ crViews: 10000, paidUsd: 5.85 }), s({ review: 'rejected' })],
    ['in_review', 'below_minimum', 'owed', 'paid', 'lost']);
  assert.equal(L.viewGap(post({ platformViews: 1000, crViews: 890 }))!.state, 'check');
  assert.equal(L.viewGap(post({ platformViews: 1000, crViews: 900 }))!.state, 'ok');
});
test('renderer choice protects the Mac', () => {
  const m = (box: object, mac = {}) => L.pickRenderer({ box: { up: true, credits: 5000, ...box }, mac: { onBattery: false, freeGb: 50, rendering: false, ...mac } }).where;
  assert.equal(m({}), 'box');
  assert.equal(m({ credits: 5 }), 'mac');
  for (const mac of [{ onBattery: true }, { freeGb: 9 }, { rendering: true }]) assert.equal(m({ up: false }, mac), 'wait');
});
test('expected pay here matches the database view', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  db.exec("INSERT INTO accounts(id,platform,handle) VALUES(1,'youtube','a')");
  const want = new Map<number, number | null>(); let id = 0;
  for (const payModel of ['cpm', 'per_post', 'pool'] as const) for (const review of ['pending', 'rejected'] as const)
    for (const cr of [null, 0, 4999, 5000, 10000, 769231, 5e6]) {
      id++; const c = camp({ payModel });
      db.prepare('INSERT INTO campaigns(id,name,pay_model,rate_usd,min_views,max_pay_usd) VALUES(?,?,?,?,?,?)').run(id, 'x', payModel, 0.65, 5000, 500);
      db.prepare('INSERT INTO clips(id,campaign_id,title) VALUES(?,?,?)').run(id, id, 't');
      db.prepare('INSERT INTO posts(id,clip_id,account_id,review) VALUES(?,?,1,?)').run(id, id, review);
      db.prepare("INSERT INTO view_snapshots(post_id,source,views) VALUES(?,'platform',20000)").run(id);
      if (cr !== null) db.prepare("INSERT INTO view_snapshots(post_id,source,views) VALUES(?,'content_rewards',?)").run(id, cr);
      want.set(id, L.expectedNet(post({ review, crViews: cr, platformViews: 20000 }), c));
    }
  const rows = db.prepare('SELECT post_id, expected_net_usd e FROM post_results').all() as any[];
  assert.equal(rows.length, id);
  for (const r of rows) assert.equal(r.e, want.get(r.post_id), `post ${r.post_id}`);
});

test('a rate change keeps the old rate for clips submitted before it, here and in the database view', () => {
  const cut = Date.UTC(2026, 11, 17, 8), c = camp({ payModel: 'cpm', rateUsd: 1, minViews: 1000, maxPayUsd: null, feePct: 10, earlierRates: [{ before: cut, usd: 0.75 }] });
  const at = (ms: number | null) => post({ review: 'approved', crViews: 10000, platformViews: 10000, submittedAt: ms });
  assert.equal(L.expectedNet(at(cut - 1), c), 6.75, 'before the change: $0.75');
  assert.equal(L.expectedNet(at(cut), c), 9, 'from the change on: $1');
  assert.equal(L.expectedNet(at(null), c), 9, 'not submitted yet: today\'s rate');
  assert.equal(L.payAt(10000, c, at(cut - 1)), 6.75);
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  db.exec("INSERT INTO accounts(id,platform,handle) VALUES(1,'youtube','a'),(2,'youtube','b')");
  db.exec(`INSERT INTO campaigns(id,name,pay_model,rate_usd,min_views,earlier_rates) VALUES(1,'x','cpm',1,1000,'[{"before":"2026-12-17 08:00:00","usd":0.75}]')`);
  db.exec("INSERT INTO clips(id,campaign_id,title) VALUES(1,1,'t')");
  db.exec("INSERT INTO posts(id,clip_id,account_id,review,submitted_at) VALUES(1,1,1,'approved','2026-12-17 07:59:59'),(2,1,2,'approved','2026-12-17 08:00:00')");
  db.exec("INSERT INTO view_snapshots(post_id,source,views) VALUES(1,'content_rewards',10000),(2,'content_rewards',10000)");
  assert.deepEqual((db.prepare('SELECT expected_net_usd e FROM post_results ORDER BY post_id').all() as any[]).map(r => r.e), [6.75, 9]);
});

const vid = (o = {}): L.ChannelVideo => ({ accountId: 1, videoId: 'v', file: 'A.mp4', title: 't', privacy: 'public', publishedAt: now, views: 5, seenAt: now, ...o });
test('a clip already public on every channel is a duplicate, a private copy is not', () => {
  const c = clip({ file: 'a.MP4' }), w = (o = {}): L.World => ({ campaigns: [camp()], accounts: [acc(1, 'youtube')], clips: [c], posts: [], videos: [vid()], ...o });
  assert.deepEqual([L.isDuplicate(c, w()), L.boardColumn(c, w(), now), L.targetsFor(c, w()).length, L.nextActions(w(), now).length], [true, 'duplicate', 0, 0]);
  const hidden = w({ videos: [vid({ privacy: 'private' })] }); assert.deepEqual([L.isDuplicate(c, hidden), L.hiddenCopy(c, 1, hidden)?.videoId, L.targetsFor(c, hidden).length], [false, 'v', 1]);
  assert.equal(L.isDuplicate(c, w({ videos: [vid({ privacy: 'scheduled' })] })), true);
  const two = [acc(1, 'youtube'), acc(2, 'tiktok')]; assert.deepEqual([L.isDuplicate(c, w({ accounts: two })), L.targetsFor(c, w({ accounts: two })).map(a => a.id)], [false, [2]]);
  assert.equal(L.isDuplicate(c, w({ accounts: two, campaigns: [camp({ multiChannel: false })] })), true);
  assert.equal(L.isDuplicate(c, w({ posts: [post()] })), false, 'our own post is not a duplicate of itself');
  const q = w({ posts: [post({ status: 'queued', postedAt: null, url: null, route: 'chrome' })] }); assert.equal(L.nextRunStep(q, 1, now), null);
  assert.equal(L.planPosts(c, w({ accounts: two, videos: [], campaigns: [camp({ multiChannel: false })] }), [1, 2], now).go.length, 1);
});
test('a timed post is taken when its time allows, and held when it is too late', () => {
  const at = (dueAt: number | null, route: L.Route = 'chrome') => post({ status: 'queued', postedAt: null, url: null, route, dueAt }), t = (d: number, r?: L.Route) => L.timing(at(now + d, r), now);
  assert.deepEqual([t(11 * L.MIN), t(10 * L.MIN), t(10 * L.MIN, 'iphone'), t(0, 'iphone'), t(-60 * L.MIN), t(-61 * L.MIN), L.timing(at(null), now)], ['wait', 'due', 'wait', 'due', 'due', 'late', 'none']);
  const step = (p: L.Post, timed: boolean, n = now) => L.nextRunStep({ campaigns: [camp()], accounts: [acc(1, 'youtube')], clips: [clip({ status: 'approved' })], posts: [p] }, 1, n, timed)?.do ?? null;
  assert.deepEqual([step(at(null), true), step(at(null), false), step(at(now + 5 * L.MIN), true), step(at(now - 2 * L.HOUR), false)], [null, 'post', 'post', null]);
});
test('free times skip the past and what is taken on that channel', () => {
  const n = new Date(2026, 11, 4, 13).getTime(), at = (d: number, h: number) => new Date(2026, 11, 4 + d, h).getTime(), w: L.World = { campaigns: [], accounts: [], clips: [], posts: [post({ dueAt: at(0, 17) })] };
  assert.deepEqual(L.freeSlots(['12:00', '17:00'], w, [1], n, 2), [at(1, 12), at(1, 17)]); assert.deepEqual(L.freeSlots(['12:00', '17:00'], w, [2], n, 1), [at(0, 17)]);
});
test('the Mac stays awake until the last post of the next day', () => {
  const q = (h: number, o = {}) => post({ id: h, accountId: h, status: 'queued', postedAt: null, url: null, route: 'chrome', dueAt: now + h * L.HOUR, ...o }), w = (...posts: L.Post[]) => ({ campaigns: [camp()], accounts: [], clips: [clip()], posts }), h = (...p: L.Post[]) => { const t = L.awakeUntil(w(...p), now); return t && (t - now) / L.HOUR; };
  assert.deepEqual([h(), h(q(2), q(5), q(30)), h(q(3, { route: 'manual' })), h(q(-2)), h(q(1, { status: 'failed' }))], [null, 6.5, null, null, null]);
});
test('budget left and when to keep posting', () => {
  const c = (used: number | null, total: number | null, at: number | null = now) => ({ id: 1, name: 'x', payModel: 'cpm', rateUsd: 1, minViews: 0, maxPayUsd: null, feePct: 10, submitWithinMin: 30, status: 'active', rules: [], budgetUsd: total, budgetUsedUsd: used, budgetAt: at }) as L.Campaign;
  assert.equal(L.budgetLeft(c(null, null), now), null);
  assert.deepEqual(L.budgetLeft(c(800, 10000), now), { used: 800, total: 10000, left: 9200, pct: 8, tone: 'plenty', old: false });
  assert.equal(L.budgetLeft(c(9500, 10000), now)!.tone, 'almost'); assert.equal(L.budgetLeft(c(10000, 10000), now)!.tone, 'gone');
  assert.equal(L.budgetLeft(c(1, 10, now - 6 * L.HOUR), now)!.old, true, 'a reading older than a few runs is old');
});
test('rule summary says who checked what', () => {
  const camp = { id: 1, name: 'x', payModel: 'cpm', rateUsd: 1, minViews: 0, maxPayUsd: null, feePct: 10, submitWithinMin: 30, status: 'active', rules: [1, 2, 3, 4].map(id => ({ id, kind: 'must', text: 'r' + id, confirmed: true })) } as L.Campaign;
  const clip = { checks: { 1: 'pass', 2: 'pass', 3: 'fail' }, checkedBy: { 1: 'system', 2: 'claude', 3: 'claude' } } as unknown as L.Clip, s = L.ruleSummary(clip, camp);
  assert.deepEqual([s.all, s.app, s.claude, s.you, s.fail.map(r => r.id), s.open.map(r => r.id)], [4, 1, 1, 0, [3], [4]]);
});
test('night slots: channels follow each other, and approved clips take the earliest free slot', () => {
  const n: L.Night = { on: true, start: '18:00', perChannel: 2, gapMin: 180, staggerMin: 10, accountIds: [1, 2] }, day = new Date(2026, 11, 4).getTime(), at = (h: number, m = 0) => new Date(2026, 11, 4, h, m).getTime();
  assert.deepEqual(L.nightSlots(n, day).map(s => [s.accountId, s.at]), [[1, at(18)], [2, at(18, 10)], [1, at(21)], [2, at(21, 10)]]);
  assert.equal(L.nightProblem({ ...n, staggerMin: 50, gapMin: 90 }), '2 channels 50 minutes apart don\'t fit in 90 minutes. Space the slots out more, or the channels less.');
  assert.match(L.nightProblem({ ...n, perChannel: 9 })!, /1 to 8/); assert.equal(L.nightProblem(n), null);
  const w = (posts: L.Post[] = [], clips = [clip({ id: 1, status: 'approved' }), clip({ id: 2, status: 'approved' }), clip({ id: 3, status: 'approved' })]) => ({ campaigns: [camp()], accounts: [{ ...acc(1, 'youtube'), chromeProfile: 'P' }, { ...acc(2, 'youtube'), chromeProfile: 'P' }, { ...acc(3, 'youtube'), chromeProfile: 'P' }], clips, posts }) as L.World;
  const noon = at(12), put = L.fillNight(w(), n, noon);
  assert.deepEqual(put.map(x => [x.clipId, x.accountId, x.at]), [[1, 1, at(18)], [2, 2, at(18, 10)], [3, 1, at(21)]], 'one channel each, earliest first, never a held channel');
  const queued = post({ id: 9, clipId: 2, accountId: 2, status: 'queued', url: null, postedAt: null, dueAt: null, route: 'chrome' }), taken = post({ id: 8, clipId: 1, accountId: 1, status: 'queued', url: null, postedAt: null, dueAt: at(18, 5), route: 'chrome' });
  assert.deepEqual(L.fillNight(w([queued, taken]), n, noon).map(x => [x.clipId, x.postId, x.accountId, x.at]), [[2, 9, 2, at(18, 10)], [3, null, 1, at(21)]], 'its own channel, and a slot with a post near it is taken');
  assert.deepEqual(L.fillNight(w(), { ...n, on: false }, noon), []);
  assert.deepEqual(L.nightPick(clip({ status: 'review' }), w(), n, at(17, 50)), { accountId: 2, at: at(18, 10) }, 'too close to get ready is skipped');
  assert.equal(L.tonight(n, at(21, 30)), day); assert.equal(L.tonight(n, at(23, 30)), new Date(2026, 11, 5).getTime(), 'once its slots are over, the next night');
  assert.equal(L.tonight({ ...n, start: '00:00' }, at(22)), new Date(2026, 11, 5).getTime(), 'a night from midnight is the one coming up'); assert.equal(L.tonight({ ...n, perChannel: 3 }, new Date(2026, 11, 5, 0, 30).getTime()), day, 'after midnight it is still last night');
  assert.equal(L.tonight({ ...n, perChannel: 1 }, new Date(2026, 11, 5, 0, 30).getTime()), new Date(2026, 11, 5).getTime());
});

test('the watchdog wakes before each timed post, for a half-done post, and for a link left unsubmitted', () => {
  const at = (m: number) => now + m * L.MIN, q = (o = {}) => post({ status: 'queued', url: null, postedAt: null, route: 'chrome', ...o });
  const w = (posts: L.Post[]) => ({ campaigns: [camp()], accounts: [acc(1, 'youtube'), acc(2, 'youtube')], clips: [clip({ id: 1, status: 'approved', title: 'Speed 4 - Hi' })], posts }) as L.World;
  const plan = w([q({ id: 1, dueAt: at(60) }), q({ id: 2, accountId: 2, dueAt: at(30) }), q({ id: 3, dueAt: null }), q({ id: 4, dueAt: at(-90) }), q({ id: 5, dueAt: at(40), route: 'manual' })]);
  assert.deepEqual(L.wakes(plan, now).map(x => [x.postId, x.at]), [[2, at(20)], [1, at(50)]], '10 minutes early; no time, too late or yours to post: none');
  assert.equal(L.wakes(plan, now)[0].why, `Post Speed 4 at ${new Date(at(30)).toTimeString().slice(0, 5)}`);
  const half = post({ id: 6, status: 'posting', url: null, postedAt: null, dueAt: at(-5), route: 'chrome' });
  assert.deepEqual(L.wakes(w([half]), now).map(x => [x.key, x.at]), [['6:check:' + at(-5), at(5)]], 'started, never confirmed: look after 10 minutes');
  assert.deepEqual(L.wakes(w([{ ...half, dueAt: at(-61) }]), now), [], 'over an hour late: left to you');
  const live = post({ id: 7, postedAt: at(-3), dueAt: at(-3) });
  assert.deepEqual(L.wakes(w([live]), now).map(x => [x.key, x.at]), [['7:submit', at(5)]], 'unsubmitted 8 minutes after going public');
  assert.deepEqual(L.wakes(w([{ ...live, failNote: 'Not linked' }, { ...live, id: 8, submittedAt: now }, { ...live, id: 9, postedAt: at(-40) }]), now), [], 'a run said it can\'t, it\'s done, or the window closed');
});

test('money comes from view growth: straight lines between counts, paid only past the minimum', () => {
  const c = camp({ rateUsd: 1, minViews: 1000, maxPayUsd: 600, feePct: 10 }), H = L.HOUR;
  assert.equal(L.payAt(999, c), 0, 'below the minimum: nothing');
  assert.equal(L.payAt(2000, c), 1.8, '$1 per 1,000, less 10%');
  const p = post({ postedAt: now - 48 * H, platformViews: 4000, review: 'pending' });
  const snaps = [{ postId: 1, views: 2000, at: now - 24 * H }, { postId: 1, views: 4000, at: now }];
  assert.equal(L.viewsAt(p, snaps, now - 36 * H), 1000, 'halfway between going up (0) and the first count');
  assert.equal(L.viewsAt(p, snaps, now + H), 4000, 'flat after the latest count');
  const w = { campaigns: [c], accounts: [acc(1, 'youtube')], clips: [clip({ status: 'approved' })], posts: [p] } as L.World, b = L.moneyBoard(w, snaps, now);
  assert.equal(b.views24, 2000); assert.equal(Math.round(b.day * 100) / 100, 1.8, '2,000 views in a day on a clip past the minimum');
  assert.equal(b.over1k, 1); assert.deepEqual(b.growing.map(x => [x.gained, x.pct]), [[2000, 100]]);
  assert.equal(Math.round(b.days.reduce((n, d) => n + d.usd, 0) * 100) / 100, 3.6, 'the 14 days add up to what it earns in all');
  assert.equal(L.moneyBoard({ ...w, posts: [{ ...p, review: 'deleted' }] }, snaps, now).day, 0, 'a deleted clip earns nothing');
});

test('a run opens Content Rewards\' profile and those of channels posting within 2 hours', () => {
  const a = (id: number, dir: string | null, route: L.Route | null = null): L.Account => ({ ...acc(id, 'youtube'), chromeProfile: dir, route });
  const q = (id: number, accountId: number, dueAt: number, o = {}) => post({ id, accountId, status: 'queued', postedAt: null, url: null, dueAt, ...o });
  const w: L.World = { campaigns: [camp()], clips: [clip()], whop: { chromeName: 'me', chromeProfile: 'Profile 1', user: 'me', auto: true, linked: [], seenAt: null },
    accounts: [a(1, 'Profile 2'), a(2, 'Profile 6'), a(3, 'Profile 2'), a(4, 'Profile 7', 'manual'), a(5, null)],
    posts: [q(1, 1, now + 30 * L.MIN), q(2, 2, now + 3 * L.HOUR), q(3, 3, now + L.HOUR), q(4, 4, now), q(5, 5, now), post({ id: 6, accountId: 2 })] };
  assert.deepEqual(L.profilesToOpen(w, now), ['Profile 1', 'Profile 2']);
  assert.deepEqual(L.profilesToOpen(w, now, true), ['Profile 1', 'Profile 2', 'Profile 6']);
  assert.deepEqual(L.profilesToOpen({ ...w, posts: [] }, now), ['Profile 1']);
});

test('a post rejected for its analytics is read, then recorded once its audience is good enough', () => {
  const why = 'send a clear screen recording of your analytics for your clip in Whop support chat.', rule = L.PROOF;
  const an = (o = {}): L.Analytics => ({ postId: 1, submissionId: 'abcd1234', checkedAt: now - L.DAY, views: 900, shortsPct: 93.4, countries: [['United States', 26.2], ['India', 11.4], ['United Kingdom', 8.6]], recording: null, recordedAt: null, sentAt: null, ...o });
  const w = (a: L.Analytics[] = [], p = {}, c = {}) => ({ campaigns: [camp(c)], accounts: [acc(1, 'youtube')], clips: [clip({ status: 'approved' })], posts: [post({ review: 'rejected', reviewNote: why, submittedAt: now, ...p })], analytics: a }) as L.World;
  const state = (a?: L.Analytics[], p = {}) => { const q = w(a, p); return L.proofState(q.posts[0], q, rule); };
  assert.equal(state([], { reviewNote: 'Not approved: the campaign ran out of budget' }), null, 'another reason is a real rejection');
  assert.equal(state([], { review: 'approved' }), null);
  assert.deepEqual([state([], { review: 'pending' }), state([], { review: 'pending', submittedAt: null }), state([], { review: 'pending', status: 'queued' })], ['new', null, null], 'a submitted pending post is read too');
  assert.equal(L.rejectedForProof(w([], { review: 'pending' }).posts[0]), false);
  assert.deepEqual([state(), state([an()]), state([an({ countries: [['United States', 20], ['India', 60]] })]), state([an({ countries: [] })]), state([an({ shortsPct: null })])], ['new', 'ready', 'low', 'waiting', 'waiting']);
  assert.deepEqual([state([an({ recording: '/x.mp4' })]), state([an({ recording: '/x.mp4', sentAt: now })])], ['recorded', 'sent']);
  assert.deepEqual([L.tier1Pct(an(), rule), L.usPct(an()), L.tier1Pct(an({ countries: [] }), rule)], [34.8, 26.2, null]);
  assert.equal(L.tier1Pct(an({ countries: [['United States', 30]] }), rule), 30); assert.equal(state([an({ countries: [['United States', 30]] })]), 'ready', 'exactly 30% is enough');
  const low = { countries: [['India', 80]] as [string, number][] }, daily = (a: L.Analytics[], c = {}) => L.proofDaily(w(a, {}, c), rule, now).length;
  assert.deepEqual([daily([an(low)]), daily([an({ countries: [] })]), daily([an({ ...low, checkedAt: now })]), daily([]), daily([an()])], [1, 1, 0, 0, 0], 'once a day, never the new or the ready ones');
  assert.deepEqual([daily([an(low)], { status: 'ended' }), daily([an(low)], { hidden: true })], [0, 0], 'only while the campaign is live');
  assert.equal(L.proofToCheck(w(), rule).length, 1); assert.equal(L.proofToRecord(w([an()]), rule).length, 1); assert.equal(L.proofToRecord(w([an()], {}, { status: 'ended' }), rule).length, 0);
});
