import { useState } from 'react';
import * as L from '../../logic/logic.ts';
import { I, NAME, Plat, Tag, day, media, num, useApp, useFind, usd } from './parts.tsx';

const MONEY: Record<L.MoneyStage, string> = { not_submitted: 'Not submitted', in_review: 'In review', below_minimum: 'Approved, under the minimum', owed: 'Approved', paid: 'Approved and paid', lost: 'Lost' };
const TABS = { all: 'All', approved: 'Approved', pending: 'In review', rejected: 'Rejected', deleted: 'Deleted', not_submitted: 'Not submitted' } as const;
type Tab = keyof typeof TABS;
const SORT = { new: 'Newest first', views: 'Most views', money: 'Most expected' } as const;
const PAY: Record<string, string> = { cpm: 'CPM', per_post: 'Per post', retainer: 'Retainer', pool: 'Pool' };

/** Which tab a post sits under: its Content Rewards review, or not submitted yet. */
const tabOf = (p: L.Post): Tab => !p.submittedAt && p.review === 'pending' ? 'not_submitted' : p.review as Tab;
/** The id in a YouTube link, for its thumbnail when the video file isn't on this Mac any more. */
const ytId = (url: string | null | undefined) => /(?:shorts\/|v=|youtu\.be\/)([\w-]{11})/.exec(url ?? '')?.[1] ?? null;
const views = (p: L.Post) => p.platformViews ?? p.crViews ?? null;

function Status({ p, c }: { p: L.Post; c: L.Campaign }) {
  const { now } = useApp(), k = L.moneyStage(p, c, now), ok = p.review === 'approved' && k !== 'lost';
  return <Tag tone={ok ? 'good' : k === 'lost' ? 'urgent' : ''} icon={ok ? 'check' : k === 'lost' ? 'x' : undefined}>{k === 'lost' ? p.review === 'rejected' ? 'Rejected' : p.review === 'deleted' ? 'Deleted' : 'Missed the window' : MONEY[k]}</Tag>;
}

/** One post as Content Rewards shows a submission: the campaign on top, the video, then views and what it earns. */
function Card({ p }: { p: L.Post }) {
  const { clip, go, s: { world: w, proof: x } } = useApp(), { clipOf, campOf, accOf } = useFind(), proof = L.proofState(p, w, x.rule), c = clipOf(p), camp = campOf(c), a = accOf(p), g = L.viewGap(p), id = ytId(p.url), [play, setPlay] = useState(false), [miss, setMiss] = useState(0), gone = p.review === 'deleted', file = c.hasFile && miss === 0;   // miss: 1 = the file's picture failed, 2 = YouTube's too
  return <article className={`pcard ${gone ? 'gone' : p.review === 'approved' ? 'won' : ''}`}>
    <header><span className="camp-logo" aria-hidden="true">{camp.name.slice(0, 1)}</span><div><b title={camp.name}>{camp.name}</b><span className="row small"><span className="pay"><I n="eye" />{PAY[camp.payModel] ?? camp.payModel}</span><span className="quiet">{day(p.postedAt!)}, {new Date(p.postedAt!).getFullYear()}</span></span></div></header>
    <div className="pvid">{play && file ? <video src={media('video', c)} poster={media('poster', c)} controls autoPlay playsInline />
      : <button className="pposter" aria-label={file ? `Play ${c.title}` : `${c.title}, the video file isn't on this Mac`} onClick={() => file ? setPlay(true) : clip(c.id)}>{file ? <img src={media('poster', c)} alt="" loading="lazy" onError={() => setMiss(1)} /> : id && miss < 2 ? <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setMiss(2)} /> : <span className="ptitle">{c.title}</span>}{file && <span className="pplay"><I n="play" /></span>}</button>}
      <span className={`pplat ${a.platform}`} title={`${NAME[a.platform]}, ${a.handle}`}><I n={a.platform} /></span><span className="pstate"><Status p={p} c={camp} /></span></div>
    <div className="pfoot"><button className="link ptitle-l" onClick={() => clip(c.id)} title={c.title}>{c.title}</button>
      <span className="small quiet">{a.handle}</span>
      <div className="pnums"><span><b className="num">{num(views(p))}</b> views</span>{p.crViews != null && <span className="small quiet" title="Views counted by Content Rewards">CR <b className="num">{num(p.crViews)}</b></span>}</div>
      {g?.state === 'check' && <span className="where soon" title={`Content Rewards counts ${num(g.gap)} fewer views than the platform`}><I n="warn" /><span>Content Rewards counts {g.pct}% fewer</span></span>}
      <span className="small quiet num">Expected {usd(L.expectedNet(p, camp))} · Paid {usd(p.paidUsd)}</span>
      {proof && <button className="btn main" onClick={() => go('analytics')}>{proof === 'ready' ? 'Record analytics' : proof === 'recorded' ? 'Recording is ready' : proof === 'sent' ? 'Recording sent' : 'Check analytics'}</button>}
      <div className="pacts"><button className="btn" onClick={() => clip(c.id)}>View details</button>{p.url && <a className={`btn icon-btn ${a.platform}`} href={p.url} target="_blank" rel="noreferrer" aria-label={`Open ${c.title} on ${NAME[a.platform]}`} title={`Open on ${NAME[a.platform]}`}><I n={a.platform} /><I n="arrowup" /></a>}</div></div>
  </article>;
}

/** Every post, as a grid of cards like Content Rewards' submissions, or as a table to compare numbers. */
export function Posts({ ps }: { ps: L.Post[] }) {
  const { clip } = useApp(), { clipOf, campOf, accOf } = useFind(), [tab, setTab] = useState<Tab>('all'), [sort, setSort] = useState<keyof typeof SORT>('new'), [list, setList] = useState(false);
  const count = (t: Tab) => t === 'all' ? ps.length : ps.filter(p => tabOf(p) === t).length, tabs = (Object.keys(TABS) as Tab[]).filter(t => t === 'all' || count(t) > 0);
  const rows = ps.filter(p => tab === 'all' || tabOf(p) === tab).sort((a, b) => (sort === 'views' ? (views(b) ?? -1) - (views(a) ?? -1) : sort === 'money' ? (L.expectedNet(b, campOf(clipOf(b))) ?? 0) - (L.expectedNet(a, campOf(clipOf(a))) ?? 0) : 0) || b.postedAt! - a.postedAt!);
  return <section className="posts" aria-label="Every post">
    <div className="pbar-top"><h2>Every post <span className="num quiet">{ps.length}</span></h2><div className="row">
      <label className="seg range"><I n="settings" /><select aria-label="Sort the posts" value={sort} onChange={e => setSort(e.target.value as keyof typeof SORT)}>{Object.entries(SORT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <div className="seg" role="group" aria-label="How to show them"><button aria-pressed={!list} onClick={() => setList(false)}>Cards</button><button aria-pressed={list} onClick={() => setList(true)}>Table</button></div></div></div>
    <div className="seg tabs" role="tablist" aria-label="Review on Content Rewards">{tabs.map(t => <button key={t} role="tab" aria-selected={tab === t} aria-pressed={tab === t} onClick={() => setTab(t)}>{TABS[t]} <span className="num">{count(t)}</span></button>)}</div>
    {!rows.length ? <p className="empty">Nothing here.</p> : list ? <div className="sheet scroll"><table><thead><tr><th>Clip</th><th>Account</th><th className="r">Platform views</th><th className="r">Counted by Content Rewards</th><th className="r">Expected</th><th className="r">Paid</th><th>Status</th></tr></thead><tbody>{rows.map(p => { const c = clipOf(p), g = L.viewGap(p); return <tr key={p.id}><td><button className="link" onClick={() => clip(c.id)}>{c.title}</button>{p.url && <a className="small quiet ext" href={p.url} target="_blank" rel="noreferrer" aria-label={`Open ${c.title} on ${NAME[accOf(p).platform]}`}><I n="arrowup" /></a>}</td><td><Plat a={accOf(p)} /></td><td className="r num">{num(p.platformViews)}</td><td className="r num">{num(p.crViews)}{g?.state === 'check' && <><br /><Tag tone="soon" icon="warn">{g.pct}% fewer</Tag></>}</td><td className="r num">{usd(L.expectedNet(p, campOf(c)))}</td><td className="r num">{usd(p.paidUsd)}</td><td><Status p={p} c={campOf(c)} /></td></tr>; })}</tbody></table></div>
      : <div className="pgrid" key={tab + sort}>{rows.map(p => <Card key={p.id} p={p} />)}</div>}
  </section>;
}
