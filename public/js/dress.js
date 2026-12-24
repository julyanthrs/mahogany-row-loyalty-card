import { $, $$, api, dialog, toast } from './ui.js';
import { DYES, CLOTHES, HATS, GLASSES, ORIGINALS, parse, format, avatar } from './looks.js';

const TABS = { body: 'Color', clothes: 'Clothes', hat: 'Hats', glasses: 'Glasses', paddle: 'Paddle' };
const PIECES = { clothes: CLOTHES, hat: HATS, glasses: GLASSES };
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// The dress-up screen. Nothing is saved until "Save look".
export function dressUp(saved, done) {
  let look = parse(saved);
  let tab = 'body';
  let drawn = 0;
  const d = dialog(`<div class="mirror"><h2>Dress up</h2><div class="statue"><div class="fitting">${avatar(saved)}</div></div><button type="button" class="btn small" data-surprise>Surprise me</button></div>
    <div class="closet"><div class="seg" role="group" aria-label="What to change">${Object.entries(TABS).map(([k, v]) => `<button type="button" data-shelf="${k}">${v}</button>`).join('')}</div>
    <div class="shelf"></div>
    <div class="actions"><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn go">Save look</button></div></div>`, async () => {
    await api('/api/me/look', { look: format(look) });
    await done();
    toast('Looking good!');
  }, 'sheet dress');

  const tile = (l, label, attrs, on) => `<button type="button" class="tile" ${attrs} aria-pressed="${on}">${avatar(format(l))}<span>${label}</span></button>`;
  const dyes = (key, title) => `<div><h3>${title}</h3><div class="dyes">${Object.entries(DYES).filter(([k]) => key !== 'body' || k !== 'dark').map(([k, [name, color]]) => `<button type="button" class="dye" style="--dye:${color}" data-part="${key}" data-value="${k}" aria-label="${name}" title="${name}" aria-pressed="${look[key] === k}"></button>`).join('')}</div></div>`;
  function shelf() {
    const pieces = PIECES[tab];
    const now = avatar(format(look));
    $('.shelf', d).innerHTML = tab === 'body' ? `${dyes('body', 'Clay color')}<div><h3>The originals</h3><div class="tiles">${ORIGINALS.map((o, i) => tile(parse(o), `Player ${i + 1}`, `data-original="${i}"`, avatar(o) === now)).join('')}</div></div>`
      : tab === 'paddle' ? dyes('paddle', 'Paddle color')
        : `<div class="tiles">${Object.entries(pieces).map(([k, name]) => tile({ ...look, [tab]: k }, name, `data-part="${tab}" data-value="${k}"`, look[tab] === k)).join('')}</div>${tab !== 'glasses' && look[tab] !== 'none' ? dyes(`${tab}Dye`, tab === 'hat' ? 'Hat color' : 'Clothes color') : ''}`;
    $$('[data-shelf]', d).forEach((b) => b.setAttribute('aria-pressed', b.dataset.shelf === tab));
  }
  // The new pictures are loaded before they replace the old ones, so the player never flickers.
  async function mirror() {
    const mine = ++drawn;
    const box = document.createElement('div');
    box.innerHTML = avatar(format(look));
    await Promise.all($$('img', box).map((i) => i.decode().catch(() => {})));
    if (mine !== drawn) return;
    const fitting = $('.fitting', d);
    fitting.replaceChildren(...box.childNodes);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) fitting.animate([{ transform: 'scale(1.09, .9)' }, { transform: 'scale(.95, 1.06)' }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
  }
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const { part, value, original, shelf: next, surprise } = b.dataset;
    if (next) { tab = next; shelf(); $('.shelf', d).scrollTop = 0; return; }
    if (part) look = { ...look, [part]: value };
    else if (original) look = parse(ORIGINALS[original]);
    else if (surprise !== undefined) {
      const any = Object.keys(DYES);
      look = { body: pick(any.filter((k) => k !== 'dark')), clothes: pick(Object.keys(CLOTHES).slice(1)), clothesDye: pick(any), hat: pick(Object.keys(HATS)), hatDye: pick(any), glasses: pick(['none', 'none', 'round', 'shades']), paddle: pick(any) };
    } else return;
    shelf();
    mirror();
    if (part) $(`[data-part="${part}"][data-value="${value}"]`, d)?.focus({ preventScroll: true });
    else if (original) $(`[data-original="${original}"]`, d)?.focus({ preventScroll: true });
  });
  shelf();
}
