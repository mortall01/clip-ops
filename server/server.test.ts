import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from './store.ts';
import { parseFeed } from './feeds.ts';
import * as L from '../logic/logic.ts';
import { DAY, HOUR, MIN, channelSum, linkedOnWhop, nextRunStep, paidOn, submitBlocker, viewGap } from '../logic/logic.ts';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'clipops-')), s = new Store(':memory:', () => ({ seconds: 30 }));
  writeFileSync(join(dir, 'DEMO 07 - Test.mp4'), 'x'); writeFileSync(join(dir, 'notes.txt'), 'x'); symlinkSync('/etc/hosts', join(dir, 'sneaky.mp4'));
  const c = s.act('campaign.save', { name: 'C', rateUsd: .65, minViews: 5000, maxPayUsd: 500, folder: dir, captionTemplate: '{title}\n#DEMO' }).id;
  s.act('rule.save', { campaignId: c, kind: 'must', text: 'tag', auto: 'caption:#DEMO' }); s.act('rule.save', { campaignId: c, kind: 'must_not', text: 'logos' });
  const yt = s.act('account.save', { platform: 'youtube', handle: '@y', campaignIds: [c] }).id, tt = s.act('account.save', { platform: 'tiktok', handle: '@t', campaignIds: [c] }).id;
  s.act('account.connect', { id: yt, connectionRef: 'ca_1' });
  return { s, c, yt, tt };
}
test('a clip goes from a file to paid, and every gate holds', () => {
  const { s, c, yt, tt } = setup(), no = (a: string, d: object, why: RegExp) => assert.throws(() => s.act(a, d), why);
  assert.deepEqual(s.files(c).map(f => f.name).sort(), ['DEMO 07 - Test.mp4', 'sneaky.mp4']);
  no('clip.file', { campaignId: c, file: '../x.mp4' }, /Pick a video/); no('clip.file', { campaignId: c, file: 'sneaky.mp4' }, /outside/);
  const id = s.act('clip.file', { campaignId: c, file: 'DEMO 07 - Test.mp4' }).id, clip = () => s.world().clips[0];
  assert.deepEqual([clip().caption, clip().status, Object.values(clip().checks)], ['Test\n#DEMO', 'review', ['pass']]);
  no('clip.approve', { id, accountIds: [yt] }, /not active.*Confirm.*Needs your eye/); no('clip.move', { id, to: 'approved' }, /approve/);
  s.act('rules.confirm', { campaignId: c }); s.act('clip.check', { id, ruleId: 'rest', result: 'pass' });
  s.act('clip.save', { id, caption: 'no tag' }); no('clip.approve', { id, accountIds: [yt] }, /Breaks a rule/); s.act('clip.save', { id, caption: 'x #DEMO' });
  no('clip.approve', { id, accountIds: [] }, /Pick at least/); assert.equal(clip().status, 'review');
  s.act('clip.approve', { id, accountIds: [yt, tt] }); no('clip.add_channels', { id, accountIds: [yt] }, /doesn't have/);
  const [a, b] = s.world().posts; assert.deepEqual([a.route, b.route], ['api', 'manual']);
  assert.equal(nextRunStep(s.world(), id, Date.now())!.do, 'post'); s.act('post.start', { id: a.id }); no('post.start', { id: a.id }, /already started/);
  assert.equal(nextRunStep(s.world(), id, Date.now())!.do, 'check'); no('post.cancel', { id: a.id }, /may already/);
  no('post.live', { id: a.id, url: 'https://evil.com/youtube.com/x' }, /isn't a YouTube/); no('post.live', { id: a.id, url: 'https://notyoutube.com/x' }, /isn't a/); no('post.submitted', { id: a.id }, /Post it/);
  s.act('post.live', { id: a.id, url: 'https://youtube.com/shorts/abc' }); assert.equal(nextRunStep(s.world(), id, Date.now())!.do, 'submit');
  s.act('post.submitted', { id: a.id }); assert.equal(nextRunStep(s.world(), id, Date.now()), null);
  s.act('post.views', { id: a.id, source: 'platform', views: 10 }); s.act('post.views', { id: a.id, source: 'platform', views: 25 }); no('post.views', { id: a.id, source: 'platform', views: '' }, /whole/);
  s.act('post.review', { id: a.id, review: 'approved' }); s.act('post.payout', { id: a.id, netUsd: 5.85 });
  const p = s.world().posts[0]; assert.deepEqual([p.platformViews, p.crViews, p.paidUsd, p.review], [25, null, 5.85, 'approved']);
  assert.ok(Math.abs(p.postedAt! - Date.now()) < MIN, 'times survive the trip through the database');
});
test('a changed rule must be confirmed and checked again', () => {
  const { s, c } = setup(), id = s.act('clip.file', { campaignId: c, file: 'DEMO 07 - Test.mp4' }).id; s.act('rules.confirm', { campaignId: c }); s.act('clip.check', { id, ruleId: 'rest', result: 'pass' });
  const r = s.world().campaigns[0].rules[1]; s.act('rule.save', { ...r, campaignId: c, text: 'logos or text' });
  assert.equal(s.world().clips[0].checks[r.id], undefined); assert.equal(s.world().campaigns[0].rules[1].confirmed, false);
});
test('a first start is empty, and backups are kept to 14', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'clipops-')), s = new Store(dir);
  const w = s.world(); assert.deepEqual([w.campaigns.map(c => [c.name, c.status]), w.accounts, w.clips, w.posts], [[], [], [], []]);
  for (let i = 0; i < 16; i++) s.backup(Date.now() + i * DAY);
  const { readdirSync } = await import('node:fs'); assert.equal(readdirSync(join(dir, 'backups')).length, 14);
});

test('an edit keeps the fields it does not mention', () => {
  const { s, c, yt } = setup();
  s.act('campaign.save', { id: c, rateUsd: 3 }); s.act('account.save', { id: yt, chromeProfile: 'Profile 2' });
  const camp = s.world().campaigns.find(x => x.id === c)!, a = s.world().accounts.find(x => x.id === yt)!;
  assert.deepEqual([camp.name, camp.rateUsd, camp.maxPayUsd, camp.captionTemplate], ['C', 3, 500, '{title}\n#DEMO']);
  assert.deepEqual([a.handle, a.chromeProfile, a.campaignIds, a.connected], ['@y', 'Profile 2', [c], true]);
});

test('a Chrome profile takes your own name for it and a pasted path', () => {
  const { s, c, yt, tt } = setup(), get = (id: number) => { const a = s.world().accounts.find(x => x.id === id)!; return [a.chromeName, a.chromeProfile]; };
  s.act('account.save', { id: yt, chromeName: 'Clips profile' }); assert.deepEqual(get(yt), ['Clips profile', null]);
  s.act('account.save', { id: tt, chromeName: 'Clips profile', chromeProfile: '/Users/x/Library/Application Support/Google/Chrome/Profile 3' });
  assert.deepEqual([get(yt), get(tt)], [['Clips profile', 'Profile 3'], ['Clips profile', 'Profile 3']]);
  const ig = s.act('account.save', { platform: 'instagram', handle: '@i', chromeName: 'Clips profile', campaignIds: [c] }).id; assert.deepEqual(get(ig), ['Clips profile', 'Profile 3']);
  s.act('account.save', { id: ig, chromeName: 'Other' }); assert.deepEqual(get(ig), ['Other', null]);
  assert.throws(() => s.act('account.save', { id: yt, chromeProfile: '--bad' }), /isn't a Profile Path/);
});

test('a swapped video brings its own title, and an approval can be taken back until posting starts', () => {
  const { s, c, yt } = setup(), clip = () => s.world().clips[0], dir = s.world().campaigns[0].folder!; writeFileSync(join(dir, 'DEMO 08 - Other.mp4'), 'x');
  const id = s.act('clip.file', { campaignId: c, file: 'DEMO 07 - Test.mp4' }).id, ok = () => { s.act('clip.check', { id, ruleId: 'rest', result: 'pass' }); s.act('clip.approve', { id, accountIds: [yt] }); };
  s.act('rules.confirm', { campaignId: c }); s.act('clip.move', { id, to: 'editing' }); s.act('clip.file', { id, file: 'DEMO 08 - Other.mp4' });
  assert.deepEqual([clip().title, clip().caption, clip().file], ['DEMO 08 - Other', 'Other\n#DEMO', 'DEMO 08 - Other.mp4']);
  ok(); s.act('clip.reopen', { id }); assert.deepEqual([clip().status, s.world().posts.length, Object.values(clip().checks)], ['review', 0, ['pass']]);
  ok(); s.act('post.start', { id: s.world().posts[0].id }); assert.throws(() => s.act('clip.reopen', { id }), /already started/);
  const idea = s.act('clip.idea', { campaignId: c, title: 'My own title' }).id; s.act('clip.file', { id: idea, file: 'DEMO 07 - Test.mp4' });
  assert.equal(s.world().clips.find(x => x.id === idea)!.title, 'My own title');
});

test('Chrome route: pick a time, start just before it, go live', () => {
  const { s, c, yt, tt } = setup(), now = Date.now(), no = (a: string, d: object, why: RegExp) => assert.throws(() => s.act(a, d), why), post = () => s.world().posts[0];
  s.act('account.connect', { id: yt, connectionRef: null }); s.act('account.save', { id: yt, chromeName: 'Me', chromeProfile: 'Profile 2', channelRef: 'UC' + 'a'.repeat(22) });
  const id = s.act('clip.file', { campaignId: c, file: 'DEMO 07 - Test.mp4' }).id; s.act('rules.confirm', { campaignId: c }); s.act('clip.check', { id, ruleId: 'rest', result: 'pass' });
  no('clip.approve', { id, accountIds: [yt], at: now - HOUR }, /passed/); s.act('clip.approve', { id, accountIds: [yt], at: now + 48 * HOUR }); assert.deepEqual([post().route, post().dueAt! - now > 47 * HOUR], ['chrome', true]);
  no('post.start', { id: post().id }, /set for later/); s.act('post.schedule', { id: post().id, at: now + 5 * MIN }); s.act('post.start', { id: post().id });
  assert.equal(post().status, 'posting'); no('post.schedule', { id: post().id, at: now + 3 * HOUR }, /hasn't started/); no('clip.reopen', { id }, /already started/);
  s.act('post.live', { id: post().id, url: 'https://www.youtube.com/shorts/abc', postedAt: now }); assert.equal(post().status, 'posted');
  s.act('channel.sync', { id: yt, videos: [{ videoId: 'abc', file: 'DEMO 07 - Test.mp4', title: 'T', privacy: 'public', views: 12 }] }); assert.equal(post().platformViews, 12);
  s.act('channel.sync', { id: yt, videos: [{ videoId: 'abc', title: 'T', privacy: 'public', views: 20 }] }); assert.deepEqual([s.world().videos![0].file, post().platformViews], ['DEMO 07 - Test.mp4', 20]);
  assert.deepEqual([s.files(c).find(f => f.name.includes('07')), s.world().accounts.find(a => a.id === tt)!.channelRef], [undefined, null]);
  no('times.save', { times: ['25:00'] }, /looks like/); s.act('times.save', { times: ['18:00', '', '09:30', '18:00'] }); assert.deepEqual(s.times(), ['09:30', '18:00']);
});
test('an older database is upgraded without losing a row', () => {
  const dir = mkdtempSync(join(tmpdir(), 'clipops-')); mkdirSync(join(dir, 'backups'));
  const old = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/CREATE TABLE channel_videos[\s\S]*?\n\);/, '').replace(/^ {2}(due_at|multi_channel|channel_ref) .*\n/gm, '').replaceAll("'chrome',", '').replace("'scheduled','draft_sent'", "'draft_sent'");
  const db = new DatabaseSync(join(dir, 'clipops.db')); db.exec(old); assert.ok(!/due_at|channel_videos/.test(old));
  db.exec("INSERT INTO campaigns(id,name) VALUES(3,'DEMO'); INSERT INTO rules(campaign_id,kind,text) VALUES(3,'must','x'); INSERT INTO accounts(id,platform,handle,chrome_profile) VALUES(5,'youtube','@y','Profile 2'); INSERT INTO campaign_accounts VALUES(3,5); INSERT INTO clips(id,campaign_id,title) VALUES(7,3,'t'); INSERT INTO posts(id,clip_id,account_id,route) VALUES(9,7,5,'api'); INSERT INTO view_snapshots(post_id,source,views) VALUES(9,'platform',4)"); db.close();
  for (const s of [new Store(dir), new Store(dir)]) { const w = s.world(); assert.deepEqual([w.campaigns[0].id, w.campaigns[0].multiChannel, w.campaigns[0].rules.length, w.accounts[0].campaignIds, w.posts[0].id, w.posts[0].platformViews, w.posts[0].dueAt], [3, true, 1, [3], 9, 4, null]); s.act('account.save', { id: 5, route: 'chrome' }); s.db.close(); }
});
test('every video gets its own folder, with its text and its history beside it', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'clipops-'))), s = new Store(':memory:', () => ({ seconds: 30 })), put = (f: string, t = 'x') => writeFileSync(join(dir, f), t), old = new Date(Date.now() - HOUR);
  const c = s.act('campaign.save', { name: 'C', folder: dir, captionTemplate: '{title} #DEMO' }).id, yt = s.act('account.save', { platform: 'youtube', handle: '@y', campaignIds: [c] }).id, read = (...p: string[]) => readFileSync(join(dir, ...p), 'utf8');
  s.act('rule.save', { campaignId: c, kind: 'must', text: 'tag', auto: 'caption:#DEMO' }); s.act('rules.confirm', { campaignId: c });
  put('DEMO 07 - New.mp4', 'v1'); put('DEMO 07 - New.md', '# notes\n\n## Title\nThe real title | one\n\n## Description\nLine one\n\n#DEMO #x\n\n## Source\nabc 1:00'); put('DEMO 08 - Other.mp4'); put('README.md', 'mine');
  const id = s.act('clip.file', { campaignId: c, file: 'DEMO 07 - New.mp4' }).id, clip = () => s.world().clips.find(x => x.id === id)!, F7 = 'Video 07 - New';
  assert.deepEqual([clip().postTitle, clip().caption, clip().file], ['The real title | one', 'Line one\n\n#DEMO #x', 'DEMO 07 - New.mp4']);
  assert.deepEqual(readdirSync(join(dir, F7)).sort(), ['DEMO 07 - New.md', 'DEMO 07 - New.mp4']); assert.deepEqual(s.files(c).map(f => f.name), ['DEMO 08 - Other.mp4']);
  s.records(); assert.equal(read('README.md'), 'mine', 'a file someone else wrote is left alone'); rmSync(join(dir, 'README.md')); s.records(); assert.match(read(F7, 'details.md'), /## Title\n\nThe real title[\s\S]*Nowhere yet/); assert.match(read('README.md'), /DEMO 08 - Other\.mp4 \(no folder yet\)/);
  // a new version: the old one is kept
  s.act('clip.move', { id, to: 'editing' }); put('DEMO 07 - New.mp4', 'v2'); s.act('clip.file', { id, file: 'DEMO 07 - New.mp4' }); assert.equal(read(F7, 'DEMO 07 - New.mp4'), 'v2'); assert.equal(readdirSync(join(dir, F7, 'Old versions')).length, 1);
  // posted: the history says where and when
  s.act('clip.approve', { id, accountIds: [yt] }); const p = s.world().posts[0].id; s.act('post.live', { id: p, url: 'https://youtube.com/shorts/abc' }); s.records();
  assert.match(read(F7, 'details.md'), /\| YouTube \| @y \| .*20\d\d.* \| The real title \\\| one \| https:\/\/youtube.com\/shorts\/abc \| Not yet/); assert.match(read('README.md'), /Video 07 - New \| Posted, not submitted yet \| YouTube \| @y/);
  // a folder renamed in Finder is found again
  renameSync(join(dir, F7), join(dir, 'Seven')); s.records(); assert.equal(s.one('SELECT file_path FROM clips WHERE id=?', id)!.file_path, join(dir, 'Seven', 'DEMO 07 - New.mp4'));
  // tidy: only finished files, and nothing is ever replaced
  assert.deepEqual(s.act('folder.tidy', { campaignId: c }).moved, [], 'still being saved'); utimesSync(join(dir, 'DEMO 08 - Other.mp4'), old, old);
  assert.deepEqual(s.act('folder.tidy', { campaignId: c }, [], Date.now() + 5 * MIN).moved, ['DEMO 08 - Other.mp4']); assert.ok(existsSync(join(dir, 'Video 08 - Other', 'DEMO 08 - Other.mp4')));
});
test('Content Rewards: one sign-in, linked channels, and submitting only with your go-ahead', () => {
  const s = new Store(':memory:'), c = s.act('campaign.save', { name: 'C' }).id, yt = s.act('account.save', { platform: 'youtube', handle: '@Clips', campaignIds: [c] }).id, w = () => s.world(), why = () => submitBlocker(w().accounts[0], w().campaigns[0], w());
  assert.equal(linkedOnWhop(w().accounts[0], w()), null); assert.match(why()!, /allowed/); assert.throws(() => s.act('whop.sync', { accounts: [] }), /sign-in/); assert.throws(() => s.act('whop.save', { auto: true }), /Profile Path/);
  s.act('whop.save', { user: '@me', chromeName: 'Work', chromeProfile: '/Users/x/Chrome/Profile 4' }); assert.deepEqual([w().whop!.user, w().whop!.chromeProfile, w().whop!.auto], ['me', 'Profile 4', false]); assert.throws(() => s.act('whop.save', { chromeProfile: '--bad' }), /isn't a Profile Path/);
  s.act('whop.save', { auto: true }); assert.equal(w().whop!.chromeName, 'Work'); assert.match(why()!, /Content Rewards link/);
  s.act('campaign.save', { id: c, sourceUrl: 'https://contentrewards.com/c/campaigns/abc' }); assert.equal(why(), null, 'not looked at yet: the form itself checks');
  s.act('whop.sync', { accounts: [{ platform: 'tiktok', handle: '@clips' }] }); assert.match(why()!, /isn't linked/); s.act('whop.sync', { accounts: [{ platform: 'youtube', handle: 'clips' }] }); assert.equal(why(), null);
  assert.throws(() => s.act('whop.sync', { accounts: [{ platform: 'whop', handle: 'x' }] }), /platform/); s.act('whop.save', { user: 'other' }); assert.equal(linkedOnWhop(w().accounts[0], w()), null); assert.equal(yt, 1);
});
test('new videos go to review by themselves, old and posted ones do not', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'clipops-'))), s = new Store(':memory:', () => ({ seconds: 30 })), put = (f: string, t = 'x') => writeFileSync(join(dir, f), t), later = () => Date.now() + 3 * MIN, clips = () => s.world().clips.map(c => [c.title, c.status, c.caption]);
  const c = s.act('campaign.save', { name: 'C', folder: dir, captionTemplate: '{title}' }).id, yt = s.act('account.save', { platform: 'youtube', handle: '@y', campaignIds: [c] }).id; s.run("UPDATE campaigns SET created_at='2026-01-01 00:00:00'");
  put('DEMO 01 - Old.mp4'); utimesSync(join(dir, 'DEMO 01 - Old.mp4'), new Date('2025-01-01'), new Date('2025-01-01')); put('DEMO 02 - Posted.mp4'); put('DEMO 03 - New.mp4');
  s.act('channel.sync', { id: yt, videos: [{ videoId: 'abc', file: 'DEMO 02 - Posted.mp4', title: 'T', privacy: 'public' }] });
  assert.deepEqual(s.intake(later()), [], 'the campaign is still a draft'); s.act('rule.save', { campaignId: c, kind: 'must', text: 'x' }); s.act('rules.confirm', { campaignId: c });
  assert.deepEqual(s.intake(), [], 'still being saved'); assert.deepEqual(s.intake(later()), ['DEMO 03 - New.mp4']); assert.deepEqual(s.intake(later()), []); assert.deepEqual(clips(), [['DEMO 03 - New', 'review', 'New']]);
  put('DEMO 03 - New.md', '## Title\nT\n## Description\nLate words'); s.intake(later()); assert.deepEqual(clips(), [['DEMO 03 - New', 'review', 'Late words']]); assert.ok(!existsSync(join(dir, 'DEMO 03 - New.md')));
  put('DEMO 03 - New.mp4', 'v2'); assert.equal(s.intake(later()).length, 1); assert.equal(clips().length, 1); assert.equal(readFileSync(join(dir, 'Video 03 - New', 'DEMO 03 - New.mp4'), 'utf8'), 'v2'); assert.equal(s.world().clips[0].postTitle, 'T');
  s.act('clip.check', { id: 1, ruleId: 'rest', result: 'pass' }); s.act('clip.approve', { id: 1, accountIds: [yt] }); put('DEMO 03 - New.mp4', 'v3'); assert.deepEqual(s.intake(later()), [], 'an approved clip is never swapped');
});
test('a clip added before its notes were read still gets them, unless you changed its text', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'clipops-'))), s = new Store(':memory:', () => ({ seconds: 30 })), c = s.act('campaign.save', { name: 'C', folder: dir, captionTemplate: '{title} #x' }).id; s.act('rule.save', { campaignId: c, kind: 'must', text: 'x' }); s.act('rules.confirm', { campaignId: c });
  for (const [k, cap] of [['A', 'A #x'], ['B', 'my own words']]) { writeFileSync(join(dir, k + '.mp4'), 'x'); writeFileSync(join(dir, k + '.md'), `## Title\nT${k}\n## Description\nD${k}`); s.run("INSERT INTO clips(campaign_id,title,caption,file_path,status) VALUES(?,?,?,?,'review')", c, k, cap, join(dir, k + '.mp4')); }
  s.intake(); assert.deepEqual(s.world().clips.map(x => [x.postTitle, x.caption]), [['TA', 'DA'], [null, 'my own words']]); assert.ok(existsSync(join(dir, 'A', 'A.mp4')) && existsSync(join(dir, 'A', 'A.md')));
});
test('a clip shows its chat while it is made, and the finished video lands on it', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'clipops-'))), s = new Store(':memory:', () => ({ seconds: 30 })), c = s.act('campaign.save', { name: 'C', folder: dir, captionTemplate: '{title}' }).id, clip = () => s.world().clips[0];
  s.act('rule.save', { campaignId: c, kind: 'must', text: 'x' }); s.act('rules.confirm', { campaignId: c });
  const id = s.act('clip.start', { campaignId: c, title: 'Demo 04 - Working title', chat: 'local_ab-1', chatTitle: 'My clips', doing: 'Picking a moment' }).id; assert.deepEqual([clip().status, clip().chatId, clip().chatTitle, clip().doing], ['editing', 'local_ab-1', 'My clips', 'Picking a moment']);
  s.act('clip.step', { id, to: 'rendering', doing: 'Rendering', chat: 'https://evil.com' }); assert.deepEqual([clip().status, clip().chatId, clip().doing], ['rendering', 'local_ab-1', 'Rendering'], 'only a real chat id is kept');
  assert.equal(s.act('clip.start', { campaignId: c, title: 'Demo 04 - Better title' }).id, id, 'one number is one clip');
  writeFileSync(join(dir, 'Demo 04 - Final title.mp4'), 'x'); s.intake(Date.now() + 3 * MIN);
  assert.deepEqual([s.world().clips.length, clip().title, clip().status, clip().caption, clip().doing, clip().chatTitle], [1, 'Demo 04 - Final title', 'review', 'Final title', null, 'My clips']);
  assert.throws(() => s.act('clip.start', { campaignId: c, title: 'Demo 04 - Again' }), /already made/); assert.throws(() => s.act('clip.step', { id }), /already made/); assert.throws(() => s.act('clip.chat', { id, chat: '-a Calculator' }), /chat id/);
});
test('a failed post can be fixed and given a new time', () => {
  const { s, c, yt, tt } = setup(), now = Date.now(); s.act('rules.confirm', { campaignId: c }); s.act('account.save', { id: yt, chromeProfile: 'Profile 1' });
  const id = s.act('clip.file', { campaignId: c, file: 'DEMO 07 - Test.mp4' }).id, post = () => s.world().posts[0]; s.act('clip.check', { id, ruleId: 'rest', result: 'pass' }); s.act('clip.approve', { id, accountIds: [yt], at: now + HOUR });
  assert.throws(() => s.act('clip.save', { id, caption: 'x #DEMO' }), /approved/); s.act('post.failed', { id: post().id, note: 'YouTube refused the title', part: 'title', chat: 'local_run' }); assert.deepEqual([post().failPart, post().chatId], ['title', 'local_run']);
  assert.throws(() => s.act('post.failed', { id: post().id, part: 'nonsense' }), /valid/); assert.throws(() => s.act('clip.save', { id, caption: 'no tag' }), /breaks a rule/i); s.act('clip.save', { id, postTitle: 'Better' }); assert.equal(s.world().clips[0].caption, 'Test\n#DEMO');
  assert.throws(() => s.act('post.schedule', { id: post().id }), /Pick a time/); s.act('post.schedule', { id: post().id, at: now + 2 * HOUR }); assert.deepEqual([post().status, post().failNote, post().failPart], ['queued', null, null]);
  s.act('post.live', { id: post().id, url: 'https://youtube.com/shorts/abc' }); s.act('post.submit_failed', { id: post().id, note: 'Not linked' }); assert.equal(post().failNote, 'Not linked'); s.act('post.submitted', { id: post().id }); assert.equal(post().failNote, null); assert.ok(tt);
});

test('a channel can be removed until it has posts', () => {
  const { s, c, yt, tt } = setup(), id = s.act('clip.file', { campaignId: c, file: 'DEMO 07 - Test.mp4' }).id; s.act('rules.confirm', { campaignId: c }); s.act('clip.check', { id, ruleId: 'rest', result: 'pass' });
  s.act('clip.approve', { id, accountIds: [yt] }); s.act('account.remove', { id: tt }); assert.deepEqual(s.world().accounts.map(a => a.id), [yt]);
  assert.throws(() => s.act('account.remove', { id: yt }), /has posts/);
});
test('paid partnership follows the rules until you choose, and stays put once posting starts', () => {
  const { s, c, yt } = setup(), id = s.act('clip.file', { campaignId: c, file: 'DEMO 07 - Test.mp4' }).id, on = () => { const w = s.world(); return paidOn(w.clips[0], w.campaigns[0]); };
  assert.equal(on(), false); s.act('rule.save', { campaignId: c, kind: 'must_not', text: 'Paid promotion or ads' }); assert.equal(on(), false, 'a ban on ads is not a request');
  s.act('rule.save', { campaignId: c, kind: 'must', text: 'Paid partnership is turned on when uploading' }); assert.equal(on(), true);
  s.act('clip.paid', { id, on: false }); assert.equal(on(), false); assert.throws(() => s.act('clip.paid', { id }), /on or off/);
  s.act('rules.confirm', { campaignId: c }); s.act('clip.check', { id, ruleId: 'rest', result: 'pass' }); s.act('clip.approve', { id, accountIds: [yt] }); s.act('clip.paid', { id, on: true }); assert.equal(on(), true, 'an approved clip can still change');
  s.act('post.start', { id: s.world().posts[0].id }); assert.throws(() => s.act('clip.paid', { id, on: false }), /already started/);
});
const REF = 'UC' + 'a'.repeat(22), item = (videoId: string, views: number, publishedAt: number) => ({ videoId, title: videoId, short: true, publishedAt, views, likes: 1 });
test('a channel\'s public list is read, and anything else is refused', () => {
  const entry = (id: string, rest = '') => `<entry><yt:videoId>${id}</yt:videoId><title>Speed&#39;s rules &amp; 👀 &lt;b&gt;</title><link rel="alternate" href="https://www.youtube.com/shorts/${id}"/><published>2026-12-04T20:52:45+00:00</published><media:group><media:title>other</media:title><media:community>${rest}</media:community></media:group></entry>`;
  const xml = `<?xml version="1.0"?><feed xmlns="x"><title>Flox</title><published>2026-07-17T05:49:50+00:00</published>${entry('1cltGWy46DA', '<media:starRating count="15" average="5.00"/><media:statistics views="1026"/>')}${entry('kHQN8Bx3j9E')}</feed>\n`, f = parseFeed(xml);
  assert.deepEqual([f.name, f.videos[0]], ['Flox', { videoId: '1cltGWy46DA', title: 'Speed\'s rules & 👀 <b>', short: true, publishedAt: Date.UTC(2026, 11, 4, 20, 52, 45), views: 1026, likes: 15 }]);
  assert.deepEqual([f.videos[1].views, f.videos[1].likes], [0, null], 'a brand-new video has no counts yet');
  assert.throws(() => parseFeed('<html>Before you continue</html>'), /isn't a list/); assert.throws(() => parseFeed(xml.slice(0, 600)), /isn't a list/); assert.throws(() => parseFeed(xml.replace('1cltGWy46DA</yt', 'x</yt')), /changed/);
});
test('the app keeps channel numbers by itself, and what they gained in a day', () => {
  const { s, yt } = setup(), t0 = Date.now() - 3 * DAY, save = (videos: object[], at: number, o = {}) => s.act('feed.save', { ref: REF, name: 'Flox', videos, ...o }, [], at), ch = (at: number) => s.channels(at)[0];
  assert.throws(() => save([], t0), /isn't on the Channels/); s.act('account.save', { id: yt, channelRef: REF }); assert.deepEqual([ch(t0).name, ch(t0).readAt, ch(t0).videos], ['@y', null, []]);
  const old = t0 - 9 * DAY, gained = (at: number) => ch(at).videos.map(v => v.gained);
  save([item('newnewnewne', 5, t0 - HOUR), item('oldoldoldol', 100, old)], t0); assert.deepEqual([ch(t0).name, gained(t0)], ['Flox', [5, null]], 'an old video has no gain until it was watched for a day');
  save([item('newnewnewne', 50, t0 - HOUR), item('oldoldoldol', 130, old)], t0 + 15 * MIN); save([item('newnewnewne', 90, t0 - HOUR), item('oldoldoldol', 160, old)], t0 + 25 * HOUR);
  assert.deepEqual(gained(t0 + 25 * HOUR), [85, 60]); assert.equal(s.all('SELECT * FROM feed_views').length, 4, 'one count an hour at most');
  const sum = channelSum(ch(t0 + 25 * HOUR).videos, t0 + 25 * HOUR); assert.deepEqual([sum.views, sum.gained, sum.partial, sum.week, sum.average], [250, 145, false, 1, 125]);
  s.act('feed.save', { ref: REF, error: 'YouTube couldn\'t be reached.' }, [], t0 + 26 * HOUR); assert.deepEqual([ch(t0 + 26 * HOUR).videos.length, ch(t0 + 26 * HOUR).error], [2, 'YouTube couldn\'t be reached.'], 'a failed try keeps the old numbers');
  save([item('newnewnewne', 95, t0 - HOUR)], t0 + 27 * HOUR); assert.deepEqual([ch(t0 + 27 * HOUR).videos.length, ch(t0 + 27 * HOUR).error], [1, null]); assert.equal(s.world().videos!.length, 0, 'it never says what Claude saw on the channel');
  // a video can be left off the screen, and stays off after the next reading
  s.act('channel.hide', { videoIds: ['newnewnewne'] }); save([item('newnewnewne', 99, t0 - HOUR)], t0 + 28 * HOUR); assert.equal(ch(t0 + 28 * HOUR).videos[0].hidden, true);
  assert.throws(() => s.act('channel.hide', { videoIds: ['nothere'] }), /isn't on the Channels/); s.act('channel.hide', { videoIds: ['newnewnewne'], hidden: false }); assert.equal(ch(t0 + 28 * HOUR).videos[0].hidden, false);
  // a channel you only watch can't be posted to
  const W = 'UC' + 'b'.repeat(22); assert.throws(() => s.act('watch.add', { channel: 'https://www.youtube.com/@name' }), /no channel id/); assert.throws(() => s.act('watch.add', { channel: REF }), /already here/);
  s.act('watch.add', { channel: `https://studio.youtube.com/channel/${W}/videos/short` }); assert.deepEqual([s.channels().map(c => c.accountId), s.world().accounts.length], [[yt, null], 2]);
  s.act('feed.save', { ref: W, name: 'Main', videos: [item('mainmainmai', 1, t0)] }); s.act('watch.remove', { ref: REF }); s.act('watch.remove', { ref: W }); assert.deepEqual([s.channels().map(c => c.ref), s.channels()[0].videos.length], [[REF], 1]);
});
test('a post\'s views follow its channel, and their count is held against ours from that moment', () => {
  const { s, c, yt } = setup(); s.act('account.save', { id: yt, channelRef: REF }); s.act('rules.confirm', { campaignId: c });
  const id = s.act('clip.file', { campaignId: c, file: 'DEMO 07 - Test.mp4' }).id; s.act('clip.check', { id, ruleId: 'rest', result: 'pass' }); s.act('clip.approve', { id, accountIds: [yt] });
  const p = () => s.world().posts[0], t = Date.now() - 2 * DAY, feed = (views: number, at: number) => s.act('feed.save', { ref: REF, name: 'F', videos: [item('abcdefghijk', views, t)] }, [], at); s.act('post.live', { id: p().id, url: 'https://www.youtube.com/shorts/abcdefghijk' });
  feed(0, t); assert.deepEqual([p().platformViews, s.snapshots().length], [0, 0]); feed(1000, t + HOUR); feed(1010, t + HOUR + 15 * MIN); assert.deepEqual([p().platformViews, s.all('SELECT * FROM view_snapshots').length], [1010, 1]);
  s.act('post.views', { id: p().id, source: 'content_rewards', views: 980 }, [], t + 90 * MIN); feed(9000, t + DAY + HOUR);
  assert.deepEqual([p().platformViews, p().platformThen, viewGap(p())!.state], [9000, 1000, 'ok'], 'ours kept growing after theirs was written down'); assert.deepEqual(s.snapshots().map(x => x.views), [1000, 9000]);
});
test('Claude checks the rules while making, and the budget is saved as read', () => {
  const { s, c } = setup(), id = s.act('clip.file', { campaignId: c, file: 'DEMO 07 - Test.mp4' }).id, clip = () => s.world().clips[0];
  s.act('clip.check', { id, ruleId: 'rest', result: 'pass', by: 'claude' });
  assert.deepEqual(Object.values(clip().checkedBy!).sort(), ['claude', 'system'], 'the app keeps its own check, Claude does the rest');
  assert.throws(() => s.act('campaign.budget', { id: c, used: 'lots', total: 10000 }), /two numbers/); assert.throws(() => s.act('campaign.budget', { id: c, used: 12000, total: 10000 }), /More is used/);
  s.act('campaign.budget', { id: c, used: 800, total: 10000 }, [], 1000); const camp = s.world().campaigns[0];
  assert.deepEqual([camp.budgetUsedUsd, camp.budgetUsd, camp.budgetAt], [800, 10000, 1000]);
});
test('night slots: a plan is checked, a clip is approved into the next slot, and waiting clips are filled', () => {
  const { s, c, yt } = setup(), now = Date.now(); s.act('rules.confirm', { campaignId: c }); s.act('account.save', { id: yt, chromeProfile: 'Profile 1' });
  const id = s.act('clip.file', { campaignId: c, file: 'DEMO 07 - Test.mp4' }).id; s.act('clip.check', { id, ruleId: 'rest', result: 'pass' });
  assert.throws(() => s.act('clip.approve', { id, night: true }), /off/); assert.throws(() => s.act('night.save', { on: true }), /at least one channel/); assert.throws(() => s.act('night.save', { accountIds: [99] }), /doesn't exist/);
  s.act('night.save', { on: true, accountIds: [yt], perChannel: 3 }); assert.deepEqual(s.night(), { on: true, start: '18:00', perChannel: 3, gapMin: 180, staggerMin: 10, accountIds: [yt] });
  s.act('clip.approve', { id, night: true }); const p = s.world().posts[0], slots = [0, 1, 2].flatMap(d => [0, 3, 6].map(h => new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate() + d - 1, 18 + h).getTime()));
  assert.ok(slots.includes(p.dueAt!) && p.dueAt! > now + 15 * MIN && p.accountId === yt && p.route === 'chrome');
  s.act('clip.reopen', { id }); s.act('clip.check', { id, ruleId: 'rest', result: 'pass' }); s.act('clip.approve', { id, accountIds: [yt] }); assert.equal(s.world().posts[0].dueAt, null);
  assert.deepEqual(s.act('night.fill', {}).placed.length, 1); assert.ok(slots.includes(s.world().posts[0].dueAt!)); assert.deepEqual(s.act('night.fill', {}).placed, []);
});

test('a campaign can be hidden and shown, or deleted for good, but not while a post still needs something', () => {
  const { s, c, yt } = setup(), other = s.act('campaign.save', { name: 'Other' }).id; s.act('rules.confirm', { campaignId: c });
  const id = s.act('clip.file', { campaignId: c, file: 'DEMO 07 - Test.mp4' }).id, hidden = () => s.world().campaigns.find(x => x.id === c)!.hidden; s.act('clip.check', { id, ruleId: 'rest', result: 'pass' });
  s.act('clip.approve', { id, accountIds: [yt] }); const p = s.world().posts[0].id;
  assert.throws(() => s.act('campaign.hide', { id: c }), /still has to go out/); assert.throws(() => s.act('campaign.delete', { id: c, name: 'C' }), /still has to go out/);
  s.act('post.start', { id: p }); s.act('post.live', { id: p, url: 'https://www.youtube.com/shorts/abcdefghijk' }); assert.throws(() => s.act('campaign.hide', { id: c }), /submitted/);
  s.act('post.submitted', { id: p }); s.act('post.views', { id: p, source: 'platform', views: 10 }); s.act('post.payout', { id: p, netUsd: 2 });
  s.act('campaign.hide', { id: c }); assert.equal(hidden(), true); assert.equal(s.world().posts.length, 1);
  assert.throws(() => s.act('clip.add_channels', { id, accountIds: [2] }), /hidden/); s.act('campaign.hide', { id: c, hidden: false }); assert.equal(hidden(), false);
  assert.throws(() => s.act('campaign.delete', { id: c }), /Type the campaign's name/); s.act('campaign.delete', { id: c, name: 'C' });
  const w = s.world(); assert.deepEqual([w.campaigns.map(x => x.id), w.clips.length, w.posts.length, w.accounts.map(a => a.campaignIds)], [[other], 0, 0, [[], []]]);
  for (const t of ['rules', 'clip_checks', 'view_snapshots', 'payouts']) assert.equal(s.one(`SELECT COUNT(*) n FROM ${t}`)!.n, 0);
});

test('a post rejected for its analytics goes from its reason to a recording that is never taken for a clip', () => {
  const { s, c, yt } = setup(), no = (a: string, d: object, why: RegExp) => assert.throws(() => s.act(a, d), why), dir = s.world().campaigns[0].folder!, url = 'https://youtube.com/shorts/wjmAOTPUqVY', reason = 'send a clear screen recording of your analytics for your clip in Whop support chat.';
  const id = s.act('clip.file', { campaignId: c, file: 'DEMO 07 - Test.mp4' }).id; s.act('rules.confirm', { campaignId: c }); s.act('clip.check', { id, ruleId: 'rest', result: 'pass' }); s.act('clip.approve', { id, accountIds: [yt] });
  const post = s.world().posts[0].id, state = () => L.proofState(s.world().posts[0], s.world(), s.proofRule()); s.act('post.start', { id: post }); s.act('post.live', { id: post, url });
  no('analytics.rejected', { url, submissionId: '9fbed388', reason }, /Submit the link/); no('analytics.save', { id: post, countries: {} }, /isn't waiting/); s.act('post.submitted', { id: post }); assert.equal(state(), 'new', 'a pending post is read too');
  no('analytics.found', { url, submissionId: 'no id' }, /isn't a submission id/); s.act('analytics.found', { url, submissionId: '6c430722' }); assert.equal(s.world().posts[0].review, 'pending'); assert.equal(L.proofOf(s.world().posts[0], s.world())!.submissionId, '6c430722');
  no('analytics.rejected', { url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', submissionId: '9fbed388', reason }, /isn't one of your posts/); no('analytics.rejected', { url, submissionId: 'no id', reason }, /isn't a submission id/);
  s.act('analytics.rejected', { url: 'https://www.youtube.com/watch?v=wjmAOTPUqVY', submissionId: '9fbed388', reason }); assert.equal(state(), 'new'); assert.equal(s.world().posts[0].review, 'rejected');
  assert.deepEqual(s.act('analytics.save', { id: post, views: 900, shortsPct: null, countries: {} }), { state: 'waiting', tier1: null });
  no('analytics.save', { id: post, countries: { India: 120 } }, /Countries look like/); no('analytics.save', { id: post, countries: { India: 60, 'United States': 60 } }, /more than 100/);
  assert.equal(s.act('analytics.save', { id: post, views: 950, shortsPct: 93, countries: { India: 60, 'United States': 29.9 } }).state, 'low');
  assert.equal(s.act('analytics.save', { id: post, views: 990, shortsPct: 93, countries: { India: 50, 'United States': 25, Canada: 6 } }).state, 'ready');
  s.act('analytics.rule', { minPct: 40, tier1: 'United States, Canada' }); assert.equal(state(), 'low'); no('analytics.rule', { minPct: 0, tier1: ['x'] }, /between/); s.act('analytics.rule', { minPct: 30, tier1: ['United States', 'Canada'] });
  const file = s.proofFile(post); assert.match(file, /Analytics recordings\/.+ - 9fbed388 - @y\.mp4$/); no('analytics.recorded', { id: post, file }, /isn't there/); no('analytics.sent', { id: post }, /Record it first/);
  mkdirSync(join(dir, 'Analytics recordings')); writeFileSync(file, 'x'); s.act('analytics.recorded', { id: post, file }); assert.equal(state(), 'recorded');
  assert.ok(!s.files(c).some(f => f.name.includes('9fbed388'))); assert.match(s.proofFile(post), / \(2\)\.mp4$/, 'a second recording never replaces the first'); assert.match(s.proofFile(post, '.mov'), / \(2\)\.mov$/, 'nor a phone recording of another kind');
  s.act('analytics.sent', { id: post }); assert.equal(state(), 'sent'); s.act('analytics.again', { id: post }); assert.equal(state(), 'ready'); assert.ok(existsSync(file));
  s.act('post.review', { id: post, review: 'approved' }); assert.equal(state(), null);
  const dev = 'a8ad2157-c683-491b-95ee-9bb2f842b5e9'; no('browser.seen', { accountId: yt, deviceId: dev }, /Set the Chrome profile/); s.act('account.save', { id: yt, chromeProfile: 'Profile 6' }); no('browser.seen', { accountId: yt, deviceId: 'Browser 2' }, /isn't a deviceId/);
  s.act('browser.seen', { accountId: yt, deviceId: dev }); assert.equal(s.browser('Profile 6'), dev); assert.equal(s.browser('Profile 7'), null);
});

test('a renamed channel is still the one linked on Content Rewards', () => {
  const { s, yt } = setup(), a = () => s.world().accounts.find(x => x.id === yt)!, ref = 'UCBcfU8pF2TX513Dsi-Eg5cQ';
  s.act('whop.save', { chromeName: 'Rewards', chromeProfile: 'Profile 1', user: 'u', auto: true }); s.act('whop.sync', { accounts: [{ platform: 'youtube', handle: '@y' }] });
  s.act('account.save', { id: yt, channelRef: ref }); s.act('account.save', { id: yt, handle: '@New' }); assert.deepEqual([a().handle, a().was, linkedOnWhop(a(), s.world())], ['@New', ['@y'], true]);
  s.act('whop.sync', { accounts: [{ platform: 'youtube', handle: '@new' }] }); assert.equal(linkedOnWhop(a(), s.world()), true); s.act('whop.sync', { accounts: [{ platform: 'youtube', handle: '@other' }] }); assert.equal(linkedOnWhop(a(), s.world()), false);
  s.act('account.save', { id: yt, handle: '@Another', channelRef: 'UCaaaaaaaaaaaaaaaaaaaaaa' }); assert.deepEqual(a().was, ['@y'], 'another channel is not a rename');
});
test('Update views saves everything Content Rewards showed in one go, or nothing', () => {
  const { s, c, yt } = setup(); s.act('rules.confirm', { campaignId: c }); const ids = ['aaaaaaaaaaa', 'bbbbbbbbb-_'], post = (i: number) => s.world().posts[i];
  const id = s.act('clip.file', { campaignId: c, file: 'DEMO 07 - Test.mp4' }).id; s.act('clip.save', { id, caption: 'x #DEMO' }); s.act('clip.check', { id, ruleId: 'rest', result: 'pass' }); s.act('clip.approve', { id, accountIds: [yt] });
  s.act('post.live', { id: post(0).id, url: `https://youtube.com/shorts/${ids[0]}` }); s.act('post.submitted', { id: post(0).id });
  const save = (list: string) => s.act('numbers.save', { list }); assert.deepEqual(s.wantedIds(), ['aaaaaaaaaaa']);
  assert.throws(() => save(''), /empty/); assert.throws(() => save(`P:${ids[0]}:5 nonsense`), /Nothing was saved/); assert.equal(post(0).crViews, null, 'a broken list saves nothing'); assert.throws(() => save(`A:${ids[1]}:5`), /None of these/); assert.equal(s.setting('numbersSaved'), null);
  const r = save(`A:${ids[0]}:14.9K D:${ids[1]}:3`); assert.deepEqual([r.posts, r.views, r.changed.length, r.missing.length, post(0).crViews, post(0).review], [1, 1, 1, 0, 14900, 'approved']); assert.ok(s.setting('numbersSaved') > 0);
  assert.deepEqual([save(`R:${ids[0]}:-`).needReason, post(0).crViews, post(0).review], [[post(0).id], 14900, 'rejected'], 'no count on the page keeps the last one');
  s.act('post.review', { id: post(0).id, review: 'rejected', note: 'why' }); save(`R:${ids[0]}:15000`); assert.equal(post(0).reviewNote, 'why', 'the same status keeps its reason');
  const a = save(`A:${ids[0]}:15000:1.76`), b = save(`A:${ids[0]}:15000:1.76`), more = save(`A:${ids[0]}:15000:2.5`); assert.deepEqual([a.newlyPaidUsd, b.newlyPaidUsd, more.newlyPaidUsd, post(0).paidUsd], [1.76, 0, .74, 2.5], 'a payment is counted once');
  assert.deepEqual([save(`A:${ids[0]}:15000:1`).paidLess.length, save(`A:${ids[0]}:15000:-`).noMoney.length, post(0).paidUsd], [1, 1, 2.5], 'nothing is ever taken off');
  s.act('campaign.status', { id: c, status: 'ended' }); assert.deepEqual(s.wantedIds(), [ids[0]], 'approved clips are paid after the campaign'); save(`R:${ids[0]}:15000`); assert.equal(post(0).review, 'approved', 'the status stays as the user left it');
  s.act('campaign.hide', { id: c }); assert.deepEqual(s.wantedIds(), []);
});
