import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import * as L from '../../logic/logic.ts';

export interface State { hidden: L.World; world: L.World; snapshots: L.Snapshot[]; channels: L.Channel[]; mac: L.Machines['mac']; box: { up: boolean; credits: number; at: number } | null; times: string[]; night: L.Night; runs: string[] | null; awake: number | null; watch: Watch; goal: L.MoneyGoal; proof: Proof; numbers: { run: SiteRun | null; at: number | null } }
export interface WatchRun { id: string; pid: number | null; startedAt: number; endedAt: number | null; code: number | null; why: string[]; log: string }
/** A Claude run started by a button: still going while `endedAt` is null. */
export interface SiteRun { startedAt: number; endedAt: number | null; error: string | null; note?: string | null }
export interface Proof { rule: L.ProofRule; check: SiteRun | null; record: SiteRun | null; recording: number | null; queue: number[]; allowed: boolean | null }
export interface Watch { on: boolean; runs: WatchRun[]; next: L.Wake | null }
export interface Ctx { s: State; now: number; act: (action: string, data?: object, done?: string) => Promise<any>; open: (what: string, id?: number) => void; go: (screen: string) => void; refresh: () => Promise<any>; numbers: () => Promise<any>; proof: (what: string, id?: number, done?: string) => Promise<any>; addRecording: (id: number, file: File) => Promise<any>; clip: (id: number | null) => void; toast: (m: string) => void }
export const C = createContext<Ctx>(null!);
export const useApp = () => useContext(C);

const ICON: Record<string, string> = {
  today: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM12 6v6l4 2', clips: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM7 3v18M17 3v18M3 12h18M3 7.5h4M3 16.5h4M17 7.5h4M17 16.5h4',
  campaigns: 'M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M12 11h4M12 16h4M8 11h.01M8 16h.01',
  numbers: 'M3 3v16a2 2 0 0 0 2 2h16M19 9l-5 5-4-4-3 3', accounts: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  calendar: 'M8 2v4M16 2v4M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM3 10h18',
  guide: 'M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z',
  check: 'M20 6 9 17l-5-5', x: 'M18 6 6 18M6 6l12 12', ask: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01',
  warn: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01', copy: 'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2ZM4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2',
  folder: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
  channels: 'M4 7h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM17 2l-5 5-5-5', refresh: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5',
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  sun: 'M12 3v2M12 19v2M5 5l1.5 1.5M17.5 17.5 19 19M3 12h2M19 12h2M5 19l1.5-1.5M17.5 6.5 19 5M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z', moon: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z', night: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9ZM19 3v4M21 5h-4',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z', cash: 'M3 6h18v12H3zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM6 9v.01M18 15v.01', play: 'm8 5 11 7-11 7V5Z',
  youtube: 'M2.5 17a24 24 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.6 49.6 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24 24 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.6 49.6 0 0 1-16.2 0A2 2 0 0 1 2.5 17M10 15l5-3-5-3z', tiktok: 'M9 12a4 4 0 1 0 4 4V2a5 5 0 0 0 5 5', instagram: 'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5ZM16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37ZM17.5 6.5h.01',
  pencil: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z', trash: 'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6', link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  arrow: 'M5 12h14M12 5l7 7-7 7', arrowup: 'M7 17 17 7M7 7h10v10', settings: 'M20 7h-9M14 17H5M17 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM7 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  analytics: 'M21 21l-4.3-4.3M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM8 13v-2M11 13V8M14 13v-3',
  phone: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM12 18h.01', plus: 'M5 12h14M12 5v14',
};
export const I = ({ n }: { n: string }) => <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[n]} /></svg>;
export const NAME: Record<L.Platform, string> = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram' };
export const PLATS: L.Platform[] = ['youtube', 'tiktok', 'instagram'];
export const HOW: Record<L.Route, string> = { chrome: 'Claude, in your Chrome', api: 'Claude, official connection', draft: 'TikTok draft, you tap Post', iphone: 'Claude uses your iPhone', manual: 'You post it' };
export const num = (v: number | null | undefined) => (v == null ? '–' : v.toLocaleString('en-US'));
export const usd = (v: number | null | undefined) => (v == null ? '–' : '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const clock = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export const dayName = (t: number, now: number) => { const d = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / L.DAY); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); };
/** For the middle of a sentence. */
export const onDay = (t: number, now: number) => dayName(t, now).replace(/^To/, 'to');

/** A number that counts up to its new value, so a change catches the eye. */
export function Count({ v, f = num }: { v: number; f?: (n: number) => string }) {
  const [shown, setShown] = useState(0), from = useRef(0);
  useEffect(() => {
    const a = from.current, start = performance.now(), still = matchMedia('(prefers-reduced-motion: reduce)').matches; let raf = 0;
    const tick = (t: number) => { const k = still ? 1 : Math.min(1, (t - start) / 900), x = a + (v - a) * (1 - (1 - k) ** 3); setShown(x); from.current = x; if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [v]);
  return <>{f(Number.isInteger(v) ? Math.round(shown) : shown)}</>;
}
/** One square of the scoreboard across the top of a screen. */
export const Stat = ({ label, icon, v, f, note, tone = '' }: { label: string; icon?: string; v: number; f?: (n: number) => string; note?: ReactNode; tone?: string }) => <div className={tone}><span className="label">{icon && <I n={icon} />}{label}</span><b className="num"><Count v={v} f={f} /></b>{note && <span className="small quiet">{note}</span>}</div>;
export const Tag = ({ tone = '', icon, children }: { tone?: string; icon?: string; children: ReactNode }) => <span className={`state ${tone}`}>{icon && <I n={icon} />}{children}</span>;
export const Plat = ({ a }: { a: L.Account }) => <span className={`plat ${a.platform}`}>{NAME[a.platform]}</span>;
export function Btn({ main, icon, children, ...rest }: { main?: boolean; icon?: string; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) { return <button type="button" {...rest} className={`btn ${main ? 'main' : ''}`}>{icon && <I n={icon} />}{children}</button>; }
export function Frame({ c, size = '' }: { c: L.Clip; size?: string }) {
  const [bad, setBad] = useState(false);
  return <span className={`frame ${size}`} aria-hidden="true">{c.hasFile && !bad ? <img src={media('poster', c)} alt="" loading="lazy" onError={() => setBad(true)} /> : c.title}</span>;
}
/** The file name is in the address, so a changed video never shows an old picture. */
export const media = (kind: 'poster' | 'video', c: L.Clip) => `/api/${kind}/${c.id}?f=${encodeURIComponent(c.file ?? '')}`;
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="lab"><span className="small quiet">{label}</span>{children}</label>;

/** Where a campaign's videos are on this Mac. Click it to open it in Finder. */
export function FolderLine({ c }: { c: L.Campaign }) {
  const { open, go } = useApp();
  return c.folder ? <div className="row"><Btn icon="folder" onClick={() => open('folder', c.id)}>Open folder</Btn><span className="small quiet" style={{ overflowWrap: 'anywhere', flex: 1, minWidth: 180 }}>{c.folder}</span></div> : <p className="small quiet">No folder set. <button className="link" onClick={() => go('campaigns/' + c.id)}>Set it on Campaigns</button></p>;
}
export function useFind() { const { s: { world: w } } = useApp(); return { clipOf: (p: L.Post) => w.clips.find(c => c.id === p.clipId)!, campOf: (c: L.Clip) => w.campaigns.find(x => x.id === c.campaignId)!, accOf: (p: L.Post) => w.accounts.find(a => a.id === p.accountId)! }; }
/** What a date and time box wants: this Mac's own clock, not UTC. */
const boxTime = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * L.MIN).toISOString().slice(0, 16);
/** Pick one of the free posting times, or any time of your own. */
export function TimeSelect({ accountIds, value, set, none }: { accountIds: number[]; value: number | null; set: (at: number | null) => void; none: string }) {
  const { s: { world, times }, now } = useApp(), [own, setOwn] = useState<string | null>(null), free = L.freeSlots(times, world, accountIds, now), all = value && !free.includes(value) ? [value, ...free].sort((a, b) => a - b) : free, days = [...new Set(all.map(t => dayName(t, now)))], at = own ? new Date(own).getTime() : NaN;
  return <div className="stack tight"><select className="field num" aria-label="When it goes out" value={own !== null ? 'own' : value ?? ''} onChange={e => { if (e.target.value === 'own') return setOwn(boxTime(value ?? Math.ceil((now + L.HOUR) / (15 * L.MIN)) * 15 * L.MIN)); setOwn(null); set(e.target.value ? +e.target.value : null); }}><option value="">{none}</option><option value="own">Pick my own time</option>{days.map(d => <optgroup key={d} label={d}>{all.filter(t => dayName(t, now) === d).map(t => <option key={t} value={t}>{d}, {clock(t)}</option>)}</optgroup>)}</select>
    {own !== null && <><div className="row"><input className="field num" type="datetime-local" aria-label="Your own date and time" value={own} min={boxTime(now)} max={boxTime(now + 59 * L.DAY)} onChange={e => setOwn(e.target.value)} /><Btn main disabled={!(at > now)} onClick={() => { set(at); setOwn(null); }}>Use this time</Btn><Btn onClick={() => setOwn(null)}>Cancel</Btn></div><p className="small quiet">{own && !(at > now) ? 'That time has passed. Pick a later one.' : `Your local time (${Intl.DateTimeFormat().resolvedOptions().timeZone.split('/').pop()!.replace(/_/g, ' ')}).`}</p></>}
    </div>;
}
export function When({ p }: { p: L.Post }) { const { act } = useApp(); return <TimeSelect accountIds={[p.accountId]} value={p.dueAt && p.status === 'queued' && p.dueAt > Date.now() ? p.dueAt : null} none={p.status === 'failed' || p.dueAt ? 'Pick a new time' : 'No time yet'} set={at => act('post.schedule', { id: p.id, at }, at ? 'Time saved' : 'Time removed')} />; }
export function PostState({ p, short }: { p: L.Post; short?: boolean }) {
  const { now, s: { world } } = useApp(), { clipOf, campOf } = useFind(), when = p.dueAt ? short ? clock(p.dueAt) : `${dayName(p.dueAt, now)}, ${clock(p.dueAt)}` : '', w = L.submitWindow(p, campOf(clipOf(p)), now);
  if (['queued', 'failed'].includes(p.status) && L.liveCopy(clipOf(p), p.accountId, world)) return <Tag icon="copy">Already on the channel</Tag>;
  if (p.status === 'failed') return <Tag tone="urgent" icon="warn">Failed</Tag>;
  if (p.status === 'posting') return <Tag tone="soon" icon="ask">Started, not confirmed</Tag>;
  if (p.status === 'draft_sent') return <Tag tone="soon" icon="phone">Draft waiting for you</Tag>;
  if (p.status === 'queued') {
    const t = L.timing(p, now);
    if (p.route === 'manual') return t === 'wait' ? <Tag icon="phone">{short ? 'Yours' : `Yours to post, ${when}`}</Tag> : <Tag tone="soon" icon="phone">Yours to post</Tag>;
    return t === 'none' ? <Tag tone="soon" icon="calendar">Needs a time</Tag> : t === 'late' ? <Tag tone="urgent" icon="warn">Missed its time</Tag> : <Tag icon="today">{short ? 'Claude posts it' : when}</Tag>;
  }
  if (w) return w.tone === 'missed' ? <Tag tone="urgent" icon="x">Missed the window</Tag> : <Tag tone={w.tone === 'calm' ? '' : w.tone} icon="today">{w.minutesLeft} min to submit</Tag>;
  return p.review === 'approved' ? <Tag tone="good" icon="check">Approved</Tag> : p.review === 'rejected' ? <Tag tone="urgent" icon="x">Rejected</Tag> : p.review === 'deleted' ? <Tag icon="x">Deleted</Tag> : <Tag icon="today">In review</Tag>;
}
export function useCopy() { const { toast } = useApp(); return (t: string, m: string) => navigator.clipboard.writeText(t).then(() => toast(m), () => toast('Your browser blocked copying.')); }

/** Everything you can do with one post right now. */
export function PostActions({ p }: { p: L.Post }) {
  const { act, open, s } = useApp(), { clipOf, campOf, accOf } = useFind(), copy = useCopy(), whop = s.world.whop?.chromeProfile, c = clipOf(p), a = accOf(p), camp = campOf(c), [url, setUrl] = useState(''), [ago, setAgo] = useState(0);
  if (p.status === 'posted') return <div className="stack tight">{!p.submittedAt && p.failNote && <p className="where urgent"><I n="warn" /><span>{p.failNote}</span></p>}<div className="row"><Btn main={!p.submittedAt} icon="copy" onClick={() => copy(p.url!, 'Link copied')}>Copy link</Btn>{!p.submittedAt && <>{camp.sourceUrl && (whop ? <Btn onClick={() => open('whop', camp.id)}>Open the campaign</Btn> : <a className="btn" href={camp.sourceUrl} target="_blank" rel="noreferrer">Open the campaign</a>)}<Btn onClick={() => act('post.submitted', { id: p.id }, 'Marked submitted')}>Mark submitted</Btn></>}</div></div>;
  return <div className="stack tight">
    {p.status === 'failed' && p.failNote && <p className="small">{p.failNote}</p>}
    {p.status === 'posting' && <p className="small">Look at the channel first. If it's there, paste the link. If not, try again.</p>}
    {p.status === 'queued' && p.route !== 'manual' && <p className="small quiet">{p.dueAt ? 'Claude posts it at that time. ' : 'Give it a time, or tell Claude “post it now”. '}You can also post it yourself and paste the link.</p>}{['queued', 'failed'].includes(p.status) && <div className="row"><When p={p} /></div>}
    {L.paidOn(c, camp) && <p className="small quiet">If you post it yourself, turn on {a.platform === 'youtube' ? 'Paid promotion' : 'the paid partnership label'} when you upload.</p>}
    <div className="row"><Btn icon="copy" onClick={() => copy(c.caption, 'Caption copied')}>Copy caption</Btn>{c.hasFile && <Btn onClick={() => open('finder', c.id)}>Show video</Btn>}{p.status !== 'draft_sent' && <Btn onClick={() => open('channel', a.id)}>Open {NAME[a.platform]}</Btn>}
      {p.status === 'posting' && <Btn onClick={() => act('post.retry', { id: p.id }, 'Now give it a new time')}>Not live, try again</Btn>}{['failed', 'queued'].includes(p.status) && <Btn onClick={() => act('post.cancel', { id: p.id }, 'Channel removed')}>Don't post here</Btn>}</div>
    <form className="row" onSubmit={e => { e.preventDefault(); act('post.live', { id: p.id, url, postedAt: ago ? Date.now() - ago * L.MIN : undefined }, 'Link saved. Submit it next.').then(r => r && setUrl('')); }}><input className="field grow" value={url} onChange={e => setUrl(e.target.value)} placeholder={`Paste the ${NAME[a.platform]} link`} aria-label={`${NAME[a.platform]} link`} /><select className="field" aria-label="When you posted it" value={ago} onChange={e => setAgo(+e.target.value)}><option value={0}>Just now</option>{[5, 10, 15, 20, 25, 30, 60].map(m => <option key={m} value={m}>{m === 60 ? 'An hour ago' : `${m} min ago`}</option>)}</select><button className="btn" disabled={!url.trim()}>I posted it</button></form>
  </div>;
}
export function money(w: L.World, posts: L.Post[], now: number) {
  const o = { paid: 0, owed: 0, review: 0 };
  for (const p of posts) { const c = w.campaigns.find(x => x.id === w.clips.find(k => k.id === p.clipId)!.campaignId)!, m = L.moneyStage(p, c, now), e = L.expectedNet(p, c) ?? 0; o.paid += p.paidUsd; if (m === 'owed') o.owed += e - p.paidUsd; if (m === 'in_review') o.review += e; }
  return o;
}
