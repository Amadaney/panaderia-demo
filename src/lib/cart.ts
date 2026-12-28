// Lógica de los pedidos, sin tocar el HTML.
import { ui } from '../i18n/ui';
import { breadOn, cakePrice, money, priceOf, promosOn, tr } from './rules';
import { longDate } from './render';
import type { CakeFlavor, CakeSize, Content, Lang } from './types';

export type Cart = Record<string, number>; // { idDelPan: cantidad }
const MAX = 99;

export const setQty = (cart: Cart, id: string, qty: number): Cart => {
  const next = { ...cart };
  const n = Math.max(0, Math.min(MAX, Math.round(qty)));
  if (n) next[id] = n;
  else delete next[id];
  return next;
};

/** Quita del pedido lo que ya no existe en la panadería y las cantidades dañadas. */
export const known = (cart: Cart, content: Content): Cart =>
  Object.fromEntries(Object.entries(cart).filter(([id, n]) => Number.isInteger(n) && n > 0 && content.products.some((p) => p.id === id)).map(([id, n]) => [id, Math.min(n, MAX)]));

/** Líneas con el precio del día de retiro. `ok: false` si ese día no hay: se muestra, pero no se cobra ni se envía. */
export function lines(cart: Cart, content: Content, lang: Lang, day: string) {
  const promos = promosOn(content, day);
  return Object.entries(cart).flatMap(([id, qty]) => {
    const p = content.products.find((x) => x.id === id);
    if (!p) return [];
    const { base, final } = priceOf(p, promos);
    return [{ id, qty, ok: breadOn(p, day) === 'si', name: tr(p.name, lang), image: p.image, total: final * qty, saved: (base - final) * qty }];
  });
}
export type Line = ReturnType<typeof lines>[number];
export const sum = (list: Line[], key: 'total' | 'saved' | 'qty') => list.reduce((n, l) => n + (l.ok ? l[key] : 0), 0);

const link = (content: Content, text: string[]) => `https://wa.me/${content.business.whatsapp}?text=${encodeURIComponent(text.join('\n'))}`;

export function orderUrl(list: Line[], content: Content, lang: Lang, d: { name: string; day: string; home: boolean; address: string; note: string }) {
  const t = ui[lang];
  return link(content, [
    t.hello.replace('{name}', () => content.business.name), '',
    ...list.filter((l) => l.ok).map((l) => `• ${l.qty} × ${l.name}: ${money(l.total)}`), '',
    `${t.total}: ${money(sum(list, 'total'))}`,
    `${t.msgDay}: ${longDate(d.day, lang)}`,
    `${t.msgName}: ${d.name}`,
    `${t.delivery}: ${d.home ? t.home : t.pickup}`,
    ...(d.home && d.address ? [`${t.msgAddress}: ${d.address}`] : []),
    ...(d.note ? [`${t.msgNote}: ${d.note}`] : []),
  ]);
}

export function cakeUrl(content: Content, lang: Lang, d: { size: CakeSize; flavor: CakeFlavor; message: string; day: string; name: string }) {
  const t = ui[lang];
  return link(content, [
    t.helloCake.replace('{name}', () => content.business.name), '',
    `${t.cakeSize}: ${tr(d.size.name, lang)} (${d.size.portions} ${t.portions})`,
    `${t.cakeFlavor}: ${tr(d.flavor.name, lang)}`,
    ...(d.message ? [`${t.cakeMessage}: ${d.message}`] : []),
    `${t.msgDay}: ${longDate(d.day, lang)}`,
    `${t.total}: ${money(cakePrice(d.size, d.flavor))}`,
    `${t.msgName}: ${d.name}`,
  ]);
}
