import { $, api, brand, busy, esc } from './ui.js';
const s = await api('/api/staff/session');
if (s.ready) location.replace('/staff');
$('#app').innerHTML = `<main class="gate on-dark">${brand(s.business_name)}<div class="slab box"><h1>Set up your loyalty card</h1>
  <form><label class="field"><span>Setup code</span><input name="code" autocomplete="off" required><small>Printed in the window where the app is running.</small></label>
  <label class="field"><span>Business name</span><input name="business_name" maxlength="40" value="${esc(s.business_name)}" required></label>
  <label class="field"><span>Owner password</span><input name="password" type="password" autocomplete="new-password" minlength="10" required><small>At least 10 characters. Opens the dashboard and settings.</small></label>
  <label class="field"><span>Staff PIN</span><input name="pin" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required><small>6 digits. Staff use it to add stamps and manage bookings.</small></label>
  <button class="btn go wide">Finish setup</button></form></div></main>`;
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  busy($('button', e.target), async () => { await api('/api/setup', Object.fromEntries(new FormData(e.target))); location.href = '/staff#settings'; });
});
