// Claude's side of the app. Talks to the running server, so the dashboard and Claude always see the same data.
import * as L from '../logic/logic.ts';

const [cmd, a, b] = process.argv.slice(2), base = `http://localhost:${process.env.CLIPOPS_PORT ?? 4180}/api/`;
const call = async (path: string, body?: unknown, patient = 0): Promise<any> => {
  const r = await fetch(base + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}).catch(() => null);
  if (!r) { if (patient > 0) { await new Promise(x => setTimeout(x, 5000)); return call(path, body, patient - 1); } console.error('Clip Ops isn\'t running. Start it with: npm start'); process.exit(1); }
  const j = await r.json(); if (!r.ok) { console.error('Refused: ' + j.error); process.exit(1); } return j;
};
const show = (x: unknown) => console.log(JSON.stringify(x, null, 2));
if (cmd === 'state') { const s = await call('state'); show(a ? s.world[a] ?? s[a] : s.world); }
else if (cmd === 'files' && a) show(await call('files/' + Number(a)));
else if (cmd === 'next' && a) show(await call('next/' + Number(a) + (b === 'timed' ? '?timed' : '')));
else if (cmd === 'upload' && a) show(await call('upload/' + Number(a)));
else if (cmd === 'due') show(await call('due'));
else if (cmd === 'profiles') show(await call('profiles', { all: a === 'all' })); // opens the Chrome profiles a run needs (all = every posting channel)
else if (cmd === 'views') { await call('refresh', {}); show((await call('state')).channels.map((c: any) => ({ name: c.name, readAt: c.readAt, error: c.error, videos: c.videos.length }))); } // reads YouTube's public views once
else if (cmd === 'numbers' && a === 'reader') console.log((await call('numbers', { do: a })).result); // the script that reads the submissions page
else if (cmd === 'numbers') show((await call('numbers', { do: a ?? 'update', list: process.argv.slice(4).join(' ') })).result); // the "Update views" button; its run ends with `numbers done`
else if (cmd === 'wait') { // costs nothing while it waits: it only asks the app on this Mac
  const end = Date.now() + Math.min(Number(a) || 170, 175) * 60000; let d = await call('due'); // a short restart of the app doesn't end the wait
  while (!d.clips.length && Date.now() < end) { await new Promise(r => setTimeout(r, 20000)); d = await call('due', undefined, 36); }
  show(d);
}
else if (cmd === 'unsubmitted') { // ends when a live link still has to be submitted; b = posts to leave out, for example 7,9
  const end = Date.now() + (Number(a) || 1440) * 60000, skip = (b ?? '').split(',').filter(Boolean).map(Number);
  for (;;) {
    const w = (await call('state', undefined, 36)).world, left = L.leftToSubmit(w, Date.now()).filter(p => !skip.includes(p.id));
    if (left.length || Date.now() >= end) { show(left.map(p => ({ clipId: p.clipId, postId: p.id, title: w.clips.find((c: L.Clip) => c.id === p.clipId).title, url: p.url, why: p.failNote ?? 'The run that posted it hasn\'t submitted it.' }))); break; }
    await new Promise(r => setTimeout(r, 20000));
  }
}
else if (cmd === 'blox' && a === 'reader') console.log((await call('blox', { action: a })).result); // the script a radar run pastes into the radar page
else if (cmd === 'blox' && a === 'radar') { const r = (await call('blox')).radar; show({ ...r, videos: r.videos.slice(0, 40) }); } // the radar: other people's ForgeGUI videos and the accounts found
else if (cmd === 'blox') show(a ? (await call('blox', { action: a, data: JSON.parse(b ?? '{}') })).result : (({ radar, ...s }) => s)(await call('blox'))); // the BloxClips tracker, apart from everything else
else if (cmd === 'analytics') show(a ? (await call('proof', { do: a, id: Number(b) || undefined, what: process.argv[5] })).result : await call('proof')); // rejected posts that need their analytics shown
else if (cmd === 'do' && a) show((await call('act', { action: a, data: { chat: process.env.CLAUDE_CODE_HOST_SESSION_ID, ...JSON.parse(b ?? '{}') } })).result);
else console.log(`npm run -s cli -- state [campaigns|accounts|clips|posts|channels]
npm run -s cli -- files <campaign id>          finished videos not added yet
npm run -s cli -- next <clip id>               the next posting step, with file, caption and account
npm run -s cli -- upload <clip id>             a copy under 10 MB for Chrome (takes about a minute)
npm run -s cli -- due                          clips whose time has come, for a scheduled run
npm run -s cli -- profiles [all]               opens the Chrome profiles a run needs, so their Claude extension links
npm run -s cli -- numbers                      the "Update views" button: YouTube, then a Claude run for Content Rewards
npm run -s cli -- views                        reads YouTube's public views once (only in a posting batch, or when the user asks)
npm run -s cli -- wait <minutes>               the same, but waits until one is due
npm run -s cli -- unsubmitted <minutes> [post ids to leave out]   waits until a live link still has to be submitted
npm run -s cli -- next <clip id> timed         the same step, but only for posts with a time
npm run -s cli -- blox [check|add|edit|sync|reels|radar|radar.match] ['<json>']   the separate BloxClips tracker; without an action it shows everything but the radar
npm run -s cli -- analytics                    rejected posts whose analytics still have to be read or recorded, with every page
npm run -s cli -- analytics check|record [post id]   starts the same Claude run as the buttons on the Analytics screen
npm run -s cli -- analytics open <post id>     opens the Chrome profile of that post's channel
npm run -s cli -- analytics front|start|stop|keep <post id>   only for a recording run
npm run -s cli -- do <action> '<json>'         change something; the actions are in server/store.ts`);

export {};
