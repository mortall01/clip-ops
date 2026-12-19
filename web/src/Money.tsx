// The money board on Today: what the clips are earning, from how fast their views grow.
import { useMemo, useState } from 'react';
import * as L from '../../logic/logic.ts';
import { Btn, Count, Frame, day, num, useApp, useFind, usd } from './parts.tsx';

const bar = (v: number, of: number) => ({ width: `${Math.max(0, Math.min(100, of > 0 ? v / of * 100 : 0))}%` });
const cents = (v: number) => (v < 0 ? '−' : '') + usd(Math.abs(v));

/** A small line of the last 24 hours, an hour per point. */
function Spark({ ys }: { ys: number[] }) {
  const W = 220, H = 44, max = Math.max(...ys, 1e-9), x = (k: number) => k * W / (ys.length - 1), y = (v: number) => H - 4 - v / max * (H - 10);
  const line = ys.map((v, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true"><path d={`${line}L${W},${H}L0,${H}Z`} className="fill" /><path d={line} className="ln" /><circle cx={W} cy={y(ys.at(-1)!)} r="3" /></svg>;
}

/** Money per day for 14 days, with the daily goal as a dashed line. Days before `from` are drawn faint: there was no reading yet. */
export function Days({ days, goal, avg, from = 0 }: { days: { at: number; usd: number }[]; goal: number; avg: number; from?: number }) {
  const W = 640, H = 220, l = 40, r = 8, t = 18, b = 26, max = Math.max(goal * 1.4, ...days.map(d => d.usd)), st = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find(k => max / k <= 4) ?? 1000, top = Math.ceil(max / st) * st;
  const y = (v: number) => H - b - v / top * (H - t - b), slot = (W - l - r) / days.length, grid = Array.from({ length: Math.round(top / st) + 1 }, (_, k) => k * st);
  return <svg className="mdays" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Money per day for 14 days. Goal ${usd(goal)} a day. Last 7 days average ${usd(avg)}.`}>
    {grid.map(v => <g key={v}><line x1={l} x2={W - r} y1={y(v)} y2={y(v)} className="grid" /><text x={l - 8} y={y(v) + 4} textAnchor="end">${v}</text></g>)}
    {days.map((d, k) => { const h = Math.max(d.usd > 0 ? 2 : 0, y(0) - y(d.usd)), cx = l + slot * k + slot / 2, last = k === days.length - 1; return <g key={d.at} className={days[k + 1]?.at <= from ? 'est' : undefined}>
      <rect x={cx - slot * .32} y={y(0) - h} width={slot * .64} height={h} rx="4" className={last ? 'now' : d.usd >= goal ? 'hit' : ''}><title>{`${day(d.at)}: ${usd(d.usd)}`}</title></rect>
      {(k % 2 === 1 || last) && <text x={cx} y={H - 8} textAnchor="middle">{last ? 'Today' : day(d.at)}</text>}</g>; })}
    <line x1={l} x2={W - r} y1={y(goal)} y2={y(goal)} className="goal" /><text x={l + 6} y={y(goal) - 6} className="goal">goal ${goal}</text>
    {days.map((d, k) => d.usd >= 0.5 && <text key={d.at} x={l + slot * k + slot / 2} y={Math.min(y(d.usd), y(0) - 2) - 6} textAnchor="middle" className="val">${Math.round(d.usd)}</text>)}
  </svg>;
}

function Goal() {
  const { s: { goal }, act } = useApp(), [open, setOpen] = useState(false), [v, setV] = useState({ perDay: String(goal.perDay), over1kPct: String(goal.over1kPct) });
  if (!open) return <button className="link small" onClick={() => { setV({ perDay: String(goal.perDay), over1kPct: String(goal.over1kPct) }); setOpen(true); }}>Change goals</button>;
  return <form className="row small" onSubmit={async e => { e.preventDefault(); if (await act('goal.save', { perDay: Number(v.perDay), over1kPct: Number(v.over1kPct) }, 'Goals saved') !== null) setOpen(false); }}>
    <label className="row">$<input className="field num" style={{ width: 70 }} inputMode="decimal" value={v.perDay} onChange={e => setV({ ...v, perDay: e.target.value })} aria-label="Money goal per day in dollars" />a day</label>
    <label className="row"><input className="field num" style={{ width: 56 }} inputMode="numeric" value={v.over1kPct} onChange={e => setV({ ...v, over1kPct: e.target.value })} aria-label="Goal for the share of clips over 1,000 views, in percent" />% over 1,000</label>
    <Btn main type="submit">Save</Btn><Btn onClick={() => setOpen(false)}>Cancel</Btn></form>;
}

export function MoneyBoard() {
  const { s: { world: w, snapshots, goal }, now, clip } = useApp(), { clipOf, accOf } = useFind(), hour = Math.floor(now / L.MIN / 5);
  const m = useMemo(() => L.moneyBoard(w, snapshots, now), [w, snapshots, hour]);   // estimates move slowly: work them out every 5 minutes, not every second
  const share = m.clips ? Math.round(m.over1k / m.clips * 100) : 0;
  return <>
    <section className="mcards" aria-label="Money">
      <div className="sheet mcard"><span className="small quiet">7-day pace</span><b className="num"><Count v={m.pace} f={usd} /><small> / day</small></b><span className="meter"><i style={bar(m.pace, goal.perDay)} /></span>
        <span className={`small num ${m.change >= 0 ? 'ok' : 'bad'}`}>{m.change >= 0 ? '+' : ''}{cents(m.change)} / day over the week before</span></div>
      <div className="sheet mcard"><span className="small quiet">Last 24 h</span><b className="num"><Count v={m.day} f={usd} /></b><Spark ys={m.hours} /></div>
      <div className="sheet mcard"><span className="small quiet">Views 24 h</span><b className="num"><Count v={m.views24} /></b><span className="small quiet num">total {num(m.views)}</span></div>
      <div className="sheet mcard"><span className="small quiet">Clips over 1,000</span><b className="num"><Count v={m.over1k} /><small> of {num(m.clips)}</small></b><span className="meter"><i style={bar(share, 100)} /><em style={{ left: `${goal.over1kPct}%` }} /></span>
        <span className="small quiet num">{share}% of clips · goal {goal.over1kPct}%</span></div>
    </section>
    <div className="split money">
      <section className="sheet stack"><div className="row between"><div><h2>Money over 14 days</h2><p className="small quiet">Estimate from view growth, after fees · USD</p></div><span className="chip num">Ø 7 days {usd(m.pace)}</span></div>
        <Days days={m.days} goal={goal.perDay} avg={m.pace} /><div className="row between"><span className="small quiet">Readings are taken when views are updated, so days between them are spread evenly.</span><Goal /></div></section>
      <section className="sheet stack"><h2>Growing in 24 h</h2>{m.growing.length ? <ol className="grow">{m.growing.map((g, k) => { const c = clipOf(g.post); return <li key={g.post.id}>
        <span className="num quiet">{k + 1}</span><Frame c={c} size="s" /><button className="link" onClick={() => clip(c.id)}><b>{c.title.split(' - ')[0]}</b> <span className="small quiet">{accOf(g.post).handle}</span><br /><span className="small quiet">{c.title.split(' - ').slice(1).join(' - ')}</span></button>
        <span className="r"><b className="num">+{num(g.gained)}</b>{g.pct !== null && <span className="chip good num">{g.pct}%</span>}</span></li>; })}</ol>
        : <p className="empty">No growth counted in the last 24 hours. Views come in when they're updated.</p>}</section>
    </div>
  </>;
}
