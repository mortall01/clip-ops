// Runs in BloxClips' radar page (toolbox.bloxclips.com/radar), where the user is signed in. It only reads.
// Paste it whole into the javascript tool. It works in the background for about two minutes (window.radarRead says how far it is), then moves the tab to the tracker.
// It takes the ForgeGUI videos, their lengths, first-frame fingerprints and small previews of the most-viewed ones, then opens the BloxClips tracker with them in the address (after the #), so the list reaches Clip Ops without being typed over.
window.radarRead = { busy: true };
(async () => {
  const j = await fetch('/api/radar', { credentials: 'include' }).then(r => r.ok ? r.json() : Promise.reject(new Error('The radar answered ' + r.status + '. Is the user signed in?')));
  const f = (j.videos || []).filter(v => v.company === 'ForgeGUI');
  if (!f.length) throw new Error('The radar has no ForgeGUI videos.');
  const thumbs = {}; window.radarRead = { busy: 'previews' };
  for (const v of [...f].sort((a, b) => b.views - a.views).slice(0, THUMBS)) {
    try {
      const b = await fetch('/clips/' + encodeURIComponent(v.id) + '.jpg', { credentials: 'include' }).then(r => r.ok ? r.blob() : null); if (!b) continue;
      const img = await createImageBitmap(b), c = new OffscreenCanvas(96, Math.round(96 * img.height / img.width));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const o = await c.convertToBlob({ type: 'image/jpeg', quality: 0.6 });
      thumbs[v.id] = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(o); });
    } catch { /* no preview for this one */ }
  }
  // Each video's length, from the start of the radar's own copy (its "mvhd" box). It is what tells two videos of the same hour apart.
  const lengthOf = async id => { try { const b = new DataView(await fetch('/clips/' + encodeURIComponent(id) + '.mp4', { credentials: 'include', headers: { Range: 'bytes=0-4095' } }).then(r => r.arrayBuffer()));
    for (let i = 0; i < b.byteLength - 32; i++) if (b.getUint32(i) === 0x6d766864) return b.getUint8(i + 4) === 1 ? Number(b.getBigUint64(i + 24)) / b.getUint32(i + 20) : b.getUint32(i + 20) / b.getUint32(i + 16); } catch { } return null; };
  // And a 6×10 colour fingerprint of the first frame (the radar's picture), to hold against the first frame of YouTube's preview strip.
  const sigOf = async id => { try { const b = await fetch('/clips/' + encodeURIComponent(id) + '.jpg', { credentials: 'include' }).then(r => r.ok ? r.blob() : null); if (!b) return null;
    const c = new OffscreenCanvas(6, 10), x = c.getContext('2d'); x.drawImage(await createImageBitmap(b), 0, 0, 6, 10); const d = x.getImageData(0, 0, 6, 10).data, o = [];
    for (let i = 0; i < d.length; i += 4) o.push(d[i], d[i + 1], d[i + 2]); return btoa(String.fromCharCode(...o)); } catch { return null; } };
  window.radarRead = { busy: 'lengths' };
  const want = f.filter(v => v.views >= MIN && v.platform !== 'instagram'), len = {}, sig = {}; let k = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (k < want.length) { const v = want[k++], n = await lengthOf(v.id); if (n > 0) len[v.id] = Math.round(n * 10) / 10; if (v.platform === 'youtube') sig[v.id] = await sigOf(v.id); } }));
  const rows = f.map(v => [v.id, v.platform[0], Date.parse(v.published_at), v.views, Math.round(v.vpd || 0), v.outlier || 0, len[v.id] ?? null, sig[v.id] ?? null]);
  const url = 'http://localhost:PORT/bloxclips#radar=' + encodeURIComponent(JSON.stringify({ word: 'WORD', at: j.generated_at, rows, thumbs }));
  window.radarRead = { done: true, videos: rows.length, previews: Object.keys(thumbs).length, lengths: Object.keys(len).length };
  setTimeout(() => { location.href = url; }, 3000);
})().catch(e => { window.radarRead = { error: String(e.message || e) }; });
'Started. It takes about two minutes; then this tab moves to the tracker by itself.';
