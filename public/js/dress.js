import { $, $$, api, dialog, toast } from './ui.js';
import { DYES, CLOTHES, HATS, GLASSES, ORIGINALS, DARKEST, parse, format, avatar, glow, dye, trimFor } from './looks.js';

const TABS = { body: 'Color', clothes: 'Clothes', hat: 'Hats', glasses: 'Glasses', paddle: 'Paddle' };
const PIECES = { clothes: CLOTHES, hat: HATS, glasses: GLASSES };
const COLORS = { body: 'Clay color', clothesDye: 'Clothes color', hatDye: 'Hat color', paddle: 'Paddle color' };
const TINTED = { body: 'body', clothes: 'clothesDye', hat: 'hatDye', paddle: 'paddle' }; // which color each tab changes
// The wheel: h is the angle, s how far from the middle, v how light.
const toHex = ({ h, s, v }) => `#${[5, 3, 1].map((n) => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); }).join('')}`;
function toHsv(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const v = Math.max(r, g, b);
  const c = v - Math.min(r, g, b);
  const h = !c ? 0 : v === r ? ((g - b) / c + 6) % 6 : v === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return { h: h * 60, s: v ? c / v : 0, v };
}
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// The dress-up screen. Nothing is saved until "Save look".
export function dressUp(saved, done) {
  let look = parse(saved);
  let tab = 'body';
  let drawn = 0;
  let hue; // where the wheel stands while it is open
  const d = dialog(`<div class="mirror"><h2>Dress up</h2><div class="statue"><div class="fitting">${avatar(saved)}</div></div><button type="button" class="btn small" data-surprise>Surprise me</button></div>
    <div class="closet"><div class="seg" role="group" aria-label="What to change">${Object.entries(TABS).map(([k, v]) => `<button type="button" data-shelf="${k}">${v}</button>`).join('')}</div>
    <div class="shelf"></div>
    <div class="actions"><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn go">Save look</button></div></div>`, async () => {
    await api('/api/me/look', { look: format(look) });
    await done();
    toast('Looking good!');
  }, 'sheet dress');

  const tile = (l, label, attrs, on) => `<button type="button" class="tile" ${attrs} aria-pressed="${on}">${avatar(format(l))}<span>${label}</span></button>`;
  const custom = (key) => look[key].startsWith('#');
  const place = () => `--x:${50 + Math.sin(hue.h * Math.PI / 180) * hue.s * 50}%;--y:${50 - Math.cos(hue.h * Math.PI / 180) * hue.s * 50}%;--dye:${toHex(hue)};--full:${toHex({ ...hue, v: 1 })}`;
  const dyes = (key, off = false) => `<div class="colors"><h3>${COLORS[key]}</h3><div class="dyes">${Object.entries(DYES).filter(([k]) => key !== 'body' || k !== 'dark').map(([k, [name, color]]) => `<button type="button" class="dye" style="--dye:${color}" data-part="${key}" data-value="${k}" aria-label="${name}" title="${name}" aria-pressed="${!off && look[key] === k}" ${off ? 'disabled' : ''}></button>`).join('')}<button type="button" class="dye rainbow" data-wheel aria-label="Color wheel: any color" title="Any color" aria-pressed="${!off && custom(key)}" ${off ? 'disabled' : ''} ${custom(key) ? `style="--dye:${look[key]}"` : ''}></button></div>
    ${hue && !off ? `<div class="picker" style="${place()}"><div class="disc" role="slider" tabindex="0" aria-label="Color. Arrow keys turn the wheel, up and down make it stronger or softer." aria-valuemin="0" aria-valuemax="360" aria-valuenow="${Math.round(hue.h)}"><i></i></div><label><span>Light to dark</span><input type="range" min="0" max="85" value="${Math.round((1 - hue.v) * 100)}"></label></div>` : ''}</div>`;
  const pieces = () => Object.entries(PIECES[tab]).map(([k, name]) => tile({ ...look, [tab]: k }, name, `data-part="${tab}" data-value="${k}"`, look[tab] === k)).join('');
  function shelf() {
    const now = avatar(format(look));
    $('.shelf', d).innerHTML = tab === 'body' ? `${dyes('body')}<div><h3>The originals</h3><div class="tiles">${ORIGINALS.map((o, i) => tile(parse(o), `Player ${i + 1}`, `data-original="${i}"`, avatar(o) === now)).join('')}</div></div>`
      : tab === 'paddle' ? dyes('paddle')
        : `${tab === 'glasses' ? '' : dyes(TINTED[tab], look[tab] === 'none')}<div class="tiles">${pieces()}</div>`;
    $$('[data-shelf]', d).forEach((b) => b.setAttribute('aria-pressed', b.dataset.shelf === tab));
  }
  // Turning the wheel dyes the player right away, without loading anything.
  let settle;
  function turn(next) {
    const key = TINTED[tab];
    hue = { ...hue, ...next };
    if (key === 'body') while (glow(toHex(hue)) < DARKEST && hue.v < 1) hue.v = Math.min(1, hue.v + .01);
    if (key === 'body') while (glow(toHex(hue)) < DARKEST) hue.s -= .01;
    const hex = toHex(hue);
    look = { ...look, [key]: hex };
    $('.picker', d).style.cssText = place();
    $('.disc', d).setAttribute('aria-valuenow', Math.round(hue.h));
    $('.picker input', d).value = Math.round((1 - hue.v) * 100);
    $('.rainbow', d).style.setProperty('--dye', hex);
    $('.rainbow', d).setAttribute('aria-pressed', 'true');
    $$('.dye[data-part]', d).forEach((b) => b.setAttribute('aria-pressed', 'false'));
    const piece = PIECES[tab] ? look[tab] : key;
    const on = $(`.fitting svg[data-piece=${piece}]`, d);
    if (on && on.dataset.trim === trimFor(piece, hex)) { drawn++; $('feColorMatrix', on).setAttribute('values', dye(hex)); } else mirror(false);
    clearTimeout(settle);
    settle = setTimeout(() => { if (PIECES[tab]) $('.tiles', d).innerHTML = pieces(); }, 250);
  }
  function drag(e) {
    const r = $('.disc', d).getBoundingClientRect();
    const x = (e.clientX - r.x) / r.width * 2 - 1;
    const y = (e.clientY - r.y) / r.height * 2 - 1;
    turn({ h: (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360, s: Math.min(1, Math.hypot(x, y)) });
  }
  d.addEventListener('pointerdown', (e) => { const disc = e.target.closest('.disc'); if (disc) { disc.setPointerCapture(e.pointerId); disc.focus({ preventScroll: true }); drag(e); } });
  d.addEventListener('pointermove', (e) => { if (e.target.closest?.('.disc')?.hasPointerCapture(e.pointerId)) drag(e); });
  d.addEventListener('input', (e) => { if (e.target.type === 'range') turn({ v: 1 - e.target.value / 100 }); });
  d.addEventListener('keydown', (e) => {
    const go = e.target.matches('.disc') && { ArrowRight: { h: (hue.h + 6) % 360 }, ArrowLeft: { h: (hue.h + 354) % 360 }, ArrowUp: { s: Math.min(1, hue.s + .05) }, ArrowDown: { s: Math.max(0, hue.s - .05) } }[e.key];
    if (go) { e.preventDefault(); turn(go); }
  });
  // The new pictures are loaded before they replace the old ones, so the player never flickers.
  async function mirror(bounce = true) {
    const mine = ++drawn;
    const box = document.createElement('div');
    box.innerHTML = avatar(format(look));
    await Promise.all($$('img, image', box).map((x) => { const i = new Image(); i.src = x.getAttribute('src') || x.getAttribute('href'); return i.decode().catch(() => {}); }));
    if (mine !== drawn) return;
    const fitting = $('.fitting', d);
    fitting.replaceChildren(...box.childNodes);
    if (bounce && !matchMedia('(prefers-reduced-motion: reduce)').matches) fitting.animate([{ transform: 'scale(1.09, .9)' }, { transform: 'scale(.95, 1.06)' }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
  }
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const { part, value, original, shelf: next, surprise, wheel } = b.dataset;
    if (next || part || original || surprise !== undefined) { clearTimeout(settle); if (!part || part in COLORS) hue = undefined; }
    if (wheel !== undefined) {
      const key = TINTED[tab];
      const color = custom(key) ? look[key] : DYES[look[key]][1];
      hue = hue ? undefined : toHsv(color);
      if (hue) look = { ...look, [key]: color };
      shelf();
      mirror(false);
      if (hue) $('.picker', d).scrollIntoView({ block: 'end' });
      return $('[data-wheel]', d).focus({ preventScroll: true });
    }
    if (next) { tab = next; shelf(); $('.shelf', d).scrollTop = 0; return; }
    if (part) look = { ...look, [part]: value };
    else if (original) look = parse(ORIGINALS[original]);
    else if (surprise !== undefined) {
      const any = Object.keys(DYES);
      look = { body: pick(any.filter((k) => k !== 'dark')), clothes: pick(Object.keys(CLOTHES).slice(1)), clothesDye: pick(any), hat: pick(Object.keys(HATS)), hatDye: pick(any), glasses: pick(['none', 'none', 'none', 'none', ...Object.keys(GLASSES).slice(1)]), paddle: pick(any) };
    } else return;
    shelf();
    mirror();
    if (part) $(`[data-part="${part}"][data-value="${value}"]`, d)?.focus({ preventScroll: true });
    else if (original) $(`[data-original="${original}"]`, d)?.focus({ preventScroll: true });
  });
  shelf();
}
