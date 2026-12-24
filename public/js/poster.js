import { $, api, brand, esc, prizeArt } from './ui.js';
try {
  const s = await api('/api/owner/settings');
  const local = /\/\/(localhost|127\.|\[::1\])/.test(s.origin);
  $('#app').innerHTML = `<div class="shell noprint" style="padding-bottom:0"><div class="bar slab dark">${brand(s.business_name)}<a class="btn small" href="/staff#settings">Back</a><button class="btn go small">Print</button></div>
    ${local ? '<p class="slab note">This QR code points to this computer only, so customers’ phones can’t open it yet. Add your web address in Settings before printing.</p>' : ''}</div>
    <div class="poster">${brand(s.business_name)}<h1>Scan for your free loyalty card</h1>
    <div class="stage"><img class="qr" src="/api/owner/join-qr.svg" alt="QR code to join"><img class="prop a" src="/art/player1.webp" alt=""><img class="prop b" src="/art/ball.webp" alt=""></div>
    <ul>${s.rewards.slice(0, 3).map((r) => `<li><img src="${prizeArt(r.label)}" alt=""><b>${r.at} stamps</b>${esc(r.label)}</li>`).join('')}</ul><p>No app to download. One stamp every visit.</p></div>`;
  $('button').addEventListener('click', () => print());
} catch { location.replace('/staff'); }
