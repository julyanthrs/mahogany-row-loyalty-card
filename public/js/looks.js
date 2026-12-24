// What a clay player can wear. The app and the server both read this list; the pictures are in /art/me.
export const DYES = { lime: ['Lime', '#bdd743'], cream: ['Cream', '#f3e4d5'], wood: ['Mahogany', '#7a432b'], sage: ['Sage', '#6d8f63'], clay: ['Clay', '#c8714c'], blush: ['Blush', '#e2a59b'], sky: ['Sky', '#8db4c4'], butter: ['Butter', '#e9c25c'], dark: ['Forest', '#24493a'] };
export const CLOTHES = { none: 'None', tee: 'Club tee', stripes: 'Stripes', polo: 'Polo', hoodie: 'Hoodie', dress: 'Court dress', overalls: 'Overalls' };
export const HATS = { none: 'None', headband: 'Headband', cap: 'Cap', visor: 'Visor', bucket: 'Bucket hat', beanie: 'Beanie', bow: 'Bow', crown: 'Crown' };
export const GLASSES = { none: 'None', round: 'Round', shades: 'Shades' };

// A look is stored as one short line: body.clothes.dye.hat.dye.glasses.paddle
const PARTS = { body: DYES, clothes: CLOTHES, clothesDye: DYES, hat: HATS, hatDye: DYES, glasses: GLASSES, paddle: DYES };
const KEYS = Object.keys(PARTS);
export const parse = (look) => Object.fromEntries(look.split('.').map((v, i) => [KEYS[i], v]));
export const format = (l) => KEYS.map((k) => l[k]).join('.');
export function isLook(v) {
  const p = typeof v === 'string' ? v.split('.') : [];
  return p.length === KEYS.length && p.every((x, i) => Object.hasOwn(PARTS[KEYS[i]], x)) && p[0] !== 'dark'; // eyes don't show on dark clay
}

// The four original players. A look that matches one of them always shows the original picture.
export const ORIGINALS = ['lime.none.wood.headband.wood.none.wood', 'cream.none.sage.headband.sage.none.sage', 'wood.none.lime.headband.lime.none.lime', 'sage.none.cream.headband.cream.none.cream'];
export const firstLook = (name) => ORIGINALS[[...name.trim().split(' ')[0].toLowerCase()].reduce((a, c) => a + c.charCodeAt(0), 0) % 4];

const layers = (look) => {
  const l = parse(look);
  return [`body-${l.body}`, l.clothes !== 'none' && `${l.clothes}-${l.clothesDye}`, l.glasses !== 'none' && l.glasses, l.hat !== 'none' && `${l.hat}-${l.hatDye}`, `paddle-${l.paddle}`].filter(Boolean);
};
const pictures = new Map(ORIGINALS.map((o, i) => [layers(o).join(), [`/art/player${i + 1}.webp`]]));
export const avatar = (look) => {
  const l = layers(look);
  return `<span class="clayme" aria-hidden="true">${(pictures.get(l.join()) ?? l.map((f) => `/art/me/${f}.webp`)).map((src) => `<img src="${src}" alt="" width="260" height="284">`).join('')}</span>`;
};
