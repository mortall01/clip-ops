// The BloxClips tracker: a page of its own at /bloxclips. It shares only the look with Clip Ops, none of its data.
import { useEffect, useRef, useState } from 'react';
import { FEE, SETTLE_DAYS, dailyMoney, bloxTotals, earnedTotals, credited, missing, viewsAt, worth, type BloxPayment, type BloxPoint, type BloxStatus, type BloxVideo, type Earned, type RadarVideo, RADAR_MIN } from '../../logic/blox.ts';
import { Days } from './Money.tsx';
import { Btn, I, NAME, Tag, clock, day, num, usd } from './parts.tsx';

interface SiteRun { startedAt: number; endedAt: number | null; error: string | null; note?: string | null }
interface Radar { readAt: number | null; countedAt: number | null; matchedAt: number | null; matching: boolean; error: string | null; total: number; small: number; platforms: Record<'youtube' | 'tiktok' | 'instagram', { all: number; found: number }>; looked: { youtube: number; tiktok: number }; creators: { account: string; url: string; platform: 'youtube' | 'tiktok'; videos: number; views: number; best: number }[]; videos: RadarVideo[] }
interface S { radar: Radar; radarRun: SiteRun | null; goal: number; earned: Earned | null; siteRun: SiteRun | null; videos: BloxVideo[]; points: BloxPoint[]; payments: BloxPayment[]; handle: string | null; youtube: { handle: string; ref: string } | null; instagram: string | null; tube: { at: number | null; error: string | null } | null; campaign: { name: string; url: string } | null; checkedAt: number | null; syncedAt: number | null }
type Act = (action: string, data?: object, done?: string) => Promise<boolean>;
const STATE: Record<BloxStatus, [string, string, string]> = { approved: ['Approved', 'good', 'check'], pending: ['Waiting', 'soon', 'ask'], rejected: ['Rejected', 'urgent', 'x'], new: ['Not on BloxClips', 'soon', 'warn'], ignored: ['Left out', '', 'x'] };
const FILTERS = { all: 'All', approved: 'Approved', rejected: 'Rejected', new: 'Not on BloxClips' } as const;
const when = (t: number | null) => t ? `${day(t)}, ${clock(t)}` : 'never';

/** Real views of all videos together, at the end of each day. */
function Views({ points, now }: { points: BloxPoint[]; now: number }) {
  const [hov, setHov] = useState<number | null>(null), first = Math.min(...points.map(p => p.at)), days: number[] = [], d = new Date(Math.max(first, now - 29 * 864e5)); d.setHours(23, 59, 59, 999);
  for (; days.length < 31; d.setDate(d.getDate() + 1)) { days.push(Math.min(d.getTime(), now)); if (d.getTime() >= now) break; }
  if (!points.length) return null;
  if (days.length < 2) return <section className="sheet"><h2>Views over time</h2><p className="quiet small">Counting started today. The line appears once there are views from two different days.</p></section>;
  const ys = viewsAt(points, days), W = 900, H = 220, l = 58, r = 16, t = 14, b = 28, lo = Math.min(...ys), hi = Math.max(...ys), room = Math.max(10, hi - lo), mag = 10 ** Math.floor(Math.log10(room / 3)), st = [1, 2, 5, 10].map(k => k * mag).find(k => room / k <= 4)!, base = Math.max(0, Math.floor(lo / st) * st - (lo % st ? 0 : st)), top = Math.ceil(hi / st) * st;
  const x = (k: number) => l + k * (W - l - r) / (days.length - 1), y = (v: number) => H - b - (v - base) / (top - base || 1) * (H - t - b), at = hov ?? days.length - 1, grid = Array.from({ length: Math.round((top - base) / st) + 1 }, (_, k) => base + k * st), step = Math.ceil(days.length / 7);
  return <section className="sheet"><h2>Views over time</h2><p className="quiet small">All videos together: the higher of the app's count and BloxClips' count.</p>
    <div className="chart bx-plot"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Views of all videos together, from ${num(ys[0])} on ${day(days[0])} to ${num(ys.at(-1))} today.`} onPointerLeave={() => setHov(null)} onPointerMove={e => { const q = e.currentTarget.getBoundingClientRect(); setHov(Math.max(0, Math.min(days.length - 1, Math.round(((e.clientX - q.left) / q.width * W - l) / ((W - l - r) / (days.length - 1)))))); }}>
      <rect width={W} height={H} fill="transparent" />{grid.map(v => <g key={v}><line x1={l} x2={W - r} y1={y(v)} y2={y(v)} className="grid" /><text x={l - 8} y={y(v) + 4} textAnchor="end">{num(v)}</text></g>)}
      {days.map((dd, k) => (k % step === 0 || k === days.length - 1) && <text key={dd} x={x(k)} y={H - 8} textAnchor={k === days.length - 1 ? 'end' : 'middle'}>{day(dd)}</text>)}
      <path d={ys.map((v, k) => `${k ? 'L' : 'M'}${x(k)},${y(v)}`).join('')} className="bx-line" /><line x1={x(at)} x2={x(at)} y1={t} y2={H - b} className="grid" /><circle cx={x(at)} cy={y(ys[at])} r="5" className="bx-dot" /></svg>
      <p className="small num" aria-live="off"><b>{day(days[at])}</b> · {num(ys[at])} views{at > 0 && <span className="quiet"> · +{num(ys[at] - ys[at - 1])} that day</span>}</p></div></section>;
}

/** Paid, not paid yet and missing, as parts of what the views should pay. */
function Bar({ v }: { v: BloxVideo }) {
  const of = Math.max(worth(v), credited(v)); if (!of || v.status !== 'approved') return null; const w = (n: number) => ({ width: `${n / of * 100}%` });
  return <span className="bx-bar" title={`${usd(v.paid)} paid, ${usd(v.unpaid)} not paid yet, of ${usd(worth(v))}`} aria-hidden="true">{v.paid > 0 && <i className="paid" style={w(v.paid)} />}{v.unpaid > 0 && <i className="unpaid" style={w(v.unpaid)} />}</span>;
}
function Row({ v, now, act }: { v: BloxVideo; now: number; act: Act }) {
  const [open, setOpen] = useState(false), [f, setF] = useState<Record<string, string>>({}), [label, tone, icon] = STATE[v.status], gap = missing(v, now), under = v.real !== null && v.blox !== null ? v.real - v.blox : null;
  const fields: [string, string, number | null][] = [['real', `Views on ${NAME[v.platform]}`, v.real], ['blox', 'Views on BloxClips', v.blox], ['paid', 'Paid ($)', v.paid], ['unpaid', 'Not paid yet ($)', v.unpaid]];
  const edit = () => { setF({ status: v.status, ...Object.fromEntries(fields.map(([k, , n]) => [k, n === null ? '' : String(n)])) }); setOpen(!open); };
  const save = async (e: React.FormEvent) => { e.preventDefault(); const d: Record<string, unknown> = { id: v.id }; if (f.status !== v.status) d.status = f.status; for (const [k, , n] of fields) { const t = f[k].replace(/[$,\s]/g, ''); if (t !== '' && Number(t) !== n) d[k] = Number(t); } if (await act('edit', d, 'Saved')) setOpen(false); };
  return <><tr><td className="bx-video"><a href={v.url} target="_blank" rel="noreferrer">{v.title || 'Video without a title'}</a><span className="small quiet row"><span className={`plat ${v.platform}`}>{NAME[v.platform]}</span>{v.postedAt ?? v.submittedAt ? day((v.postedAt ?? v.submittedAt)!) : ''}</span>{v.note && <span className="small bx-note">{v.note}</span>}</td>
    <td><Tag tone={tone} icon={icon}>{label}</Tag></td>
    <td className="r num">{v.real === null ? <span className="quiet">not read</span> : num(v.real)}{v.byHand && <span className="small quiet bx-sub">read {day(v.realAt!)}, needs a login</span>}</td>
    <td className="r num">{num(v.blox)}{under !== null && under > 0 && <span className={`small bx-sub ${under / v.real! >= .02 ? 'bad' : 'quiet'}`}>{num(under)} fewer</span>}</td>
    <td className="r num">{usd(worth(v))}</td><td className="r num">{v.status === 'approved' ? <>{usd(credited(v))}<Bar v={v} /></> : <span className="quiet">{credited(v) ? usd(credited(v)) : '–'}</span>}</td>
    <td className="r num">{gap !== null ? <b className={gap >= .01 ? 'bad' : 'ok'}>{gap >= .01 ? usd(gap) : 'None'}</b> : <span className="quiet small">{v.status === 'approved' ? 'too new' : '–'}</span>}</td>
    <td className="r"><button className="bx-edit" aria-label={`Change the numbers of ${v.title || 'this video'}`} aria-expanded={open} onClick={edit}><I n="pencil" /></button></td></tr>
    {open && <tr className="bx-open"><td colSpan={8}><form className="row" onSubmit={save}><label className="lab small">Status<select className="field" value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>{Object.entries(STATE).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select></label>
      {fields.map(([k, n]) => <label key={k} className="lab small">{n}<input className="field num" inputMode="decimal" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>)}<Btn main type="submit">Save</Btn><Btn onClick={() => setOpen(false)}>Cancel</Btn></form></td></tr>}</>;
}

/** Money per day from how the views grow, the 7-day average, and the daily goal. The goal is this page's own, apart from the one in Clip Ops. */
function Daily({ vs, points, payments, goal, now, act }: { vs: BloxVideo[]; points: BloxPoint[]; payments: BloxPayment[]; goal: number; now: number; act: Act }) {
  const [f, setF] = useState<string | null>(null), m = dailyMoney(vs, points, payments, now), left = goal - m.today, week = m.days.slice(-8, -1), hit = week.filter(d => d.usd >= goal).length, up = m.average - m.before, pct = (v: number) => ({ width: `${Math.max(0, Math.min(100, v / goal * 100))}%` });
  const save = async (e: React.FormEvent) => { e.preventDefault(); if (await act('goal', { perDay: Number(f!.replace(/[$,\s]/g, '')) }, 'Goal saved')) setF(null); };
  return <section className="sheet stack bx-daily" aria-label="Money per day"><div className="row between"><div><h2>Money per day</h2><p className="small quiet">What your views earn, after the {FEE * 100}% fee. BloxClips pays it later.</p></div>
      {f === null ? <Btn icon="pencil" onClick={() => setF(String(goal))}>Change goal</Btn> : <form className="row" onSubmit={save}><label className="row small">Goal per day $<input className="field num" style={{ width: 80 }} inputMode="decimal" required autoFocus value={f} onChange={e => setF(e.target.value)} /></label><Btn main type="submit">Save</Btn><Btn onClick={() => setF(null)}>Cancel</Btn></form>}</div>
    <div className="bx-day"><div><span className="label">Today so far</span><b className="num">{usd(m.today)}</b><span className="meter" aria-hidden="true"><i style={pct(m.today)} /></span><span className={`small num ${left <= 0 ? 'ok' : 'quiet'}`}>{left <= 0 ? `Goal of ${usd(goal)} reached` : `${usd(left)} to go to your ${usd(goal)} goal`}</span></div>
      <div><span className="label">7-day average</span><b className="num">{usd(m.average)}<small> a day</small></b><span className="meter" aria-hidden="true"><i style={pct(m.average)} /></span><span className={`small num ${up >= 0 ? 'ok' : 'bad'}`}>{usd(Math.abs(up))} a day {up >= 0 ? 'more' : 'less'} than the 7 days before</span></div>
      <div><span className="label">Goal reached</span><b className="num">{hit}<small> of the last 7 days</small></b><span className="small quiet">Today isn't counted yet</span></div></div>
    <Days days={m.days} goal={goal} avg={m.average} from={m.from} />
    <p className="small quiet">{m.days[0].at < m.from && <>The faint bars, before {day(m.from)}, are an estimate from your views and payments, because views weren't read yet. </>}Between two readings, growth is spread evenly.</p></section>;
}
/** Everything BloxClips has earned you so far, on its website and in its campaigns on Content Rewards, and nothing from other brands. */
function Total({ e, payments, unpaid }: { e: Earned | null; payments: BloxPayment[]; unpaid: number }) {
  const t = earnedTotals(e, payments, unpaid), days = [...e?.extra ?? []].sort((a, b) => a.at - b.at).map(p => `${usd(p.usd)} on ${day(p.at)}`).join(', ');
  return <section className="sheet bx-total" aria-label="Total earned on BloxClips"><h2>Total earned on BloxClips</h2><p className="bx-sumup"><b className="num">{usd(t.all)}</b><span className="quiet"><span className="num">{usd(t.paid)}</span> of it is paid</span></p>
    <table className="bx-earned"><tbody>
      {t.cr > 0 && <tr><td>Campaigns on Content Rewards<span className="small quiet">{e!.cr!.payouts} payouts, after the fee, read {day(e!.at)}</span></td><td className="r num">{usd(t.cr)}</td></tr>}
      <tr><td>Videos on the BloxClips website<span className="small quiet">{payments.length} payments</span></td><td className="r num">{usd(t.videos)}</td></tr>
      {t.extra > 0 && <tr><td>Paid extra to your Whop<span className="small quiet">{days}</span></td><td className="r num">{usd(t.extra)}</td></tr>}
      <tr><td>Not paid yet{t.crComing > 0 && <span className="small quiet">{usd(t.unpaid)} on BloxClips, {usd(t.crComing)} on Content Rewards</span>}</td><td className="r num">{usd(t.coming)}</td></tr></tbody></table></section>;
}

const short = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}K` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n);
const RADAR_PLAT = { all: 'All', youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram' } as const;
/** Why a radar video has no account yet, in plain words. */
const whyNot = (v: RadarVideo) => v.platform === 'instagram' ? 'Instagram only shows who posted to people who are logged in' : v.views < RADAR_MIN ? 'Too few views to tell it apart from others' : 'Not found on a public account yet';
/** A radar video's picture: the radar's own preview when it was kept, else the public one of the video once found. */
const picture = (v: RadarVideo) => v.thumb ? `/api/blox-thumb/${v.id}` : v.platform === 'youtube' && v.url ? `https://i.ytimg.com/vi/${v.url.slice(-11)}/oardefault.jpg` : null;

/** Other people's ForgeGUI videos from BloxClips' radar, and the public accounts that posted them. Apart from your own videos above. */
function RadarSheet({ r, run, act }: { r: Radar; run: SiteRun | null; act: Act }) {
  const [plat, setPlat] = useState<keyof typeof RADAR_PLAT>('all'), [found, setFound] = useState(false), [more, setMore] = useState(60), reading = run?.endedAt === null;
  const vs = r.videos.filter(v => (plat === 'all' || v.platform === plat) && (!found || v.url)), people = r.creators.slice(0, 30), p = r.platforms;
  return <section className="sheet stack bx-radar" aria-label="Radar">
    <div className="row between"><div><h2>Radar: other ForgeGUI videos</h2><p className="small quiet">From BloxClips' radar, which shows the videos but not who posted them. Clip Ops looks for each one on public accounts by its views and the time it went up.</p></div>
      <div className="row">{!reading && r.readAt && <Btn icon="eye" disabled={r.matching} onClick={() => act('radar.match', {}, 'Looking for accounts again')}>{r.matching ? 'Finding accounts' : 'Find accounts again'}</Btn>}
        <Btn main icon="refresh" disabled={reading} onClick={() => act('radar.check', {}, 'Claude is reading the radar now')}>{reading ? 'Reading the radar, a few minutes' : 'Refresh radar'}</Btn></div></div>
    {!reading && run?.error && <p className="state urgent" role="alert"><I n="warn" />The radar wasn't read. {run.error}</p>}
    {r.error && <p className="state soon" role="status"><I n="warn" />{r.error}</p>}
    {!r.readAt ? <p className="quiet">Not read yet. Press “Refresh radar”: Claude reads it in your Chrome, where you're signed in to BloxClips.</p> : <>
      <ul className="bx-radar-sum">
        <li><b className="num">{num(r.total)}</b> ForgeGUI videos on the radar, counted {when(r.countedAt)}</li>
        <li>Accounts found for <b className="num">{num(p.youtube.found)}</b> of {num(p.youtube.all)} YouTube and <b className="num">{num(p.tiktok.found)}</b> of {num(p.tiktok.all)} TikTok videos{r.matching ? ', still looking' : r.matchedAt ? `, last looked ${when(r.matchedAt)}` : ''}</li>
        <li className="quiet">{num(p.instagram.all)} Instagram videos can't be matched: Instagram only shows view counts and posters to people who are logged in. {r.looked.youtube} YouTube channels and {r.looked.tiktok} TikTok accounts were read so far.</li>
      </ul>
      {people.length > 0 && <div className="scroll"><table className="bx-people"><thead><tr><th>Creator</th><th className="r">Radar videos</th><th className="r">Their views</th><th className="r">Best video</th></tr></thead>
        <tbody>{people.map(c => <tr key={c.url}><td><a href={c.url} target="_blank" rel="noreferrer">{c.account}</a> <span className={`plat ${c.platform}`}>{NAME[c.platform]}</span></td><td className="r num">{c.videos}</td><td className="r num">{num(c.views)}</td><td className="r num">{num(c.best)}</td></tr>)}</tbody></table></div>}
      <div className="row between"><div className="seg" role="group" aria-label="Platform">{(Object.keys(RADAR_PLAT) as (keyof typeof RADAR_PLAT)[]).map(k => <button key={k} aria-pressed={plat === k} onClick={() => { setPlat(k); setMore(60); }}>{RADAR_PLAT[k]}</button>)}</div>
        <label className="row small"><input type="checkbox" checked={found} onChange={e => { setFound(e.target.checked); setMore(60); }} />Only with an account</label></div>
      <ul className="bx-radar-grid">{vs.slice(0, more).map(v => { const pic = picture(v); return <li key={v.id}>
        <a className="bx-radar-pic" href={`https://toolbox.bloxclips.com/clips/${v.id}.mp4`} target="_blank" rel="noreferrer" aria-label={`Play this ${NAME[v.platform]} video on the radar`}>{pic ? <img src={pic} alt="" loading="lazy" /> : <span className="quiet small">No preview</span>}<span className="bx-radar-views num">{short(v.views)}</span></a>
        <span className="small row"><span className={`plat ${v.platform}`}>{NAME[v.platform]}</span><span className="quiet">{day(v.postedAt)}</span></span>
        <span className="small quiet num">{short(v.perDay)} a day{v.outlier >= 2 ? ` · ${v.outlier}× usual` : ''}</span>
        {v.url ? <span className="small"><a href={v.accountUrl!} target="_blank" rel="noreferrer"><b>{v.account}</b></a> · <a href={v.url} target="_blank" rel="noreferrer">video</a><span className="quiet bx-sub">found {day(v.foundAt!)}</span></span> : <span className="small quiet">{whyNot(v)}</span>}
      </li>; })}</ul>
      {!vs.length && <p className="quiet">No videos here.</p>}
      {vs.length > more && <Btn onClick={() => setMore(more + 60)}>Show more ({vs.length - more} left)</Btn>}
      <p className="small quiet">The 300 most-viewed are shown, and every one with an account{r.small ? `; ${num(r.small)} have under ${num(RADAR_MIN)} views and are never matched` : ''}. A picture opens the radar's own copy of the video, which needs your BloxClips login.</p>
    </>}
  </section>;
}

export function Blox() {
  const [s, setS] = useState<S | null>(null), [down, setDown] = useState(false), [now, setNow] = useState(Date.now()), [msg, setMsg] = useState<{ t: string; bad?: boolean } | null>(null), [busy, setBusy] = useState(false), [plat, setPlat] = useState<'all' | 'tiktok'>('all'), [only, setOnly] = useState<keyof typeof FILTERS>('all'), [link, setLink] = useState(''), seq = useRef(0), timer = useRef(0);
  useEffect(() => { const load = async () => { const n = ++seq.current; try { const r = await fetch('/api/blox'); if (!r.ok) throw 0; const j = await r.json(); if (n === seq.current) { setS(j); setDown(false); } } catch { if (n === seq.current) setDown(true); } setNow(Date.now()); }; load(); const t = setInterval(load, 10_000); return () => clearInterval(t); }, []);
  const [radarIn, setRadarIn] = useState<string | null>(null);
  useEffect(() => { // the radar reader opens this page with the radar's list after the #; it's saved once (tried three times) and the address is cleaned
    const h = location.hash; if (!h.startsWith('#radar=')) return; history.replaceState(null, '', location.pathname);
    let data: unknown; try { data = JSON.parse(decodeURIComponent(h.slice(7))); } catch { return setRadarIn('The radar list came in broken. Press "Refresh radar" again.'); }
    setRadarIn('Saving the radar list'); const body = JSON.stringify({ action: 'radar.save', data });
    (async () => { let why = '';
      for (let k = 0; k < 3; k++) { try { const r = await fetch('/api/blox', { method: 'POST', headers: { 'content-type': 'application/json' }, body }), j = await r.json(); if (r.ok) { seq.current++; setS(j.state); setRadarIn(null); return say('Radar saved. Clip Ops is looking for the accounts now'); } why = j.error; if (r.status === 400) break; } catch (e) { why = String(e); } await new Promise(r => setTimeout(r, 2000)); }
      setRadarIn(`The radar list wasn't saved: ${why}`);
    })();
  }, []);
  const say = (t: string, bad = false) => { setMsg({ t, bad }); clearTimeout(timer.current); timer.current = window.setTimeout(() => setMsg(null), 6000); };
  const act: Act = async (action, data = {}, done) => { try { const r = await fetch('/api/blox', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, data }) }), j = await r.json(); if (!r.ok) { say(j.error, true); return false; } seq.current++; setS(j.state); setNow(Date.now()); if (done) say(done); return true; } catch { say('Clip Ops isn\'t running, so that wasn\'t saved.', true); return false; } };
  const site = s?.siteRun?.endedAt === null, wasSite = useRef(false);
  useEffect(() => { if (wasSite.current && !site && s?.siteRun && !s.siteRun.error) say(s.siteRun.note ? 'BloxClips is up to date, but not everything was read' : 'BloxClips and Instagram are up to date'); wasSite.current = site; }, [site]);
  const checkAll = async () => { setBusy(true); const tiktok = await act('check'); await act('site.check', {}, tiktok ? 'TikTok and YouTube are read. Claude is reading BloxClips and Instagram now' : 'TikTok couldn\'t be read. Claude is reading BloxClips and Instagram now'); setBusy(false); };
  const inNote = radarIn && <p className={`state ${radarIn.startsWith('Saving') ? 'soon' : 'urgent'}`} role="status" data-radar-in={radarIn}><I n="warn" />{radarIn}</p>;
  if (!s) return <main className="bx">{inNote}{down ? <><h1>Clip Ops isn't running</h1><p>Start it with “npm start” in its folder. This page will connect by itself.</p></> : 'Loading'}</main>;
  const mine = s.videos.filter(v => plat === 'all' || v.platform === 'tiktok'), kept = mine.filter(v => v.status !== 'ignored'), t = bloxTotals(mine, now), ids = new Set(kept.map(v => v.id)), rows = only === 'all' ? kept : kept.filter(v => v.status === only), left = mine.length - kept.length;
  const big = kept.map(v => ({ v, gap: missing(v, now) ?? 0 })).filter(x => x.gap >= 1).sort((a, b) => b.gap - a.gap).slice(0, 2);
  const worst = kept.filter(v => v.real !== null && v.blox !== null).map(v => ({ v, by: v.real! - v.blox! })).sort((a, b) => b.by - a.by)[0];
  return <main className="bx">
    <header className="head row between"><div><h1>BloxClips tracker</h1><p className="quiet">{s.campaign ? <a href={s.campaign.url} target="_blank" rel="noreferrer">{s.campaign.name}</a> : 'No campaign yet'}{s.handle && <> · <a href={`https://www.tiktok.com/${s.handle}`} target="_blank" rel="noreferrer">TikTok {s.handle}</a>{s.youtube && <> · <a href={`https://www.youtube.com/channel/${s.youtube.ref}/shorts`} target="_blank" rel="noreferrer">YouTube {s.youtube.handle}</a></>}{s.instagram && <> · <a href={`https://www.instagram.com/${s.instagram.slice(1)}/reels/`} target="_blank" rel="noreferrer">Instagram {s.instagram}</a></>}</>}</p></div>
      <div className="row"><div className="seg" role="group" aria-label="Which videos"><button aria-pressed={plat === 'all'} onClick={() => setPlat('all')}>All platforms</button><button aria-pressed={plat === 'tiktok'} onClick={() => setPlat('tiktok')}>TikTok only</button></div><Btn main icon="refresh" disabled={busy || site} onClick={checkAll}>{site ? 'Reading BloxClips and Instagram, a few minutes' : busy ? 'Reading TikTok and YouTube, up to a minute' : 'Check now'}</Btn></div></header>
    {inNote}
    {down && <p className="state urgent" role="alert"><I n="warn" />Clip Ops stopped. Changes won't be saved until it's running again.</p>}
    {!busy && s.tube?.error && <p className="state soon" role="status"><I n="warn" />YouTube wasn't read, so its last numbers are shown. {s.tube.error}</p>}
    {!site && s.siteRun?.error && <p className="state urgent" role="alert"><I n="warn" />BloxClips wasn't read. {s.siteRun.error}</p>}
    {!site && s.siteRun?.note && <p className="state soon" role="status"><I n="warn" />BloxClips was read, but not everything. {s.siteRun.note}</p>}
    <section className="sheet stats" aria-label="Totals">
      <div><span className="label"><I n="eye" />Views on the apps</span><b className="num">{num(t.views)}</b><span className="small quiet">BloxClips counts {num(t.bloxViews)}</span></div>
      <div><span className="label"><I n="cash" />Should pay</span><b className="num">{usd(t.should)}</b><span className="small quiet">approved videos, after the {FEE * 100}% fee</span></div>
      <div><span className="label"><I n="check" />BloxClips gives</span><b className="num">{usd(t.credited)}</b><span className="small quiet">{usd(t.paid)} paid, {usd(t.unpaid)} not yet</span></div>
      <div className={t.missing >= .01 ? 'bx-miss' : ''}><span className="label"><I n="warn" />Missing</span><b className="num">{usd(Math.max(0, t.missing))}</b><span className="small quiet">on {t.settled} videos older than {SETTLE_DAYS} days</span></div>
    </section>
    <Daily vs={mine} points={s.points} payments={plat === 'all' ? s.payments : []} goal={s.goal} now={now} act={act} />
    <section className="sheet bx-facts"><h2>Where the money goes</h2><ul>
      {t.perK !== null && <li>You get <b className="num">{usd(t.perK)}</b> per 1,000 views. After BloxClips' {FEE * 100}% fee it should be <b className="num">{usd(t.promisedPerK)}</b>{t.missing >= .01 ? <>, so {(t.missing / t.settledShould * 100).toFixed(1)}% is missing</> : ', so nothing is missing'}.{big.length > 0 && t.missing > 0 && <> The most on {big.map((x, i) => <span key={x.v.id}>{i > 0 && ' and '}<a href={x.v.url} target="_blank" rel="noreferrer">the {num(x.v.real ?? x.v.blox)}-view video</a> ({usd(x.gap)})</span>)}.</>}</li>}
      {t.uncounted > 0 && <li>BloxClips counts <b className="num">{num(t.uncounted)}</b> fewer views than the apps show{worst && worst.by / t.uncounted > .5 && <>, {num(worst.by)} of them on <a href={worst.v.url} target="_blank" rel="noreferrer">one video</a></>}.</li>}
      {t.young > 0 && <li>{t.young} approved {t.young === 1 ? 'video is' : 'videos are'} newer than {SETTLE_DAYS} days and <b className="num">{usd(t.youngGap)}</b> behind. That can still catch up, so it isn't counted as missing.</li>}
      {t.rejected > 0 && <li>{t.rejected} rejected {t.rejected === 1 ? 'video' : 'videos'} with {num(t.rejectedViews)} views would have paid <b className="num">{usd(t.rejectedWorth)}</b>.</li>}
      {t.fresh > 0 && <li><b>{t.fresh}</b> {t.fresh === 1 ? 'video isn\'t' : 'videos aren\'t'} on BloxClips yet. Submit {t.fresh === 1 ? 'it' : 'them'}, or set {t.fresh === 1 ? 'it' : 'them'} to “Left out”.</li>}
    </ul></section>
    <section className="sheet"><div className="row between"><h2>Videos</h2><div className="seg" role="group" aria-label="Show">{(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map(k => <button key={k} aria-pressed={only === k} onClick={() => setOnly(k)}>{FILTERS[k]} <span className="num quiet">{k === 'all' ? kept.length : kept.filter(v => v.status === k).length}</span></button>)}</div></div>
      <p className="small quiet bx-key"><span><i className="paid" />Paid</span><span><i className="unpaid" />Not paid yet</span><span><i />Missing or still coming</span></p>
      <div className="scroll"><table className="bx-table"><thead><tr><th>Video</th><th>Status</th><th className="r">Views on the app</th><th className="r">BloxClips counts</th><th className="r">Should pay</th><th className="r">BloxClips gives</th><th className="r">Missing</th><th /></tr></thead><tbody>{rows.map(v => <Row key={v.id} v={v} now={now} act={act} />)}</tbody></table>{!rows.length && <p className="quiet">No videos here.</p>}</div>
      {left > 0 && <details className="small"><summary>{left} left out</summary>{mine.filter(v => v.status === 'ignored').map(v => <p key={v.id} className="row"><a href={v.url} target="_blank" rel="noreferrer">{v.title || v.url}</a><button className="link" onClick={() => act('edit', { id: v.id, status: 'new' }, 'Back in the list')}>Bring back</button></p>)}</details>}
      <form className="row bx-add" onSubmit={async e => { e.preventDefault(); if (await act('add', { url: link }, 'Video added')) setLink(''); }}><input className="field grow" type="url" required placeholder="https://www.tiktok.com/@you/video/…" aria-label="Link to a video you submitted" value={link} onChange={e => setLink(e.target.value)} /><Btn type="submit" icon="plus">Add a video</Btn></form></section>
    <div className="split"><Views points={s.points.filter(p => ids.has(p.videoId))} now={now} />
      <section className="sheet"><h2>Payments to your Whop</h2><table className="num"><tbody>{s.payments.map(p => <tr key={p.at}><td>{day(p.at)}</td><td className="quiet">{p.videos} videos</td><td className="r"><b>{usd(p.usd)}</b></td></tr>)}</tbody></table><p className="row between bx-sum"><span className="quiet">All platforms</span><b className="num">{usd(s.payments.reduce((a, p) => a + p.usd, 0))}</b></p></section></div>
    <Total e={s.earned} payments={s.payments} unpaid={bloxTotals(s.videos, now).unpaid} />
    <RadarSheet r={s.radar} run={s.radarRun} act={act} />
    <p className="small quiet bx-foot">TikTok read {when(s.checkedAt)}{s.youtube && <>, YouTube {when(s.tube?.at ?? null)}</>}. Both are read by themselves once a day while Clip Ops runs. BloxClips read {when(s.syncedAt)}. TikTok rounds counts above 10,000. “Check now” reads TikTok and YouTube first, then Claude reads the BloxClips website and your Instagram Reels, new ones too, in your Chrome. <a href="/">Open Clip Ops</a></p>
    <div className={`toast ${msg?.bad ? 'bad' : ''}`} role="status">{msg?.t}</div>
  </main>;
}
