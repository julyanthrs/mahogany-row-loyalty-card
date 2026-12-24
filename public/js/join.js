import { $, api, esc, brand, dialog, rally } from './ui.js';

const info = await api('/api/public').catch((e) => ({ error: e.message }));
const app = $('#app');
if (info.error) app.innerHTML = `<main><p>${esc(info.error)}</p></main>`;
else if (!info.ready) location.replace('/setup');
else if (info.has_card) location.replace('/card');
else {
  document.title = `${info.business_name}: get your card`;
  const expired = new URLSearchParams(location.search).has('link');
  const first = info.rewards[0];
  app.innerHTML = `<i class="ribbon r1"></i><i class="ribbon r2"></i><i class="ribbon r3"></i><main>
    ${brand(info.business_name)}<p class="kind">Pickleball court</p>
    <div class="diorama"><img src="/art/hero.webp" alt="Four clay players on a clay pickleball court"></div>
    <h1>Play. Connect. Repeat.</h1>
    <p class="lede">Every visit adds a stamp. Collect ${first.at} for your first reward: ${esc(first.label.toLowerCase())}.</p>
    <div class="cta"><button class="btn go wide" id="start">Get started <span aria-hidden="true">→</span></button><button class="btn wide" id="have">I already have a card</button></div></main>`;
  rally($('.diorama'), true);

  const moved = '<p>Ask the counter to move your card to this phone. They’ll show you a code to scan.</p><button type="button" class="btn deep" data-close>Got it</button>';
  if (expired) dialog(`<h2>That card link no longer works</h2>${moved}`);
  $('#have').addEventListener('click', () => dialog(`<h2>Bring your card here</h2>${moved}`));
  $('#start').addEventListener('click', () => {
    const d = dialog(`<div class="join-intro"><img src="/art/ball.webp" alt=""><h2>Let’s make your card</h2></div>
      <label class="field"><span>Name</span><input name="name" autocomplete="name" maxlength="60"></label>
      <label class="field"><span>Mobile number</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="0917 123 4567"></label>
      <label class="check"><input type="checkbox" name="consent"><span>${esc(info.business_name)} may keep my name, number and visits to run this card. I can ask the counter to delete it.</span></label>
      <p class="error" role="alert"></p>
      <button type="submit" class="btn go wide">Get my card</button><button type="button" class="linkish" data-close>Not now</button>`, async (f) => {
      try {
        await api('/api/join', { name: f.get('name'), phone: f.get('phone'), consent: f.has('consent') });
        location.href = '/card?new';
      } catch (err) { $('.error', d).textContent = err.message; }
      return false;
    }, 'sheet');
  });
}
