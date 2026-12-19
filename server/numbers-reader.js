// Runs in the Content Rewards submissions page (an "Update views" run pastes it there). It only reads.
// The app fills in IDS: the videos it wants. The page keeps only the cards near the screen, so it scrolls slowly through each tab.
window.clipOps = { done: false, tab: '', got: {}, tabs: {} };
(async () => {
  const me = window.clipOps, want = new Set(IDS), wait = ms => new Promise(r => setTimeout(r, ms));
  const money = () => [...document.querySelectorAll('[role=dialog]')].find(e => /^\s*Payout details/.test(e.innerText || ''));
  /** What this clip has been paid so far, from its "Payout details" window. "-" when it can't be read. */
  const received = async button => {
    button.click(); let m = null; for (let k = 0; k < 40 && !m; k++) { await wait(100); m = /\$([\d.,]+)\s*Received/.exec(money()?.innerText ?? ''); }
    for (let k = 0; k < 30 && money(); k++) { if (k % 10 === 0) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(100); }
    return m ? m[1].replace(/,/g, '') : '-';
  };
  const details = el => [...el.querySelectorAll('button,a')].filter(x => x.innerText.trim() === 'View details');
  for (const [tab, code] of [['Approved', 'A'], ['Pending', 'P'], ['Rejected', 'R'], ['Deleted', 'D']]) {
    if (Object.keys(me.got).length === want.size) break;
    const b = [...document.querySelectorAll('button')].find(x => new RegExp('^' + tab + '\\s*[\\d,]+$').test(x.innerText.trim())); if (!b) { me.error = 'No tab named ' + tab; break; }
    me.tab = tab; b.click(); await wait(2500);
    const grab = async () => { for (const v of details(document)) {
      let c = v; while (c.parentElement && details(c.parentElement).length === 1) c = c.parentElement; // the whole card, never its neighbour's
      const ids = new Set([...c.querySelectorAll('a[href]')].map(a => (/(?:shorts\/|[?&]v=|youtu\.be\/)([\w-]{11})/.exec(a.href) || [])[1]).filter(Boolean)); if (ids.size !== 1) continue;
      const id = [...ids][0], n = /([\d.,]+[KM]?) views?\b/.exec(c.innerText); if (!want.has(id) || me.got[id]) continue;
      const views = n ? n[1].replace(/,/g, '') : '-'; me.got[id] = { code, views, paid: code === 'A' ? await received(v) : null };
    } };
    const box = [...document.querySelectorAll('div,main')].find(e => e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY));
    if (box) { box.scrollTop = 0; await wait(600); }
    for (let i = 0, still = 0; box && i < 600 && still < 5; i++) { await grab(); if (Object.keys(me.got).length === want.size) break; const at = box.scrollTop; box.scrollTop = at + box.clientHeight * 0.6; await wait(350); if (box.scrollTop === at) { still++; await wait(900); } else still = 0; }
    await grab(); me.tabs[tab] = b.innerText.replace(/\D+/g, '');
  }
  me.done = true;
})().catch(e => { window.clipOps.error = String(e); window.clipOps.done = true; });
/** Waits up to 35 seconds, then gives the list, or says it's still reading. */
window.clipOpsResult = async () => {
  const me = window.clipOps; for (let i = 0; i < 35 && !me.done; i++) await new Promise(r => setTimeout(r, 1000));
  if (!me.done) return `Still reading ${me.tab}: ${Object.keys(me.got).length} found. Ask again.`;
  const all = Object.entries(me.got).map(([id, x]) => `${x.code}:${id}:${x.views}${x.paid == null ? '' : ':' + x.paid}`), out = []; for (let i = 0; i < all.length; i += 30) out.push(all.slice(i, i + 30).join(' '));
  return { error: me.error, found: all.length, list: out };
};
'started';
