// Records the screen for one post's analytics at a time, and puts the right Chrome window in front.
// macOS asks once for Screen Recording (and once to control Chrome). Only the user can allow that.
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync, statfsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { Refused } from './store.ts';

const run = promisify(execFile), MAX_S = 360, MIN_S = 30;
const jxa = async (code: string, ...args: string[]) => (await run('osascript', ['-l', 'JavaScript', '-e', code, ...args], { timeout: 20_000 })).stdout.trim();
const SCREEN = `ObjC.import('CoreGraphics'); ObjC.bindFunction('CGPreflightScreenCaptureAccess', ['bool', []]); ObjC.bindFunction('CGRequestScreenCaptureAccess', ['bool', []]);`;
// Finds the tab by its address, shows it, and lets its window fill the screen. Answers with the window's old size, to put it back later.
const FRONT = `function run([want]) { ObjC.import('AppKit'); const app = Application('Google Chrome');
  for (const w of app.windows()) { const i = w.tabs.url().findIndex(u => (u || '').includes(want)); if (i < 0) continue;
    const id = w.id(), was = w.bounds(), s = $.NSScreen.screens.objectAtIndex(0), f = s.visibleFrame, h = s.frame.size.height;
    const odd = w.tabs.url().filter(u => !/^(chrome:\\/\\/new|about:blank|https:\\/\\/studio\\.youtube\\.com\\/)/.test(u || '')).length; if (odd) return JSON.stringify({ odd });
    w.activeTabIndex = i + 1; w.index = 1; app.activate(); w.bounds = { x: f.origin.x, y: h - f.origin.y - f.size.height, width: f.size.width, height: f.size.height }; return JSON.stringify({ id, was }); }
  return 'null'; }`;
// Closes the filmed window, but only while it still holds nothing except Studio and empty tabs.
const CLOSE = `function run([id]) { for (const w of Application('Google Chrome').windows()) if (String(w.id()) === id && w.tabs.url().every(u => /^(chrome:\\/\\/new|about:blank|https:\\/\\/studio\\.youtube\\.com\\/)/.test(u || ''))) { w.close(); return; } }`;
const BACK = `function run([id, was]) { for (const w of Application('Google Chrome').windows()) if (String(w.id()) === id) w.bounds = JSON.parse(was); }`;

export class Recorder {
  dir: string; now: { postId: number; child: ChildProcess; startedAt: number; done: Promise<void>; said: string } | null = null;
  private was = new Map<string, unknown>(); private asked: { at: number; ok: boolean } | null = null;
  constructor(data: string) { this.dir = join(data, 'recordings'); }
  private take = (postId: number) => join(this.dir, `${postId}.mp4`);

  /** Did the user allow screen recording? Looked up at most every 15 seconds, and every 10 minutes once it's allowed. */
  async allowed(fresh = false) { if (fresh || !this.asked || Date.now() - this.asked.at > (this.asked.ok ? 600_000 : 15_000)) this.asked = { at: Date.now(), ok: await jxa(`${SCREEN} $.CGPreflightScreenCaptureAccess()`).then(r => r === 'true', () => false) }; return this.asked.ok; }
  /** Makes macOS ask, and opens the right page of System Settings. The user flips the switch. */
  async ask() {
    await jxa(`${SCREEN} $.CGRequestScreenCaptureAccess()`).catch(() => {}); run('osascript', ['-l', 'JavaScript', '-e', `Application('Google Chrome').windows.length`], { timeout: 60_000 }).catch(() => {});
    if (!await this.allowed(true)) await run('open', ['x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture']);
  }
  async front(want: string) {
    const got = JSON.parse(await jxa(FRONT, want).catch(() => { throw new Refused('Clip Ops may not control Chrome. Allow it in System Settings, Privacy & Security, Automation.'); }));
    if (!got) throw new Refused('That channel\'s Studio isn\'t open in any Chrome window. Open it first.'); if (got.odd) throw new Refused(`That window has ${got.odd} other ${got.odd === 1 ? 'tab' : 'tabs'} open, which would be filmed too. The user has to close them first.`); if (!this.was.has(String(got.id))) this.was.set(String(got.id), got.was);
  }
  private async putBack() { for (const [id, b] of this.was) await jxa(BACK, id, JSON.stringify(b)).catch(() => {}); }

  async start(postId: number) {
    if (this.now) throw new Refused('A recording is already running. One at a time.');
    if (!await this.allowed(true)) throw new Refused('macOS doesn\'t allow screen recording yet. The user has to press "Allow recording" on the Analytics screen.');
    mkdirSync(this.dir, { recursive: true }); const d = statfsSync(this.dir); if (d.bavail * d.bsize < 1.5e9) throw new Refused('Less than 1.5 GB is free on this Mac, so nothing is recorded.');
    const child = spawn('/usr/bin/nice', ['-n', '5', 'ffmpeg', '-v', 'error', '-y', '-f', 'avfoundation', '-framerate', '30', '-capture_cursor', '1', '-pixel_format', 'nv12', '-i', 'Capture screen 0:none', '-t', String(MAX_S), '-vf', 'scale=1920:-2', '-c:v', 'h264_videotoolbox', '-b:v', '4M', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', this.take(postId)], { stdio: ['pipe', 'ignore', 'pipe'] });
    const me = this.now = { postId, child, startedAt: Date.now(), said: '', done: Promise.resolve() }; child.stderr!.on('data', b => { me.said = (me.said + b).slice(-400); });
    me.done = new Promise(r => { child.on('exit', () => r()); child.on('error', e => { me.said = String(e); r(); }); });
    await Promise.race([me.done, new Promise(r => setTimeout(r, 2500))]);
    if (child.exitCode !== null) { this.now = null; throw new Refused(`The recording didn't start. ${me.said.trim().split('\n').at(-1) ?? ''}`); }
  }
  /** Ends the recording and makes one picture with 12 moments of it, so it can be checked before it's kept. */
  async stop(postId: number) {
    const me = this.now; if (!me || me.postId !== postId) throw new Refused('No recording of this post is running.');
    try { me.child.stdin!.write('q'); } catch { /* it already ended */ } const t = setTimeout(() => me.child.kill('SIGINT'), 8000); await me.done; clearTimeout(t); this.now = null; await this.putBack();
    const file = this.take(postId), seconds = Number((await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).catch(() => ({ stdout: '' }))).stdout) || 0;
    if (seconds < MIN_S) throw new Refused(`The recording is only ${Math.round(seconds)} seconds long, so it can't show everything. Record it again.`);
    const sheet = join(this.dir, `${postId}.jpg`); await run('nice', ['-n', '15', 'ffmpeg', '-v', 'error', '-y', '-threads', '2', '-i', file, '-vf', `fps=12/${seconds.toFixed(2)},scale=640:-2,tile=3x4`, '-frames:v', '1', sheet], { timeout: 120_000 });
    return { file, seconds: Math.round(seconds), mb: Math.round(statSync(file).size / 1e5) / 10, sheet };
  }
  /** Moves a checked take to its own name in the campaign folder. */
  keep(postId: number, to: string) {
    if (this.now?.postId === postId) throw new Refused('Stop the recording first.'); const take = this.take(postId); if (!existsSync(take)) throw new Refused('There is no recording of this post to keep.');
    mkdirSync(dirname(to), { recursive: true }); copyFileSync(take, to); if (statSync(to).size !== statSync(take).size) throw new Refused('The recording could not be saved.'); rmSync(take); return to;
  }
  /** The run ended: stop a recording that's still going, put the window back, or close it if it was opened only for this. */
  async drop(close = false) { const me = this.now; if (me) { me.child.kill('SIGINT'); await me.done; this.now = null; } await this.putBack(); if (close) for (const id of this.was.keys()) await jxa(CLOSE, id).catch(() => {}); this.was.clear(); }
}
