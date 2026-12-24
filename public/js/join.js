import { $, api, esc, brand, dialog, passwordField, rally } from './ui.js';

const info = await api('/api/public').catch((e) => ({ error: e.message }));
const app = $('#app');
const reset = /^#reset=([\w-]+)$/.exec(location.hash)?.[1];
if (info.error) app.innerHTML = `<main><p>${esc(info.error)}</p></main>`;
else if (!info.ready) location.replace('/setup');
else if (info.has_card && !reset) location.replace('/card');
else {
  document.title = `${info.business_name}: get your card`;
  const first = info.rewards[0];
  app.innerHTML = `<i class="ribbon r1"></i><i class="ribbon r2"></i><i class="ribbon r3"></i><main>
    ${brand(info.business_name)}<p class="kind">Pickleball court</p>
    <div class="diorama"><img src="/art/hero.webp" alt="Four clay players on a clay pickleball court"></div>
    <h1>Play. Connect. Repeat.</h1>
    <p class="lede">Every visit adds a stamp. Collect ${first.at} for your first reward: ${esc(first.label.toLowerCase())}.</p>
    <div class="cta"><button class="btn go wide" id="start">Get started <span aria-hidden="true">→</span></button><button class="btn wide" id="have">Log in</button></div></main>`;
  rally($('.diorama'), true);

  // Every form here ends the same way: an error stays in the form, success opens the card.
  const sheet = (html, send, to = '/card') => {
    const d = dialog(html, async (f) => {
      try {
        await send(f);
        location.replace(to);
      } catch (err) {
        $('.error', d).textContent = err.message;
        if (err.data?.taken) $('.error', d).insertAdjacentHTML('beforeend', ' <button type="button" class="linkish" data-login>Log in instead</button>');
      }
      return false;
    }, 'sheet');
    d.addEventListener('click', (e) => {
      const next = e.target.closest('[data-login]') ? login : e.target.closest('[data-join]') ? join : e.target.closest('[data-forgot]') ? forgot : null;
      if (!next) return;
      const number = $('[name=phone]', d)?.value || '';
      d.close();
      next(number);
    });
    return d;
  };
  const head = (title) => `<div class="join-intro"><img src="/art/ball.webp" alt=""><h2>${title}</h2></div>`;
  const number = (kind, value) => `<label class="field"><span>Mobile number</span><input name="phone" type="tel" inputmode="tel" autocomplete="${kind}" placeholder="0917 123 4567" value="${esc(value)}"></label>`;
  const error = '<p class="error" role="alert"></p>';

  function join(phone = '') {
    sheet(`${head('Let’s make your card')}
      <label class="field"><span>Name</span><input name="name" autocomplete="name" maxlength="60"></label>
      ${number('tel', phone)}
      ${passwordField('password', 'Password', 'new-password', 'At least 8 characters. You’ll use it with your number to log in.')}
      <label class="check"><input type="checkbox" name="consent"><span>${esc(info.business_name)} may keep my name, number and visits to run this card. I can ask the counter to delete it.</span></label>
      ${error}
      <button type="submit" class="btn go wide">Get my card</button><button type="button" class="linkish" data-login>I already have a card</button>`,
    (f) => api('/api/join', { name: f.get('name'), phone: f.get('phone'), password: f.get('password'), consent: f.has('consent') }), '/card?new');
  }
  function login(phone = '') {
    const d = sheet(`${head('Welcome back')}
      ${number('username', phone)}
      ${passwordField('password', 'Password', 'current-password')}
      ${error}
      <button type="submit" class="btn go wide">Log in</button>
      <div class="links"><button type="button" class="linkish" data-forgot>Forgot password?</button><button type="button" class="linkish" data-join>I’m new here</button></div>`,
    (f) => api('/api/login', { phone: f.get('phone'), password: f.get('password') }));
    if (phone) $('[name=password]', d).focus();
  }
  function forgot(phone = '') {
    const d = dialog(`<h2>Forgot your password?</h2><p>Ask the counter for a new one. They’ll check it’s you, then show a code to scan with this phone. Your stamps stay safe.</p>
      <button type="button" class="btn deep" data-close>Got it</button><button type="button" class="linkish" data-back>Back to log in</button>`, null, 'sheet');
    $('[data-back]', d).addEventListener('click', () => { d.close(); login(phone); });
  }

  $('#have').addEventListener('click', () => login());
  $('#start').addEventListener('click', () => join());
  if (reset) {
    history.replaceState(null, '', '/');
    sheet(`${head('Choose a new password')}
      ${passwordField('password', 'New password', 'new-password', 'At least 8 characters. Your other phones will be logged out.')}
      ${error}
      <button type="submit" class="btn go wide">Save and open my card</button>`, (f) => api('/api/reset', { token: reset, password: f.get('password') }));
  } else if (new URLSearchParams(location.search).has('login')) login();
  else if (new URLSearchParams(location.search).has('deleted')) {
    history.replaceState(null, '', '/');
    dialog('<h2>Your account is deleted</h2><p>Your card and details are gone. You’re welcome back on court any time.</p><button type="button" class="btn deep" data-close>Close</button>');
  }
}
