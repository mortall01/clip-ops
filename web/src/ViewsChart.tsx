import { useState } from 'react';
import * as L from '../../logic/logic.ts';
import { Count, I, NAME, PLATS, day, num, useApp, useFind } from './parts.tsx';

const RANGES = { 7: 'Last 7 days', 14: 'Last 14 days', 30: 'Last 30 days', 90: 'Last 90 days' } as const;
type Range = keyof typeof RANGES;
/** 452.9K, 1.2M: short enough for a headline or an axis. */
export const short = (v: number) => v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${+(v / 1e3).toFixed(1)}K` : String(Math.round(v));

/** A smooth line that never overshoots its points (monotone cubic), so a flat day stays flat. */
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return '';
  const n = pts.length, dx = pts.slice(1).map((p, i) => p[0] - pts[i][0]), m = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / dx[i]), t = pts.map((_, i) => i === 0 ? m[0] : i === n - 1 ? m[n - 2] : m[i - 1] * m[i] <= 0 ? 0 : 3 * (dx[i - 1] + dx[i]) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]));
  return pts.map((p, i) => i === 0 ? `M${p[0]},${p[1]}` : `C${pts[i - 1][0] + dx[i - 1] / 3},${pts[i - 1][1] + t[i - 1] * dx[i - 1] / 3} ${p[0] - dx[i - 1] / 3},${p[1] - t[i] * dx[i - 1] / 3} ${p[0]},${p[1]}`).join('');
}

/** Views over time, like Content Rewards' own chart: one total, cumulative or per day, for the platforms you pick. */
export function ViewsChart({ snaps, posts }: { snaps: L.Snapshot[]; posts: L.Post[] }) {
  const { s: { world: w }, now } = useApp(), { accOf } = useFind(), [range, setRange] = useState<Range>(30), [mode, setMode] = useState<'total' | 'daily'>('total'), [only, setOnly] = useState<L.Platform | null>(null), [hov, setHov] = useState<number | null>(null);
  const days = Array.from({ length: range }, (_, k) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - range + 1 + k); return d.getTime(); });
  const per = mode === 'total' ? L.viewTotals(snaps, w, days, now) : L.dailyGains(snaps, w, days, now), on = only ? [only] : PLATS, ys = days.map((_, k) => on.reduce((t, p) => t + per[p][k], 0));
  const live = posts.filter(p => p.status === 'posted'), seen = (p: L.Post) => Math.max(p.crViews ?? 0, p.platformViews ?? 0), byPlat = PLATS.map(p => { const ps = live.filter(x => accOf(x).platform === p); return { p, clips: ps.length, views: ps.reduce((t, x) => t + seen(x), 0) }; }).filter(x => x.clips).sort((a, b) => b.views - a.views), most = Math.max(1, ...byPlat.map(x => x.views));
  const headline = mode === 'total' ? ys.at(-1)! : ys.reduce((a, b) => a + b, 0), gainToday = L.dailyGains(snaps, w, days.slice(-1), now), known = snaps.some(x => x.at < days.at(-1)!), today = known ? on.reduce((t, p) => t + gainToday[p][0], 0) : 0;   // with no earlier count, every view would look new today

  const W = 900, H = 280, l = 52, r = 16, t = 14, b = 30, max = Math.max(10, ...ys), mag = 10 ** Math.floor(Math.log10(max / 4)), st = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => max / k <= 4)!, top = Math.ceil(max / st) * st;
  const x = (k: number) => l + k * (W - l - r) / (days.length - 1), y = (v: number) => H - b - v / top * (H - t - b), pts = ys.map((v, k) => [x(k), y(v)] as [number, number]), line = smooth(pts), grid: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += st) grid.push(v);
  const marks = Array.from({ length: 6 }, (_, k) => Math.round(k * (days.length - 1) / 5)), at = hov ?? days.length - 1, col = only ? `var(--${only})` : 'var(--accent)';

  return <section className="sheet vc" aria-label="Views over time">
    <div className="vc-bar"><div className="seg icons" role="group" aria-label="Platforms"><button aria-pressed={!only} onClick={() => setOnly(null)}>All</button>{PLATS.map(p => <button key={p} className={p} aria-pressed={only === p} aria-label={NAME[p]} title={NAME[p]} onClick={() => setOnly(only === p ? null : p)}><I n={p} /></button>)}</div>
      <label className="seg range"><I n="calendar" /><select aria-label="How far back" value={range} onChange={e => { setRange(+e.target.value as Range); setHov(null); }}>{Object.entries(RANGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
    <div className="vc-head"><h2 className="vc-big num"><Count v={headline} f={short} /> <span>Views</span>{today > 0 && <small className="up">+{num(today)} today</small>}</h2>
      <div className="seg" role="group" aria-label="How to count"><button aria-pressed={mode === 'total'} onClick={() => setMode('total')}>Cumulative</button><button aria-pressed={mode === 'daily'} onClick={() => setMode('daily')}>Daily</button></div></div>
    <div className="vc-plot" style={{ ['--c' as string]: col }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${mode === 'total' ? 'Total views at the end of each day' : 'Views gained each day'}, ${RANGES[range].toLowerCase()}. The table below has the numbers.`} onPointerLeave={() => setHov(null)} onPointerMove={e => { const q = e.currentTarget.getBoundingClientRect(); setHov(Math.max(0, Math.min(days.length - 1, Math.round(((e.clientX - q.left) / q.width * W - l) / ((W - l - r) / (days.length - 1)))))); }}>
        <defs><linearGradient id="vc-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={col} stopOpacity=".38" /><stop offset="1" stopColor={col} stopOpacity="0" /></linearGradient></defs>
        <rect width={W} height={H} fill="transparent" />
        {grid.map(v => <g key={v}><line x1={l} x2={W - r} y1={y(v)} y2={y(v)} className="grid" /><text x={l - 10} y={y(v) + 4} textAnchor="end">{short(v)}</text></g>)}
        {marks.map(k => k !== at && <text key={k} x={x(k)} y={H - 8} textAnchor="middle">{day(days[k])}</text>)}
        {mode === 'daily' ? <g key={`${mode}-${range}-${only}`}>{ys.map((v, k) => v > 0 && <rect key={k} className="vc-day" x={x(k) - Math.max(3, Math.min(28, (W - l - r) / days.length * .62)) / 2} y={y(v)} width={Math.max(3, Math.min(28, (W - l - r) / days.length * .62))} height={y(0) - y(v)} rx="3" fill={col} opacity={hov === null || hov === k ? 1 : .45} />)}</g>
          : <g key={`${mode}-${range}-${only}`}><path className="area" d={`${line}L${x(days.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill="url(#vc-fill)" /><path className="line" pathLength={1} d={line} fill="none" stroke={col} strokeWidth="2.5" strokeLinecap="round" /></g>}
        <line x1={x(at)} x2={x(at)} y1={t} y2={H - b} className="cross" />{mode === 'total' && <circle cx={x(at)} cy={y(ys[at])} r="5" fill={col} className="dot" />}
        <g transform={`translate(${Math.min(Math.max(x(at), l + 26), W - r - 26)}, ${H - 20})`}><rect x="-27" y="0" width="54" height="20" rx="10" className="pill" /><text y="14" textAnchor="middle" className="pill-t">{day(days[at])}</text></g>
      </svg>
      {hov !== null && <div className="tip vc-tip" style={{ display: 'block', ...(x(hov) / W > .6 ? { right: `calc(${100 - x(hov) / W * 100}% + 14px)` } : { left: `calc(${x(hov) / W * 100}% + 14px)` }) }}><b>{new Date(days[hov]).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</b><span className="num vc-tip-n">{num(ys[hov])} {mode === 'total' ? 'views in all' : 'new views'}</span>{on.length > 1 && on.map(p => per[p][hov] > 0 && <span key={p} className={`plat ${p}`}>{NAME[p]} <b className="num">{num(per[p][hov])}</b></span>)}</div>}
    </div>
    <details><summary className="small">Show as a table</summary><div className="scroll"><table className="num"><thead><tr><th>Day</th>{PLATS.map(p => <th className="r" key={p}>{NAME[p]}</th>)}</tr></thead><tbody>{days.map((d, k) => <tr key={d}><td>{day(d)}</td>{PLATS.map(p => <td className="r" key={p}>{num(per[p][k])}</td>)}</tr>)}</tbody></table></div></details>
    {byPlat.length > 0 && <div className="byplat"><h3 className="small quiet">Views by platform</h3>{byPlat.map(z => <button key={z.p} className={`pbar ${z.p}`} aria-pressed={only === z.p} onClick={() => setOnly(only === z.p ? null : z.p)}><i style={{ width: `${Math.max(18, z.views / most * 100)}%` }} /><span className="row"><I n={z.p} />{NAME[z.p]}</span><span className="small"><span className="quiet">{z.clips} clip{z.clips > 1 ? 's' : ''} · </span><b className="num">{short(z.views)}</b></span></button>)}</div>}
  </section>;
}
