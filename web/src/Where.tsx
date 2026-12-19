import * as L from '../../logic/logic.ts';
import { Btn, I, NAME, clock, onDay, useApp, useFind, usd } from './parts.tsx';

/** The six stages, in order, and whose turn it is in each. */
export const STAGES: [L.Column, string, string][] = [
  ['making', 'Making', 'Claude is making it'], ['review', 'Your review', 'You check it, pick where and when, and approve'], ['posting', 'Uploading', 'Claude posts it at your time'],
  ['posted', 'Posted', 'Public, but its link still has to be submitted'], ['submitted', 'Submitted', 'The link is in. Now it needs views'], ['printing', 'Printing', 'Past the minimum views. Red ones are rejected until their analytics are shown'],
];
export interface Spot { who: 'Claude' | 'You' | null; text: string; tone: '' | 'soon' | 'urgent'; chat: 'chat' | 'post-chat' | null; chatId: number }
const ago = (t: number, now: number) => { const m = Math.floor((now - t) / L.MIN); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`; };

/** Where a clip is right now, in one line, and who has it. */
export function useWhere() {
  const { s: { world: w }, now } = useApp(), { campOf, accOf } = useFind();
  return (c: L.Clip): Spot => {
    const k = L.boardColumn(c, w, now), camp = campOf(c), ps = w.posts.filter(p => p.clipId === c.id), made = c.chatId ? 'chat' as const : null, place = L.submitPlace(camp);
    const at = (who: Spot['who'], text: string, tone: Spot['tone'] = '', p?: L.Post): Spot => ({ who, text, tone, ...(p ? { chat: p.chatId ? 'post-chat' as const : null, chatId: p.id } : { chat: made, chatId: c.id }) });
    if (k === 'making') return c.status === 'idea' ? at(null, 'An idea. Nobody has started it.') : at('Claude', `${c.doing ?? (c.status === 'rendering' ? 'Rendering' : 'Editing')}${c.doingAt ? `, ${ago(c.doingAt, now)}` : ''}`);
    if (k === 'review') { const need = L.needsYou(c, w, now)[0], n = L.approvalBlockers(c, camp).length; return need ? at('You', need.note, need.tone, need.post?.chatId ? need.post : undefined) : n ? at('You', `${n} thing${n > 1 ? 's' : ''} to check`, 'soon') : at('You', 'Passes the rules. Pick where and when.'); }
    if (k === 'posting') {
      const p = ps.find(p => p.status === 'posting') ?? ps.filter(p => p.status !== 'posted' && !L.liveCopy(c, p.accountId, w)).sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0))[0]; if (!p) return at(null, 'Already on the channel');
      const a = accOf(p), when = p.dueAt ? `${onDay(p.dueAt, now)} at ${clock(p.dueAt)}` : '';
      if (p.status === 'posting') return at('Claude', `Uploading to ${NAME[a.platform]} now${p.dueAt && p.dueAt > now ? `, public at ${clock(p.dueAt)}` : ''}`, '', p);
      if (p.status === 'draft_sent') return at('You', 'Post the draft on your phone', 'soon');
      if (p.route === 'manual') return L.timing(p, now) === 'wait' ? at('You', `Post it to ${NAME[a.platform]} ${when}`) : at('You', `Post it to ${NAME[a.platform]}`, 'soon');
      return L.timing(p, now) === 'wait' ? at('Claude', `Goes out ${when}`) : at('Claude', `Up next, set for ${clock(p.dueAt!)}`);
    }
    if (k === 'posted') {
      const p = ps.filter(p => !p.submittedAt && L.submitWindow(p, camp, now)?.tone !== 'missed').sort((a, b) => a.postedAt! - b.postedAt!)[0], win = p && L.submitWindow(p, camp, now); if (!p || !win) return at(null, 'Public');
      const why = p.failNote ?? L.submitBlocker(accOf(p), camp, w), tone = win.tone === 'urgent' ? 'urgent' : win.tone === 'soon' ? 'soon' : '';
      return why ? at('You', `${why} ${win.minutesLeft} min left to submit.`, 'urgent', p) : at('Claude', `Submits it on ${place}, ${win.minutesLeft} min left`, tone as Spot['tone'], p);
    }
    if (k === 'submitted') { const sent = ps.filter(p => p.submittedAt), p = sent.at(-1)!, bad = sent.find(p => p.review === 'rejected'); return bad ? at(null, `${place} rejected it${bad.reviewNote ? `: ${bad.reviewNote}` : ''}`, 'urgent') : at(null, `${p.review === 'approved' ? `Approved on ${place}` : `In review on ${place}`}, sent ${onDay(p.submittedAt!, now)} at ${clock(p.submittedAt!)}`); }
    if (k === 'printing' && ps.some(p => L.heldForProof(p, camp, now))) {
      const p = ps.find(p => L.heldForProof(p, camp, now))!, a = L.proofOf(p, w);
      return at(null, a?.sentAt ? 'Its analytics are sent. Waiting for their answer' : a?.recording ? 'Its recording is ready to send' : 'Waiting for its analytics recording');
    }
    if (k === 'printing') return at(null, `${usd(ps.reduce((t, p) => t + (L.expectedNet(p, camp) ?? 0), 0))} expected`);
    return at(null, k === 'duplicate' ? `Already on ${w.accounts.filter(a => L.liveCopy(c, a.id, w)).map(a => `${NAME[a.platform]} ${a.handle}`).join(', ')}` : c.status === 'rejected' ? 'Dropped' : ps.some(p => p.review === 'deleted') ? `Deleted from ${place}` : 'Finished');
  };
}
export const WhereLine = ({ at }: { at: Spot }) => <span className={`where ${at.tone}`}>{at.tone === 'urgent' && <I n="warn" />}<span>{at.who && <b>{at.who}</b>}{at.text}</span></span>;

/** Opens the Claude chat that has this clip, in the desktop app. */
export function ChatButton({ c, at, link }: { c: L.Clip; at?: Spot; link?: boolean }) {
  const { open } = useApp(), post = at?.chat === 'post-chat'; if (!post && !c.chatId) return null;
  const name = post ? 'Open the posting chat' : c.chatTitle ?? 'Open its Claude chat', go = () => open(post ? 'post-chat' : 'chat', post ? at!.chatId : c.id);
  return link ? <button className="chat small" title="Open this chat in Claude" onClick={go}><I n="chat" /><span>{name}</span></button> : <Btn icon="chat" title="Open this chat in Claude" onClick={go}>{name}</Btn>;
}
/** The whole way, with this clip's place on it. */
export function Stages({ c }: { c: L.Clip }) {
  const { s: { world: w }, now } = useApp(), k = L.boardColumn(c, w, now), i = STAGES.findIndex(x => x[0] === k), at = useWhere()(c);
  return <div className="spot">{i >= 0 && <ol className="stages">{STAGES.map(([id, t], n) => <li key={id} className={n < i ? 'past' : n === i ? `here ${at.tone}` : ''} aria-current={n === i ? 'step' : undefined}>{t}</li>)}</ol>}<div className="row between"><WhereLine at={at} /><ChatButton c={c} at={at} /></div></div>;
}
