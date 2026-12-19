import { createContext, useContext, useState, type ReactNode } from 'react';
import type * as L from '../../logic/logic.ts';
import { isDuplicate } from '../../logic/logic.ts';
import { Btn, useApp } from './parts.tsx';

// ---------- A short how-to on each screen. Shows until you close it, and comes back when you ask. ----------
const HELP: Record<string, { title: string; steps: [string, string][] }> = {
  today: { title: 'Your list for right now', steps: [['Start at the top', 'Do next puts whatever runs out first at the top.'], ['Watch the stripes', 'Each block is a post. Its striped tail is the time left to submit the link.'], ['Check the money', 'See what\'s paid, what\'s approved and what\'s still in review.']] },
  clips: { title: 'Every clip, from idea to payout', steps: [['Save the video', 'New videos in the campaign\'s folder show up in Your review by themselves.'], ['Approve it', 'Watch it, check the rules, then pick channels and a time. The rest is Claude\'s.'], ['Look for red', 'If Claude gets stuck, the clip comes back to Your review in red with what to fix.'], ['Open the chat', 'A clip shows the Claude chat it\'s in. Click it to go there.']] },
  calendar: { title: 'When each clip goes out', steps: [['Point at a post', 'You see the video, its caption and where it is. Click to open it.'], ['Drag to move it', 'To another day, or onto a free time. “Change time” takes any time you like.'], ['Claude posts it', 'Locking the screen is fine. Keep the lid open, the Mac plugged in, and Claude and Chrome open.']] },
  night: { title: 'A fixed posting grid, every night', steps: [['Set the slots once', 'Pick the channels, how many slots each, and when the first one is. Channels post a few minutes apart, one upload at a time.'], ['Approve into a slot', 'Approve a clip for the next night slot. The app picks the channel with the earliest free slot that doesn\'t have it.'], ['Claude does the rest', 'At each slot Claude posts it and submits the link. Keep the Mac on, plugged in, with the lid open.']] },
  campaigns: { title: 'What each campaign wants and pays', steps: [['Add a campaign', 'Paste its link and the whole brief.'], ['Get the rules in', 'Ask Claude to read the brief, or type the rules yourself.'], ['Confirm them', 'Every clip is checked against these rules. None can be approved until you confirm.'], ['Clear out old ones', 'Hide or delete a campaign at the bottom of its page. Hiding keeps everything.']] },
  channels: { title: 'How every channel is doing', steps: [['Look at the cards', 'Each one is a YouTube channel. Click it to see only its videos.'], ['Sort the videos', 'Newest, most views, or what grew most in 24 hours.'], ['Check when you want', 'It only checks when you press the button, or once when Claude posts a new batch. YouTube\'s public count can run a little behind Studio.']] },
  numbers: { title: 'Their count against yours', steps: [['Press Update views', 'YouTube\'s counts come in at once. Then Claude reads Content Rewards in your Chrome, a few minutes. TikTok\'s and Instagram\'s you type in the clip.'], ['Look for amber', 'It marks posts where the two counts are more than 10% apart.'], ['Payments come in too', 'Paid so far is read from Content Rewards. Add a payment in the clip only if it came another way.']] },
  analytics: { title: 'Show your analytics', steps: [['Check analytics', 'Campaigns look at your analytics while a video is pending, and some reject it until you show them. Claude reads the countries and traffic of every pending or rejected video in YouTube Studio, and its submission ID on Content Rewards.'], ['Record the good ones', 'One recording per video: YouTube Studio on the right channel, then every analytics page. Don\'t touch the Mac while it films. You can also add a file you made yourself.'], ['Send it yourself', 'The file has the submission ID in its name. Nothing is sent for you.'], ['The rest can wait', 'Videos that aren\'t good enough yet are checked again every day while the campaign is live.']] },
  accounts: { title: 'The channels you post to', steps: [['Add each channel', 'Just its name and campaigns. Never a password.'], ['Set its Chrome profile', 'So “Open YouTube” opens the window where that channel is signed in.'], ['Set up Content Rewards', 'Give its Chrome profile, link your channels there, and choose if Claude submits.']] },
  review: { title: 'Check it, then send it', steps: [['Watch it', 'Claude checked the rules while making it, and the app checked the caption. You only see a rule if one needs your eye.'], ['Pick channels and a time', 'Untick any channel that shouldn\'t get it.'], ['Approve', 'Claude posts only what you approved. The caption is locked after this.']] },
  posting: { title: 'Post it, then submit the link', steps: [['Give it a time', 'Claude posts it in your Chrome at that time.'], ['Or post it yourself', 'Paste the link and say when, so the countdown is right.'], ['Submit on Whop', 'Copy the link, add it to the campaign, then mark it submitted.']] },
};
const read = (): string[] => { try { return JSON.parse(localStorage.clipHelpSeen ?? '[]'); } catch { return []; } };
const H = createContext<{ seen: string[]; set: (id: string, seen: boolean) => void }>(null!);
export function HelpProvider({ children }: { children: ReactNode }) {
  const [seen, setSeen] = useState(read);
  const set = (id: string, on: boolean) => { const n = on ? [...new Set([...seen, id])] : seen.filter(x => x !== id); setSeen(n); try { localStorage.clipHelpSeen = JSON.stringify(n); } catch { /* private window */ } };
  return <H.Provider value={{ seen, set }}>{children}</H.Provider>;
}
export function HelpButton({ id }: { id: string }) { const h = useContext(H); return h.seen.includes(id) ? <Btn icon="ask" onClick={() => h.set(id, false)}>How this works</Btn> : null; }
export function Help({ id }: { id: string }) {
  const h = useContext(H), t = HELP[id]; if (h.seen.includes(id)) return null;
  return <section className="help" aria-label={`How this works: ${t.title}`}><div className="row between"><h2>{t.title}</h2><Btn icon="check" onClick={() => h.set(id, true)}>Got it</Btn></div><ol>{t.steps.map(([a, b]) => <li key={a}><b>{a}</b><span>{b}</span></li>)}</ol></section>;
}

// ---------- Where you are, worked out from what's really in the database ----------
export interface Step { title: string; text: string; done: boolean; button: string; to: string | number; say?: string }
export function firstRun(w: L.World): Step[] {
  const camp = w.campaigns.find(c => c.status === 'active') ?? w.campaigns[0], live = w.campaigns.some(c => c.status !== 'draft' && c.rules.length > 0 && c.rules.every(r => r.confirmed)), name = camp?.name;
  const clip = [...w.clips].reverse().find(c => c.status === 'review' && !isDuplicate(c, w)) ?? w.clips.find(c => w.posts.some(p => p.clipId === c.id && !p.submittedAt)) ?? w.clips.find(c => w.posts.some(p => p.clipId === c.id)), at = clip?.id ?? 'clips', some = (f: (p: L.Post) => unknown) => w.posts.some(p => f(p));
  return [
    { title: camp ? `Confirm the ${name} rules` : 'Add your first campaign', text: camp ? 'Read them against the brief, fix what\'s wrong, then confirm.' : 'Paste its link and brief, then add the rules.', done: live, button: camp ? 'Read the rules' : 'Add a campaign', to: camp ? `campaigns/${camp.id}` : 'campaigns' },
    { title: 'Add your channels', text: `The YouTube, TikTok and Instagram accounts you post ${name ? name + ' ' : ''}clips to.`, done: w.accounts.some(a => a.campaignIds.length), button: 'Add a channel', to: 'accounts' },
    { title: 'Bring in a finished video', text: `Pick one from the ${name ?? 'campaign'} folder, or ask Claude to make one.`, done: w.clips.some(c => c.hasFile) || w.posts.length > 0, button: 'Add a clip', to: 'clips/add', say: `Make one ${name ? name + ' ' : ''}clip and add it to Clip Ops` },
    { title: 'Approve it for your channels', text: 'Watch it, check the rules, then pick where and when it goes out.', done: w.posts.length > 0, button: 'Review the clip', to: at },
    { title: 'Give it a time', text: 'Claude posts it then. The 30-minute countdown starts at that moment.', done: some(p => p.postedAt || p.dueAt), button: 'Open your clips', to: 'clips' },
    { title: 'Submit the link on Whop', text: w.whop?.auto ? 'Claude does this right after posting. Or add it yourself and mark it submitted here.' : 'Add it to the right campaign, then mark it submitted here.', done: some(p => p.submittedAt), button: 'Open the clip', to: at },
    { title: 'Record its views', text: 'YouTube\'s come in by themselves. Type what the others show and what Content Rewards counted.', done: some(p => p.platformViews != null || p.crViews != null), button: 'Open the clip', to: at },
  ];
}
export const nextStep = (w: L.World) => firstRun(w).find(s => !s.done);
export function StepButton({ s }: { s: Step }) { const { go, clip } = useApp(); return <Btn main onClick={() => typeof s.to === 'number' ? clip(s.to) : go(s.to)}>{s.button}</Btn>; }
