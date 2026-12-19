import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { nextActions } from '../../logic/logic.ts';
import { C, I, type Ctx, type State } from './parts.tsx';
import { Today } from './Today.tsx';
import { ClipDialog, Clips } from './Clips.tsx';
import { Night } from './Night.tsx';
import { HelpProvider } from './Guide.tsx';
import { Analytics } from './Analytics.tsx';
import { Campaigns, Numbers } from './Screens.tsx';
import { Settings, useTheme } from './Settings.tsx';

const NAV = { today: 'Today', clips: 'Clips', night: 'Schedule', campaigns: 'Campaigns', numbers: 'Numbers', analytics: 'Analytics', settings: 'Settings' };
const GROUPS: [string, (keyof typeof NAV)[]][] = [['Work', ['today', 'clips', 'night']], ['Results', ['numbers', 'analytics']], ['Setup', ['campaigns', 'settings']]];
const LOGO = <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><rect x="4" y="3" width="7" height="18" rx="1.6" /><path d="M13.5 7.5v9l6-4.5-6-4.5Z" /></svg>;
/** Takes hidden campaigns off every screen, with their clips, posts and views. `hidden` keeps the full picture for the Campaigns screen. */
function visible(j: State): State {
  const w = j.world, off = new Set(w.campaigns.filter(c => c.hidden).map(c => c.id)); if (!off.size) return { ...j, hidden: w };
  const clips = w.clips.filter(c => !off.has(c.campaignId)), ids = new Set(clips.map(c => c.id)), posts = w.posts.filter(p => ids.has(p.clipId)), kept = new Set(posts.map(p => p.id));
  return { ...j, hidden: w, world: { ...w, campaigns: w.campaigns.filter(c => !c.hidden), clips, posts }, snapshots: j.snapshots.filter(x => kept.has(x.postId)) };
}
export function App() {
  const [th, setTheme] = useTheme(), dark = th === 'dark', [s, setS] = useState<State | null>(null), [down, setDown] = useState(false), [now, setNow] = useState(Date.now()), [hash, setHash] = useState(location.hash.slice(1)), [clip, setClip] = useState<number | null>(null), [msg, setMsg] = useState(''), timer = useRef(0), seq = useRef(0), built = useRef<string | undefined>(undefined);
  const toast = useCallback((m: string) => { setMsg(m); clearTimeout(timer.current); timer.current = window.setTimeout(() => setMsg(''), 4500); }, []);
  useEffect(() => {
    // Ask often, so anything Claude does from the command line shows up here by itself.
    const load = async () => { const n = ++seq.current; try { const r = await fetch('/api/state'); if (!r.ok) throw 0; const j = await r.json(); if (j.build && built.current === undefined) built.current = j.build; if (j.build && j.build !== built.current && !document.activeElement?.matches('input,textarea,select')) return location.reload(); if (n === seq.current) { setHash(h => h || 'today'); setS(visible(j)); setDown(false); } } catch { if (n === seq.current) setDown(true); } setNow(Date.now()); };
    load(); const t = setInterval(load, 5000), h = () => { setHash(location.hash.slice(1) || 'today'); scrollTo(0, 0); }; addEventListener('hashchange', h); return () => { clearInterval(t); removeEventListener('hashchange', h); };
  }, []);
  const send = async (path: string, body: object | File, done?: string) => {
    try { const f = body instanceof File, r = await fetch('/api/' + path, { method: 'POST', headers: { 'content-type': f ? 'application/octet-stream' : 'application/json' }, body: f ? body : JSON.stringify(body) }), j = await r.json(); if (!r.ok) { toast(j.error); return null; } seq.current++; setS(visible(j.state)); setNow(Date.now()); if (done) toast(done); return j.result; }
    catch { setDown(true); toast('Clip Ops isn\'t running, so that wasn\'t saved.'); return null; }
  };
  if (!s) return <main style={{ padding: 40 }}>{down ? <><h1>Clip Ops isn't running</h1><p>Start it with “npm start” in its folder. This page will connect by itself.</p></> : 'Loading'}</main>;
  const ctx: Ctx = { s, now, toast, clip: setClip, act: (action, data = {}, done) => send('act', { action, data }, done), open: (what, id) => { send('open', { what, id }); }, go: h => { location.hash = h; }, refresh: () => send('refresh', {}), numbers: () => send('numbers', {}), proof: (what, id, done) => send('proof', { do: what, id }, done), addRecording: (id, file) => send(`recording/${id}?name=${encodeURIComponent(file.name)}`, file, 'Recording added') };
  const [screen, arg] = hash.split('/'), urgent = nextActions(s.world, now).filter(a => ['submit', 'finish_tiktok', 'post_yourself', 'pick_time', 'retry'].includes(a.kind)).length;
  return <C.Provider value={ctx}><HelpProvider><div className="shell"><nav className="nav" aria-label="Main"><div className="brand"><span className="logo">{LOGO}</span><span>Clip<em>Ops</em></span></div><button className="new" onClick={() => ctx.go('clips/add')}><I n="plus" />Add a clip</button>
      {GROUPS.map(([g, ks]) => <Fragment key={g}><div className="grp">{g}</div>{ks.map(k => <button key={k} aria-current={screen === k || (k === 'settings' && screen === 'accounts') ? 'page' : undefined} onClick={() => ctx.go(k)}><I n={k} />{NAV[k]}{k === 'today' && urgent > 0 && <span className="count num">{urgent}</span>}</button>)}</Fragment>)}
      <div className="foot small quiet"><a className="aside" href="/bloxclips" target="_blank" rel="noreferrer"><I n="arrowup" />BloxClips tracker</a><span className={`live ${down ? 'off' : ''}`}><i />{down ? 'Not running' : 'Live, updates by itself'}</span><button onClick={() => setTheme(dark ? 'light' : 'dark')}><I n={dark ? 'sun' : 'moon'} />{dark ? 'Light mode' : 'Dark mode'}</button></div></nav>
    <main>{down && <p className="state urgent" role="alert" style={{ marginBottom: 16 }}><I n="warn" />Clip Ops stopped. Changes won't be saved until it's running again.</p>}{screen === 'clips' ? <Clips key={arg ?? ''} add={arg === 'add'} /> : screen === 'night' ? <Night /> : screen === 'campaigns' ? <Campaigns id={Number(arg)} /> : screen === 'numbers' ? <Numbers /> : screen === 'analytics' ? <Analytics /> : screen === 'settings' ? <Settings section={arg} /> : screen === 'accounts' ? <Settings section="accounts" /> : <Today />}</main></div>
    <ClipDialog id={clip} /><div className="toast" role="status" popover="manual" ref={e => { if (e) { try { e.hidePopover(); if (msg) e.showPopover(); } catch { /* already in that state */ } } }}>{msg}</div></HelpProvider></C.Provider>;
}
