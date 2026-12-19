// Each campaign has one folder, with a folder for every video inside it:
//   DEMO Clipping/README.md                              every video, and where it went
//   DEMO Clipping/Video 02 - My Best Clip/     the video and its details.md
// New videos land loose in the campaign folder and move into their own when they're added to the app.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import * as L from '../logic/logic.ts';

const VIDEO = new Set(['.mp4', '.mov', '.m4v']), MARK = '<!-- Clip Ops writes this file and keeps it up to date. Change things in the app, not here. -->';
export const isVideo = (f: string) => VIDEO.has(extname(f).toLowerCase()) && !f.startsWith('.');
export const bare = (f: string) => basename(f, extname(f));
export const loose = (root: string) => readdirSync(root, { withFileTypes: true }).filter(d => !d.isDirectory() && isVideo(d.name)).map(d => join(root, d.name));
/** Recordings of analytics live here. They are never clips. */
export const PROOFS = 'Analytics recordings';
/** Every video in the campaign folder: the loose ones first, then one level down. */
export const videosIn = (root: string) => [...loose(root), ...readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.') && d.name !== PROOFS).sort((a, b) => a.name.localeCompare(b.name)).flatMap(d => loose(join(root, d.name)))];

/** 'DEMO 02 - Title.mp4' goes in 'Video 02 - Title'. */
export const folderName = (file: string) => bare(file).replace(/^[A-Za-z]{2,12} (\d+) - /, 'Video $1 - ');
export const homeFor = (root: string, file: string) => (dirname(file) === root ? join(root, folderName(file), basename(file)) : file);
/** Moves a loose video, and the notes that came with it, into its own folder. Returns a way to undo it. */
export function moveIn(root: string, file: string): () => void {
  const to = homeFor(root, file), dir = dirname(to), done: [string, string][] = []; if (to === file) return () => {};
  const undo = () => { for (const [a, b] of done.reverse()) renameSync(b, a); }, mv = (a: string, b: string) => { mkdirSync(dirname(b), { recursive: true }); renameSync(a, b); done.push([a, b]); };
  try {
    for (const [a, b] of [[file, to], [notesFor(file), join(dir, basename(notesFor(file)))]]) {
      if (!existsSync(a)) continue;
      if (existsSync(b)) mv(b, join(dir, 'Old versions', `${bare(b)} (until ${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')})${extname(b)}`));
      mv(a, b);
    }
  } catch (e) { undo(); throw e; }
  return undo;
}

/** Whoever makes a video can leave 'same name.md' beside it, with '## Title' and '## Description'. */
const notesFor = (file: string) => file.slice(0, -extname(file).length) + '.md';
export function readNotes(file: string): { title?: string; description?: string } {
  if (!existsSync(notesFor(file))) return {};
  const text = readFileSync(notesFor(file), 'utf8').replace(/\r/g, '').slice(0, 20000), part = (h: string) => text.match(new RegExp(`^## ${h}[ \\t]*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'mi'))?.[1].trim() || undefined;
  return { title: part('Title')?.replace(/\s*\n\s*/g, ' '), description: part('Description') };
}
/** Notes that were saved after their video already moved. Reads them and puts them with it. */
export function lateNotes(root: string, file: string) {
  const at = join(root, basename(notesFor(file))), to = notesFor(file); if (dirname(file) === root || !existsSync(at)) return null;
  const n = readNotes(join(root, basename(file))); if (existsSync(to)) { mkdirSync(join(dirname(to), 'Old versions'), { recursive: true }); renameSync(to, join(dirname(to), 'Old versions', `${bare(to)} (until ${Date.now()}).md`)); }
  renameSync(at, to); return n;
}

// ---------- The records ----------

const NAME: Record<L.Platform, string> = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram' };
const STAGE: Record<L.Column, string> = { making: 'Being made', review: 'Waiting for you', posting: 'Approved, not posted yet', posted: 'Posted, not submitted yet', submitted: 'Submitted', printing: 'Printing (passed the view minimum)', closed: 'Closed', duplicate: 'Posted outside the app' };
const when = (t: number | null | undefined) => (t == null ? '' : new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'shortOffset' }));
const cell = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').replaceAll('|', '\\|');
const table = (head: string[], rows: unknown[][]) => [head, head.map(() => '---'), ...rows].map(r => `| ${r.map(cell).join(' | ')} |`).join('\n');
const views = (n: number | null | undefined) => (n == null ? '' : n.toLocaleString('en-US'));

interface Out { platform: string; handle: string; at: number | null; title: string; url: string; submitted: string; review: string; views: string }
/** Everywhere a video is public: what the app posted, then copies it only found on a channel. */
export function history(clip: L.Clip, w: L.World): Out[] {
  const posts = w.posts.filter(p => p.clipId === clip.id && p.status === 'posted');
  return [...posts.map(p => { const a = w.accounts.find(x => x.id === p.accountId)!; return { platform: NAME[a.platform], handle: a.handle, at: p.postedAt, title: a.platform === 'youtube' ? L.postTitle(clip) : '', url: p.url ?? '', submitted: p.submittedAt ? when(p.submittedAt) : 'Not yet', review: { not_submitted: '', pending: 'In review', approved: 'Approved', rejected: 'Rejected', deleted: 'Deleted' }[p.review], views: views(p.platformViews) }; }),
    ...w.accounts.filter(a => !posts.some(p => p.accountId === a.id)).flatMap(a => L.copiesOn(clip, a.id, w).filter(v => v.privacy !== 'private' && v.privacy !== 'scheduled').map(v => ({ platform: NAME[a.platform], handle: a.handle, at: v.publishedAt, title: v.title, url: `https://www.youtube.com/shorts/${v.videoId}`, submitted: 'Not recorded', review: '', views: views(v.views) })))];
}

export function details(clip: L.Clip | null, file: string, camp: L.Campaign, w: L.World, now: number): string {
  const c = clip ?? ({ id: -1, campaignId: camp.id, title: bare(file), caption: '', status: 'review', checks: {}, file: basename(file) } as L.Clip), out = history(c, w), plan = w.posts.filter(p => p.clipId === c.id && p.status !== 'posted');
  return [MARK, `# ${c.title}`, [`- **Campaign:** ${camp.name}`, `- **Video:** ${basename(file)}${c.seconds ? `, ${Math.round(c.seconds)} seconds` : ''}`, `- **Status:** ${clip ? STAGE[L.boardColumn(clip, w, now)] : 'Not added to Clip Ops yet'}`].join('\n'),
    ...(clip ? ['## Title', L.postTitle(clip), '## Description', clip.caption] : []),
    '## Where it was posted', out.length ? table(['Platform', 'Channel', 'Date and time', 'Title used', 'Link', 'Submitted on Whop', 'Review', 'Views'], out.map(o => [o.platform, o.handle, when(o.at), o.title, o.url, o.submitted, o.review, o.views])) : 'Nowhere yet.',
    ...(plan.length && !(clip && L.isDuplicate(clip, w)) ? ['## Still to post', table(['Platform', 'Channel', 'Planned for'], plan.map(p => { const a = w.accounts.find(x => x.id === p.accountId)!; return [NAME[a.platform], a.handle, p.status === 'failed' ? 'Failed, needs a look' : when(p.dueAt) || 'No time picked']; }))] : [])].join('\n\n') + '\n';
}

export function overview(camp: L.Campaign, videos: { file: string; clip: L.Clip | null }[], root: string, w: L.World, now: number): string {
  const rows = videos.flatMap(({ file, clip }) => { const c = clip ?? ({ id: -1, file: basename(file), title: bare(file) } as L.Clip), name = dirname(file) === root ? `${basename(file)} (no folder yet)` : basename(dirname(file)), st = clip ? STAGE[L.boardColumn(clip, w, now)] : 'Not added to Clip Ops yet', out = history(c, w);
    return out.length ? out.map(o => [name, st, o.platform, o.handle, when(o.at), o.url, o.submitted, o.views]) : [[name, st, '', '', '', '', '', '']]; });
  const pay = camp.payModel === 'cpm' ? `$${camp.rateUsd} per 1,000 views, from ${views(camp.minViews)} views${camp.maxPayUsd ? `, up to $${camp.maxPayUsd} a post` : ''}` : camp.payModel === 'per_post' ? `$${camp.rateUsd} a post` : camp.payModel;
  return [MARK, `# ${camp.name} campaign`, [`- **Status:** ${camp.status}`, `- **Pay:** ${pay}`, `- **Submit:** within ${camp.submitWithinMin} minutes of posting`, ...(camp.sourceUrl ? [`- **Campaign page:** ${camp.sourceUrl}`] : []), `- **Channels:** ${w.accounts.filter(a => a.campaignIds.includes(camp.id)).map(a => `${NAME[a.platform]} ${a.handle}`).join(', ') || 'none yet'}`].join('\n'),
    '## Rules', camp.rules.map(r => `- ${r.kind === 'must' ? 'Must' : 'Must not'}: ${r.text}`).join('\n') || 'None added yet.',
    '## Videos', rows.length ? table(['Video', 'Status', 'Platform', 'Channel', 'Posted', 'Link', 'Submitted on Whop', 'Views'], rows) : 'None yet.',
    '## How this folder works', ['- Every video has its own folder. `details.md` in it has the title, the description and where it was posted.', '- Save a new video here, not in a folder. It gets its own folder when it\'s added to Clip Ops.', '- To send a title and description with it, save `same name.md` beside it with a `## Title` and a `## Description` heading.', '- Keep the video file names. Clip Ops uses them to spot a video that\'s already on a channel.'].join('\n')].join('\n\n') + '\n';
}
/** Never touches a file someone else wrote. */
export function writeRecord(path: string, text: string) { const old = existsSync(path) ? readFileSync(path, 'utf8') : null; if (old !== text && (old === null || old.startsWith(MARK))) { writeFileSync(path + '.part', text); renameSync(path + '.part', path); } }
