import { useEffect, useState } from 'react';
import * as L from '../../logic/logic.ts';
import { Btn, Frame, I, NAME, Plat, PostActions, PostState, Stat, Tag, clock, money, num, useApp, useFind, usd } from './parts.tsx';
import { Help, HelpButton, StepButton, nextStep } from './Guide.tsx';
import { MoneyBoard } from './Money.tsx';

export const Headline = ({ acts, step }: { acts: L.Action[]; step?: string }) => {
  const s = acts.filter(a => a.kind === 'submit'), n = (k: string) => acts.filter(a => a.kind === k).length, many = (x: number, t: string) => `${x} ${t}${x > 1 ? 's' : ''}`;
  return <h1>{s.length ? `Submit ${many(s.length, 'link')}. ${s.length > 1 ? 'The first closes' : 'It closes'} in ${s[0].minutesLeft} min.` : n('retry') ? `Fix ${many(n('retry'), 'post')}.` : n('finish_tiktok') ? `Finish ${many(n('finish_tiktok'), 'TikTok draft')}.` : n('post_yourself') ? `${many(n('post_yourself'), 'post')} to put up yourself.` : n('pick_time') ? `Give ${many(n('pick_time'), 'post')} a time.` : n('review') ? `${many(n('review'), 'clip')} waiting for your review.` : acts.length ? 'Nothing is on a clock right now.' : step ? `Next: ${step[0].toLowerCase()}${step.slice(1)}` : 'All caught up.'}</h1>;
};
function Timeline() {
  const { s: { world: w }, now, clip } = useApp(), { clipOf, campOf } = useFind(), [phone, setPhone] = useState(innerWidth <= 760);
  useEffect(() => { const f = () => setPhone(innerWidth <= 760); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  const from = now - (phone ? 80 : 270) * L.MIN, to = now + (phone ? 35 : 45) * L.MIN, x = (t: number) => (t - from) / (to - from) * 100, step = (phone ? 30 : 60) * L.MIN, left = phone ? 84 : 150, ticks: number[] = [];
  for (let t = Math.ceil(from / step) * step; t < to; t += step) if (Math.abs(x(t) - x(now)) > (phone ? 16 : 5)) ticks.push(t);
  return <section className="tl" aria-label="Today's posts by account"><div className="cap row between"><h2>Today's posts</h2><span className="small quiet">The striped tail is the time left to submit</span></div>
    <div style={{ position: 'relative' }}><div className="ruler"><span /><div className="ticks">{ticks.map(t => <span key={t} className="small quiet num" style={{ left: x(t) + '%' }}>{clock(t)}</span>)}</div></div>
      {w.accounts.map(a => <div className="lane" key={a.id}><div className="who"><Plat a={a} /><span className="small quiet">{a.handle}</span></div><div className="bed"><span className="future" style={{ left: x(now) + '%' }} />
        {w.posts.filter(p => p.accountId === a.id && (p.postedAt ?? p.draftSentAt ?? 0) > from - 30 * L.MIN).map(p => {
          const c = clipOf(p), len = campOf(c).submitWithinMin * L.MIN, t = (p.postedAt ?? p.draftSentAt)!, win = L.submitWindow(p, campOf(c), now), kind = p.status !== 'posted' ? 'draft' : !win ? 'done' : win.tone === 'missed' ? 'missed' : 'open';
          const used = Math.min(1, ((p.submittedAt ?? now) - t) / len), say = { draft: 'draft waiting for you', done: 'submitted', missed: 'missed the window', open: `${win?.minutesLeft} min left to submit` }[kind];
          return <button key={p.id} className={`bit ${kind} ${a.platform}`} style={{ left: x(t) + '%', width: `max(25px, ${x(t + len) - x(t)}%)` }} onClick={() => clip(c.id)} title={`${c.title}: ${say}`} aria-label={`${c.title}, ${NAME[a.platform]}, ${clock(t)}, ${say}`}>
            {kind !== 'draft' && <span className="win" style={kind === 'done' ? { width: `max(4px, calc(100% * ${used} - 25px))` } : undefined}>{kind === 'open' && <span className="used" style={{ width: `max(0px, calc((100% + 25px) * ${used} - 25px))` }} />}{kind === 'missed' && <I n="x" />}</span>}<Frame c={c} /></button>;
        })}</div></div>)}
      <div className="head-line" style={{ left: `calc(${left}px + (100% - ${left}px) * ${x(now) / 100})`, top: 22, bottom: 0 }}><b className="num">{clock(now)}</b></div></div></section>;
}
/** The scoreboard: views, money and where the posts are, counted up when they change. */
function Stats() {
  const { s: { world: w }, now } = useApp(), m = money(w, w.posts, now), live = w.posts.filter(p => p.status === 'posted'), sent = live.filter(p => p.submittedAt), views = live.reduce((t, p) => t + Math.max(p.crViews ?? 0, p.platformViews ?? 0), 0), review = w.clips.filter(c => L.boardColumn(c, w, now) === 'review').length;
  return <section className="sheet stats" aria-label="In short">
    <Stat label="Views" icon="eye" v={views} note={`on ${num(live.length)} live posts`} />
    <Stat label="Paid so far" icon="cash" v={m.paid} f={usd} tone={m.paid > 0 ? 'good won' : ''} note={`${usd(m.owed + m.review)} still possible`} />
    <Stat label="Approved" icon="check" v={sent.filter(p => p.review === 'approved').length} note={`of ${num(sent.length)} submitted`} />
    <Stat label="In review" icon="ask" v={sent.filter(p => p.review === 'pending').length} note="on Content Rewards" />
    <Stat label="Your review" icon="play" v={review} tone={review ? 'hot' : ''} note={review ? 'clips waiting for you' : 'nothing waiting'} />
  </section>;
}
function Todo({ a }: { a: L.Action }) {
  const { s: { world: w }, go, clip } = useApp(), { campOf } = useFind(), p = w.posts.find(x => x.id === a.postId), c = w.clips.find(x => x.id === a.clipId), ac = w.accounts.find(x => x.id === a.accountId), cp = w.campaigns.find(x => x.id === a.campaignId);
  const g = p && L.viewGap(p), n = c && a.kind === 'review' ? L.approvalBlockers(c, campOf(c)).length : 0;
  const title = { submit: `Submit the link for “${c?.title}”`, finish_tiktok: `Post the “${c?.title}” draft on TikTok`, post_yourself: `Post “${c?.title}” on ${ac && NAME[ac.platform]}`, retry: `“${c?.title}” didn't post`, pick_time: p?.dueAt ? `“${c?.title}” missed its time` : `Pick a time for “${c?.title}”`, reconnect: `Connect ${ac?.handle}`, review: `Review “${c?.title}”`, confirm_rules: `Confirm the rules for ${cp?.name}`, check_views: `Views don't match on “${c?.title}”` }[a.kind];
  return <li className="todo">{c ? <Frame c={c} size="s" /> : <span className="glyph"><I n={cp ? 'campaigns' : 'accounts'} /></span>}<div><h3>{title}</h3>
    <p className="row small quiet" style={{ marginTop: 3 }}>{ac && <><Plat a={ac} /><span>{ac.handle}</span></>}{p && a.kind !== 'check_views' && <PostState p={p} />}{a.kind === 'review' && <><span>{campOf(c!).name}</span>{n ? <Tag tone="soon" icon="ask">{n} to look at</Tag> : <Tag tone="good" icon="check">Passes every rule</Tag>}</>}{a.kind === 'confirm_rules' && 'Clips can\'t be approved until you do.'}{a.kind === 'reconnect' && 'You chose an official connection, but it isn\'t set up yet.'}{a.kind === 'check_views' && g && `Content Rewards counts ${g.pct}% fewer (${num(g.gap)} views)`}</p>
    <div className="acts">{p && a.kind !== 'check_views' ? <PostActions p={p} /> : a.kind === 'review' ? <Btn onClick={() => clip(c!.id)}>Review clip</Btn> : a.kind === 'check_views' ? <Btn onClick={() => clip(c!.id)}>Open clip</Btn> : <Btn onClick={() => go(a.kind === 'reconnect' ? 'accounts' : 'campaigns/' + cp!.id)}>{a.kind === 'reconnect' ? 'Open Settings' : 'Read the rules'}</Btn>}</div></div></li>;
}
export function Today() {
  const { s, now } = useApp(), { world: w, mac, box } = s, acts = L.nextActions(w, now), m = money(w, w.posts, now), where = box && L.pickRenderer({ box, mac }), step = nextStep(w), making = w.clips.filter(c => c.status === 'rendering');
  return <><header className="head row between"><Headline acts={acts} step={step?.title} /><HelpButton id="today" /></header><Help id="today" />
    {w.posts.length > 0 && <Stats />}{w.posts.some(p => p.postedAt) && <MoneyBoard />}{w.accounts.length > 0 && <Timeline />}
    <div className="split"><section className="sheet"><h2>Do next</h2><ul>{acts.length ? acts.map(a => <Todo key={`${a.kind}-${a.postId ?? ''}-${a.clipId ?? ''}-${a.accountId ?? ''}-${a.campaignId ?? ''}`} a={a} />) : <li className="stack tight" style={{ marginTop: 12 }}>{step ? <><h3>{step.title}</h3><p className="quiet">{step.text}</p><StepButton s={step} /></> : <p className="empty">Nothing needs you. Add a finished video on the Clips screen.</p>}</li>}</ul></section>
      <div className="stack"><section className="sheet stack"><h2>Money</h2><dl className="pairs"><dt>Paid so far</dt><dd className="num">{usd(m.paid)}</dd><dt>Approved, still to come</dt><dd className="num">{usd(m.owed)}</dd><dt>In review, if approved</dt><dd className="num">{usd(m.review)}</dd></dl></section>
        <section className="sheet stack"><h2>{box ? 'Rendering' : 'This Mac'}</h2>{making.length > 0 && <p>{making.map(c => `“${c.title}”`).join(', ')} rendering.</p>}<dl className="pairs">{where && box && <><dt>Next clip goes to</dt><dd>{{ box: 'box', mac: 'This Mac', wait: 'Waiting' }[where.where]}</dd><dt>box time left</dt><dd className="num">{Math.floor(box.credits / 200)} h</dd></>}<dt>Mac disk free</dt><dd className="num">{mac.freeGb} GB</dd><dt>Mac power</dt><dd>{mac.onBattery ? 'Battery' : 'Plugged in'}</dd></dl>{box && <p className="small quiet">box checked {new Date(box.at).toDateString() === new Date(now).toDateString() ? 'today at ' + clock(box.at) : new Date(box.at).toLocaleDateString('en-GB')}</p>}</section></div></div></>;
}
