import { useState } from 'react';
import * as L from '../../logic/logic.ts';
import { Btn, Field, Frame, I, Tag, clock, num, onDay, useApp, useCopy, useFind } from './parts.tsx';
import { Help, HelpButton } from './Guide.tsx';

const pct = (v: number | null) => (v === null ? '–' : `${v}%`);
const SAY: Record<L.ProofState, [string, string, string]> = { new: ['Not checked yet', '', 'ask'], waiting: ['YouTube has no countries yet', 'soon', 'today'], low: ['Not enough tier 1 yet', 'soon', 'today'], ready: ['Ready to record', 'good', 'check'], recorded: ['Recorded', 'good', 'check'], sent: ['Sent', '', 'check'] };
const busy = (r: { endedAt: number | null } | null) => r?.endedAt === null;

/** Changes when an audience is good enough. */
function Rule({ done }: { done: () => void }) {
  const { s: { proof: { rule } }, act } = useApp(), [min, setMin] = useState(String(rule.minPct)), [list, setList] = useState(rule.tier1.join(', '));
  return <form className="sheet stack" onSubmit={e => { e.preventDefault(); act('analytics.rule', { minPct: +min, tier1: list }, 'Saved').then(r => r && done()); }}><h2>When a video is good enough</h2>
    <div className="nums"><Field label="Views from tier 1 countries, at least (%)"><input className="field num" type="number" min={1} max={100} value={min} onChange={e => setMin(e.target.value)} /></Field></div>
    <Field label="Tier 1 countries, with a comma between them"><input className="field" value={list} onChange={e => setList(e.target.value)} /></Field>
    <div className="row"><button className="btn main">Save</button><Btn onClick={done}>Cancel</Btn></div></form>;
}
function Row({ p }: { p: L.Post }) {
  const { s: { world: w, proof: x }, now, act, clip, proof, addRecording } = useApp(), [adding, setAdding] = useState(false), { clipOf, accOf } = useFind(), copy = useCopy(), c = clipOf(p), a = L.proofOf(p, w), k = L.proofState(p, w, x.rule)!, t = L.tier1Pct(a, x.rule), us = L.usPct(a), [say, tone, icon] = SAY[k], open = L.proofOpen(p, w);
  const stop = busy(x.check) || busy(x.record), filming = x.recording === p.id && busy(x.record), code = c.title.split(' - ')[0], daily = open && (k === 'low' || k === 'waiting');
  return <li className="prow"><button className="prow-clip" onClick={() => clip(c.id)}><Frame c={c} /><span><b>{c.title}</b><span className="small quiet">{accOf(p).handle} · {L.rejectedForProof(p) ? 'Rejected until you show it' : 'Pending'}</span></span></button>
    <div className="prow-nums"><div className="prow-t1"><span className="row between small"><span>Tier 1 views</span><b className="num">{pct(t)}</b></span><span className="meter" role="img" aria-label={t === null ? 'No countries yet' : `${t}% of the views are from tier 1 countries. It needs ${x.rule.minPct}%.`}><i style={{ width: `${Math.min(100, t ?? 0)}%` }} className={t !== null && t >= x.rule.minPct ? 'ok' : ''} /><em style={{ left: `${x.rule.minPct}%` }} /></span></div>
      <span className="small quiet">US alone <b className="num">{pct(us)}</b></span><span className="small quiet">Shorts feed <b className="num">{pct(a?.shortsPct ?? null)}</b></span><span className="small quiet">Views <b className="num">{num(a?.views)}</b></span></div>
    <div className="prow-end"><Tag tone={filming ? 'soon' : tone} icon={filming ? 'play' : icon}>{filming ? 'Recording now' : x.queue.includes(p.id) ? 'Next to record' : say}</Tag>
      {a?.submissionId && <button className="link small num" title="Copy the submission id" onClick={() => copy(a.submissionId!, 'Submission id copied')}><I n="copy" />{a.submissionId}</button>}
      <span className="small quiet">{!open ? 'The campaign is over' : a?.checkedAt ? `Checked ${onDay(a.checkedAt, now)}, ${clock(a.checkedAt)}${daily ? '. Claude looks again every day' : ''}` : 'Press Check analytics'}</span>
      {k === 'ready' && us !== null && us < x.rule.minPct && <span className="where soon"><I n="warn" /><span>US alone is under {x.rule.minPct}%</span></span>}
      <div className="row">{open && ['new', 'waiting', 'low'].includes(k) && <Btn main={k === 'new'} icon="refresh" disabled={stop} onClick={() => proof('check', p.id, 'Claude is reading its analytics')}>Check analytics</Btn>}
        {open && k === 'ready' && <Btn main icon="play" disabled={stop || !x.allowed} onClick={() => proof('record', p.id, 'Claude starts recording in a moment. Leave the Mac alone until it\'s done.')}>Record</Btn>}
        {open && k === 'ready' && !filming && <label className={`btn filepick ${adding ? 'off' : ''}`}><I n="plus" />{adding ? 'Adding' : 'Add a file'}<input type="file" accept="video/mp4,video/quicktime,.mp4,.mov,.m4v" disabled={adding} onChange={async e => { const t = e.target, f = t.files?.[0]; if (!f) return; setAdding(true); await addRecording(p.id, f); t.value = ''; setAdding(false); }} /></label>}
        {(k === 'recorded' || k === 'sent') && <Btn icon="folder" onClick={() => proof('show', p.id)}>Show recording</Btn>}
        {k === 'recorded' && <><Btn icon="copy" onClick={() => copy(`Hi, here is the screen recording of my analytics for ${code}. Submission ID: ${a!.submissionId}`, 'Message copied')}>Copy message</Btn><Btn onClick={() => act('analytics.sent', { id: p.id }, 'Marked as sent')}>I sent it</Btn></>}
        {(k === 'recorded' || k === 'sent') && <Btn onClick={() => act('analytics.again', { id: p.id }, 'Ready to record again. The old file is still in its folder.')}>Record again</Btn>}</div></div></li>;
}
/** Posts rejected until their analytics are shown: read them, record the good ones, keep looking at the rest. */
export function Analytics() {
  const { s: { world: w, proof: x }, proof } = useApp(), [edit, setEdit] = useState(false), all = w.posts.filter(p => L.wantsProof(p)), by = (...ks: L.ProofState[]) => all.filter(p => ks.includes(L.proofState(p, w, x.rule)!)), live = (ps: L.Post[]) => ps.filter(p => L.proofOpen(p, w));
  const ready = live(by('ready')), todo = live(by('new')), later = live(by('waiting', 'low')), made = by('recorded'), sent = by('sent'), over = by('new', 'waiting', 'low', 'ready').filter(p => !L.proofOpen(p, w)), reading = busy(x.check), filming = busy(x.record), n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const title = filming ? 'Recording. Leave the Mac alone for a moment.' : reading ? 'Claude is reading the analytics.' : ready.length ? `${n(ready.length, 'video is', 'videos are')} ready to record.` : todo.length ? `${n(todo.length, 'video needs its', 'videos need their')} analytics checked.` : made.length ? `${n(made.length, 'recording is', 'recordings are')} ready to send.` : later.length ? `${n(later.length, 'video isn\'t', 'videos aren\'t')} good enough yet.` : 'No video is waiting for its analytics.';
  const part = (h: string, ps: L.Post[], note?: string) => ps.length > 0 && <section className="sheet stack"><div><h2>{h} <span className="num quiet">{ps.length}</span></h2>{note && <p className="small quiet">{note}</p>}</div><ul className="prows">{ps.map(p => <Row key={p.id} p={p} />)}</ul></section>;
  return <><header className="head row between"><div><h1>{title}</h1><p className="quiet">Good enough means {x.rule.minPct}% or more of the views from {x.rule.tier1.join(', ')}.</p></div>
    <div className="row"><HelpButton id="analytics" /><Btn icon="settings" onClick={() => setEdit(!edit)}>Change the rule</Btn>{ready.length > 1 && <Btn icon="play" disabled={reading || filming || !x.allowed} onClick={() => proof('record', undefined, 'Claude records them one by one. Leave the Mac alone until it\'s done.')}>Record all {ready.length}</Btn>}<Btn main icon="refresh" disabled={reading || filming} onClick={() => proof('check', undefined, 'Claude is reading the analytics of every pending or rejected video')}>{reading ? 'Checking' : 'Check analytics'}</Btn></div></header><Help id="analytics" />
    {edit && <Rule done={() => setEdit(false)} />}
    {!reading && x.check?.error && <p className="state urgent" role="alert"><I n="warn" />The check didn't finish. {x.check.error}</p>}{!reading && x.check?.note && <p className="state soon" role="status"><I n="warn" />{x.check.note}</p>}
    {!filming && x.record?.error && <p className="state urgent" role="alert"><I n="warn" />The recording didn't work. {x.record.error}</p>}
    {filming && x.queue.length > 0 && <p className="state" role="status"><I n="play" />{n(x.queue.length, 'more video', 'more videos')} after this one. <button className="link" onClick={() => proof('cancel', undefined, 'It stops after this one')}>Stop after this one</button></p>}
    {x.allowed === false && <section className="sheet row between"><div><h2>macOS has to allow the recording once</h2><p className="quiet">Press the button, turn the switch on for the program it names, and come back.</p></div><Btn main onClick={() => proof('allow')}>Allow recording</Btn></section>}
    {part('Ready to record', ready, 'Turn on Do Not Disturb first, so no message is filmed. Made one yourself, on the phone or here? Press Add a file.')}{part('Ready to send', made, 'Send each one in the Whop support chat, then press I sent it.')}{part('Not checked yet', todo)}{part('Checked again every day', later, 'A new video shows no countries for about two days. Claude looks again each day while the campaign is live.')}{part('Sent', sent, 'They leave this list when the post is approved or rejected for good.')}{part('Campaign is over', over)}
    {!all.length && <p className="empty">Every submitted video that's still pending lands here, and every one rejected until you show its analytics. Press Check analytics to read them.</p>}</>;
}
