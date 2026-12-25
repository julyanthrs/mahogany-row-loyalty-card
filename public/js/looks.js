// What a clay player can wear. The app and the server both read this list; the pictures are in /art/me.
export const DYES = { lime: ['Lime', '#bdd743'], cream: ['Cream', '#f3e4d5'], wood: ['Mahogany', '#7a432b'], sage: ['Sage', '#6d8f63'], clay: ['Clay', '#c8714c'], blush: ['Blush', '#e2a59b'], sky: ['Sky', '#8db4c4'], butter: ['Butter', '#e9c25c'], dark: ['Forest', '#24493a'] };
export const CLOTHES = { none: 'None', tee: 'Club tee', stripes: 'Stripes', polo: 'Polo', hoodie: 'Hoodie', dress: 'Court dress', overalls: 'Overalls', tank: 'Tank top', jersey: 'Jersey', varsity: 'Varsity', track: 'Tracksuit', sweater: 'Sweater', vest: 'Puffer', island: 'Island', barong: 'Barong' };
export const HATS = { none: 'None', headband: 'Headband', cap: 'Cap', visor: 'Visor', bucket: 'Bucket hat', beanie: 'Beanie', bow: 'Bow', crown: 'Crown', sunhat: 'Sun hat', flowers: 'Flowers', ears: 'Bunny ears' };
export const GLASSES = { none: 'None', round: 'Round', shades: 'Shades', hearts: 'Hearts', goggles: 'Goggles' };

// A color is one of the dyes above, or any shade from the color wheel, like #a1b2c3.
const channels = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
export const glow = (hex) => { const [r, g, b] = channels(hex); return .2126 * r + .7152 * g + .0722 * b; };
export const DARKEST = .07; // eyes don't show on a body darker than this
const isShade = (v) => /^#[0-9a-f]{6}$/.test(v);

// A look is stored as one short line: body.clothes.dye.hat.dye.glasses.paddle
const PARTS = { body: DYES, clothes: CLOTHES, clothesDye: DYES, hat: HATS, hatDye: DYES, glasses: GLASSES, paddle: DYES };
const KEYS = Object.keys(PARTS);
export const parse = (look) => Object.fromEntries(look.split('.').map((v, i) => [KEYS[i], v]));
export const format = (l) => KEYS.map((k) => l[k]).join('.');
export function isLook(v) {
  const p = typeof v === 'string' ? v.split('.') : [];
  return p.length === KEYS.length && p.every((x, i) => Object.hasOwn(PARTS[KEYS[i]], x) || (PARTS[KEYS[i]] === DYES && isShade(x)))
    && p[0] !== 'dark' && (!isShade(p[0]) || glow(p[0]) >= DARKEST);
}

// The four original players. A look that matches one of them always shows the original picture.
export const ORIGINALS = ['lime.none.wood.headband.wood.none.wood', 'cream.none.sage.headband.sage.none.sage', 'wood.none.lime.headband.lime.none.lime', 'sage.none.cream.headband.cream.none.cream'];
export const firstLook = (name) => ORIGINALS[[...name.trim().split(' ')[0].toLowerCase()].reduce((a, c) => a + c.charCodeAt(0), 0) % 4];

const layers = (look) => {
  const l = parse(look);
  return [`body-${l.body}`, l.clothes !== 'none' && `${l.clothes}-${l.clothesDye}`, l.glasses !== 'none' && l.glasses, l.hat !== 'none' && `${l.hat}-${l.hatDye}`, `paddle-${l.paddle}`].filter(Boolean);
};
// Shades from the wheel dye a plain grey picture of the piece; its trim is a second picture on top.
// The curve was fitted to the real renders, so a shade from the wheel matches a dye of the same color.
export const dye = (hex) => channels(hex).map((c, i) => [0, 1, 2, 3, 4].map((j) => (j === i ? (.07 + 2.12 * c - .2 * c * c).toFixed(4) : 0)).join(' ')).join(' ') + ' 0 0 0 1 0';
export const trimFor = (piece, hex) => (piece === 'headband' ? '' : piece === 'body' || piece === 'paddle' ? 'trim' : glow(hex) > .68 ? 'dark' : 'cream');
let dyed = 0;
function shade(layer) {
  const [piece, hex] = layer.split('-');
  const id = `dye${++dyed}`; // each picture needs its own, or hiding one would break the others
  const pic = (f, more = '') => `<image width="260" height="284" href="/art/me/tint/${f}.webp" ${more}/>`;
  const trim = trimFor(piece, hex);
  return `<svg viewBox="0 0 260 284" data-piece="${piece}" data-trim="${trim}"><filter id="${id}" x="0" y="0" width="1" height="1"><feColorMatrix values="${dye(hex)}"/></filter>${pic(piece, `filter="url(#${id})"`)}${trim && pic(`${piece}-${trim}`)}</svg>`;
}
const pictures = new Map(ORIGINALS.map((o, i) => [layers(o).join(), [`/art/player${i + 1}.webp`]]));
export const avatar = (look) => {
  const l = layers(look);
  return `<span class="clayme" aria-hidden="true">${(pictures.get(l.join()) ?? l.map((f) => (f.includes('#') ? f : `/art/me/${f}.webp`))).map((src) => (src.includes('#') ? shade(src) : `<img src="${src}" alt="" width="260" height="284">`)).join('')}</span>`;
};
