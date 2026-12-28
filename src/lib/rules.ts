// Reglas del negocio, sin tocar el HTML: precios con promo, horario, limpieza y revisión del contenido.
import { covers, type Bi, type CakeFlavor, type CakeSize, type Closure, type Content, type Cover, type Day, type Img, type Lang, type Product, type Promo, type Question } from './types';

// ---------- Textos y dinero ----------

/** Si falta la traducción, usa el otro idioma: nunca deja un hueco en la web. */
export const tr = (text: Bi, lang: Lang) => text[lang].trim() || text[lang === 'es' ? 'en' : 'es'].trim();

export const cents = (price: number) => Math.round(price * 100);
export const money = (c: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(c / 100);
export const BIG = 'cambia mucho, revisa el punto';
/** "$1.80 → $2.00". Un salto de 4 veces o más casi siempre es un punto olvidado: se avisa antes de publicar. */
export const priceChange = (a: number, b: number) =>
  `${money(cents(a))} → ${money(cents(b))}${a > 0 && b > 0 && (b >= a * 4 || b <= a / 4) ? ` (${BIG})` : ''}`;

/** Sin tildes ni mayúsculas, para buscar "cafe" y encontrar "Café". */
export const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// ---------- Fecha y hora del negocio ----------

export interface LocalNow {
  date: string; // AAAA-MM-DD
  time: string; // HH:MM
  weekday: number;
}

/** La hora en la zona del negocio, aunque quien visita esté en otro país. */
export function localNow(now: Date, timezone: string): LocalNow {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now).map((p) => [p.type, p.value]),
  );
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return { date, time: `${parts.hour}:${parts.minute}`, weekday: new Date(`${date}T12:00:00Z`).getUTCDay() };
}

// ---------- Promos ----------

export type PromoState = 'activa' | 'programada' | 'terminada' | 'apagada';

export function promoState(p: Promo, today: string): PromoState {
  if (!p.on) return 'apagada';
  if (today < p.start) return 'programada';
  if (today > p.end) return 'terminada';
  return 'activa';
}

/** Promos que valen un día: el pedido usa el día de retiro, no el día en que se escribe. */
export const promosOn = (c: Content, date: string) => c.promos.filter((p) => promoState(p, date) === 'activa');

export interface Priced {
  base: number;
  final: number;
  promo: Promo | null;
}

/** Precio en centavos. Si dos promos tocan el mismo producto, gana la mejor; no se suman. */
export function priceOf(product: Product, promos: Promo[]): Priced {
  const base = cents(product.price);
  let best: Priced = { base, final: base, promo: null };
  for (const promo of promos) {
    if (!promo.productIds.includes(product.id)) continue;
    const final = Math.round((base * (100 - promo.percent)) / 100);
    if (final < best.final) best = { base, final, promo };
  }
  return best;
}

// ---------- Horario ----------

export interface OpenState {
  open: boolean;
  /** Si está abierto, a qué hora cierra. Si no, cuándo abre. */
  time: string | null;
  /** Días que faltan para abrir (0 = hoy). */
  inDays: number;
  weekday: number;
  closure: Closure | null;
}

export function openState(c: Content, now: Date): OpenState {
  const { date, time, weekday } = localNow(now, c.business.timezone);
  const day = c.hours[weekday];
  const closure = c.closures.find((x) => x.date === date) ?? null;
  if (day && !day.closed && !closure && time >= day.open && time < day.close) {
    return { open: true, time: day.close, inDays: 0, weekday, closure: null };
  }
  for (let i = 0; i <= 14; i++) {
    const d = new Date(`${date}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    const iso = d.toISOString().slice(0, 10);
    const w = d.getUTCDay();
    const h = c.hours[w];
    if (!h || h.closed || c.closures.some((x) => x.date === iso)) continue;
    if (i === 0 && time >= h.open) continue; // hoy ya cerró
    return { open: false, time: h.open, inDays: i, weekday: w, closure };
  }
  return { open: false, time: null, inDays: -1, weekday, closure };
}

/** Junta días seguidos con el mismo horario: "Martes a viernes". Empieza en lunes. */
export function groupHours(hours: Day[]) {
  const groups: { from: number; to: number; day: Day }[] = [];
  for (const w of [1, 2, 3, 4, 5, 6, 0]) {
    const day = hours[w];
    const last = groups.at(-1);
    const same = last && last.day.closed === day.closed && (day.closed || (last.day.open === day.open && last.day.close === day.close));
    if (same) last.to = w;
    else groups.push({ from: w, to: w, day });
  }
  return groups;
}

// ---------- Qué se hornea cada día ----------

export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
export const isOpenDay = (c: Content, date: string) => !c.hours[weekdayOf(date)].closed && !c.closures.some((x) => x.date === date);

/** Próximos días para pedir, sin los cerrados. Hoy cuenta hasta la hora de cierre. */
export function sellingDays(c: Content, now: Date, max = 6) {
  const { date, time, weekday } = localNow(now, c.business.timezone);
  const out: { date: string; inDays: number }[] = [];
  for (let i = 0; i < 21 && out.length < max; i++) {
    const d = addDays(date, i);
    if (isOpenDay(c, d) && (i > 0 || time < c.hours[weekday].close)) out.push({ date: d, inDays: i });
  }
  return out;
}

export type BreadState = 'si' | 'se-acabo' | 'otro-dia';
export function breadOn(p: Product, date: string): BreadState {
  if (!p.available || !p.days.includes(weekdayOf(date))) return 'otro-dia';
  return p.goneOn === date ? 'se-acabo' : 'si';
}

/** Panes de un día, juntos por hora de salida. Lo que se acabó va al final de su grupo. */
export function batches(c: Content, date: string) {
  const groups = new Map<string, Product[]>();
  for (const p of c.products) {
    if (breadOn(p, date) !== 'otro-dia') groups.set(p.time, [...(groups.get(p.time) ?? []), p]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([time, products]) => ({
    time, products: products.sort((a, b) => Number(breadOn(a, date) === 'se-acabo') - Number(breadOn(b, date) === 'se-acabo')),
  }));
}

// ---------- Tortas por encargo ----------

/** Primer día en que se puede retirar una torta. */
export function firstCakeDay(c: Content, now: Date) {
  const { date } = localNow(now, c.business.timezone);
  for (let i = c.cakes.lead; i < c.cakes.lead + 60; i++) if (isOpenDay(c, addDays(date, i))) return addDays(date, i);
  return '';
}
export function cakeDay(c: Content, now: Date, date: string): 'ok' | 'pronto' | 'cerrado' {
  const first = firstCakeDay(c, now);
  if (!first || !date || date < first) return 'pronto';
  return isOpenDay(c, date) ? 'ok' : 'cerrado';
}
export const cakePrice = (size: CakeSize, flavor: CakeFlavor) => cents(size.price) + cents(flavor.extra);

// ---------- Limpieza: lo que llega de la base nunca se usa sin revisar ----------

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const arr = (v: unknown, max: number): Raw[] => (Array.isArray(v) ? v.slice(0, max).map(obj) : []);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const bi = (v: unknown, max: number): Bi => ({ es: str(obj(v).es, max), en: str(obj(v).en, max) });
const id = (v: unknown) => str(v, 60).replace(/[^\w-]/g, '');
const num = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min);
const isoDate = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(str(v, 10)) ? str(v, 10) : '');
const hour = (v: unknown, fallback: string) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(str(v, 5)) ? str(v, 5) : fallback);

/** Solo https o rutas propias: corta "javascript:" y similares. */
export const safeUrl = (v: unknown) => (/^https:\/\/[^\s"'<>]+$/i.test(str(v, 500)) ? str(v, 500) : '');
const safeSrc = (v: unknown) => {
  const s = typeof v === 'string' ? v : '';
  if (/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s)) return s;
  return /^\/img\/[\w./-]+$/.test(s) && !s.includes('..') ? s : safeUrl(s);
};
function img(v: unknown): Img | null {
  const src = safeSrc(obj(v).src);
  if (!src) return null;
  const small = safeSrc(obj(v).small);
  return { src, ...(small ? { small } : {}), cutout: obj(v).cutout === true };
}

function timezone(v: unknown) {
  const tz = str(v, 60);
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz || 'x' });
    return tz;
  } catch {
    return 'America/Guayaquil';
  }
}

export function clean(value: unknown): Content {
  const v = obj(value);
  const b = obj(v.business);
  const products: Product[] = arr(v.products, 300)
    .map((p) => ({
      id: id(p.id), name: bi(p.name, 90), description: bi(p.description, 300), price: num(p.price, 0, 99999), image: img(p.image),
      days: Array.isArray(p.days) ? [0, 1, 2, 3, 4, 5, 6].filter((d) => (p.days as unknown[]).includes(d)) : [],
      time: hour(p.time, '07:00'), available: p.available !== false, goneOn: isoDate(p.goneOn),
    }))
    .filter((p) => p.id);
  const k = obj(v.cakes);
  const days = Array.isArray(v.hours) ? v.hours : [];
  return {
    business: {
      name: str(b.name, 60), whatsapp: str(b.whatsapp, 20).replace(/\D/g, ''), address: bi(b.address, 160), mapUrl: safeUrl(b.mapUrl),
      email: str(b.email, 120), instagram: str(b.instagram, 40).replace(/[^\w.]/g, ''), delivery: bi(b.delivery, 160), timezone: timezone(b.timezone),
    },
    notice: { on: obj(v.notice).on === true, text: bi(obj(v.notice).text, 160) },
    hero: { title: bi(obj(v.hero).title, 90), lead: bi(obj(v.hero).lead, 260) },
    story: { title: bi(obj(v.story).title, 90), text: bi(obj(v.story).text, 900) },
    products,
    cakes: {
      on: k.on === true, title: bi(k.title, 90), text: bi(k.text, 400), lead: Math.round(num(k.lead, 0, 30)),
      sizes: arr(k.sizes, 8).map((x): CakeSize => ({ id: id(x.id), name: bi(x.name, 40), portions: Math.round(num(x.portions, 0, 999)), price: num(x.price, 0, 99999) })).filter((x) => x.id),
      flavors: arr(k.flavors, 12).map((x): CakeFlavor => ({ id: id(x.id), name: bi(x.name, 60), cover: covers.includes(x.cover as Cover) ? (x.cover as Cover) : 'crema', extra: num(x.extra, 0, 9999) })).filter((x) => x.id),
    },
    promos: arr(v.promos, 30).map((p): Promo => ({
      id: id(p.id), name: bi(p.name, 80), text: bi(p.text, 200), percent: Math.round(num(p.percent, 0, 90)),
      productIds: Array.isArray(p.productIds) ? p.productIds.slice(0, 300).map(id).filter(Boolean) : [],
      start: isoDate(p.start), end: isoDate(p.end), on: p.on === true,
    })).filter((p) => p.id),
    hours: Array.from({ length: 7 }, (_, i): Day => {
      const d = obj(days[i]);
      return { closed: d.closed !== false, open: hour(d.open, '09:00'), close: hour(d.close, '18:00') };
    }),
    closures: arr(v.closures, 60).map((c): Closure => ({ id: id(c.id), date: isoDate(c.date), reason: bi(c.reason, 90) })).filter((c) => c.id),
    faq: arr(v.faq, 20).map((f): Question => ({ id: id(f.id), q: bi(f.q, 140), a: bi(f.a, 600) })).filter((f) => f.id),
  };
}

// ---------- Revisión antes de publicar ----------

export interface Problem {
  section: Section;
  /** El producto o la promo que hay que abrir. */
  id?: string;
  text: string;
}
export type Section = 'panes' | 'tortas' | 'promos' | 'horario' | 'textos';

export function problems(c: Content): Problem[] {
  const out: Problem[] = [];
  const add = (section: Section, text: string, id?: string) => out.push({ section, text, ...(id && { id }) });
  if (!c.products.some((p) => p.available)) add('panes', 'Necesitas al menos un pan disponible.');
  for (const p of c.products) {
    const name = tr(p.name, 'es') || 'Pan sin nombre';
    if (!tr(p.name, 'es')) add('panes', 'Hay un pan sin nombre.', p.id);
    if (p.price <= 0) add('panes', `"${name}" necesita un precio mayor que $0.`, p.id);
    if (p.available && !p.days.length) add('panes', `"${name}" no tiene días de horneado.`, p.id);
    const late = p.available ? p.days.filter((d) => !c.hours[d].closed && p.time >= c.hours[d].close) : [];
    if (late.length) add('panes', `"${name}" sale a las ${p.time}, pero el ${dayNames.es[late[0]].toLowerCase()} cierras a las ${c.hours[late[0]].close}. Cambia la hora o quita ese día.`, p.id);
  }
  if (c.cakes.on) {
    if (!c.cakes.sizes.length) add('tortas', 'Agrega al menos un tamaño de torta, o apaga los encargos.');
    if (!c.cakes.flavors.length) add('tortas', 'Agrega al menos un sabor de torta, o apaga los encargos.');
    for (const x of c.cakes.sizes) {
      if (!tr(x.name, 'es')) add('tortas', 'Hay un tamaño de torta sin nombre.');
      if (x.price <= 0) add('tortas', `El tamaño "${tr(x.name, 'es') || 'sin nombre'}" necesita un precio mayor que $0.`);
    }
    c.cakes.flavors.forEach((x) => tr(x.name, 'es') || add('tortas', 'Hay un sabor de torta sin nombre.'));
  }
  for (const p of c.promos.filter((x) => x.on)) {
    const name = tr(p.name, 'es') || 'Promo sin nombre';
    if (!tr(p.name, 'es')) add('promos', 'Hay una promo sin nombre.', p.id);
    if (!p.start || !p.end) add('promos', `"${name}" necesita fecha de inicio y de fin.`, p.id);
    else if (p.end < p.start) add('promos', `"${name}" termina antes de empezar.`, p.id);
    if (p.percent < 1) add('promos', `"${name}" necesita un descuento de al menos 1 %.`, p.id);
    if (!p.productIds.length) add('promos', `"${name}" no tiene panes elegidos.`, p.id);
  }
  c.hours.forEach((d, i) => !d.closed && d.close <= d.open && add('horario', `El ${dayNames.es[i].toLowerCase()} cierra antes de abrir.`));
  c.closures.forEach((x) => x.date || add('horario', 'Hay un día cerrado sin fecha.'));
  if (!/^\d{8,15}$/.test(c.business.whatsapp)) add('horario', 'Escribe el WhatsApp con código de país, solo números. En Ecuador: 5939 y ocho números más.');
  if (!c.business.name.trim()) add('horario', 'Falta el nombre del negocio.');
  if (!tr(c.hero.title, 'es')) add('textos', 'El título de la portada está vacío.');
  return out;
}

export const dayNames: Record<Lang, string[]> = {
  es: ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};

// ---------- Qué cambió (para la lista antes de publicar y el Historial) ----------

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function listChanges<T extends { id: string }>(before: T[], after: T[], name: (x: T) => string, detail: (a: T, b: T) => string[], what: string) {
  const out: string[] = [];
  const old = new Map(before.map((x) => [x.id, x]));
  const now = new Set(after.map((x) => x.id));
  for (const x of after) {
    const prev = old.get(x.id);
    if (!prev) out.push(`${what}: se agregó ${name(x) || 'uno sin nombre'}`);
    else if (!same(prev, x)) out.push(`${name(x) || 'Sin nombre'}: ${detail(prev, x).join(', ') || 'cambios'}`);
  }
  before.filter((x) => !now.has(x.id)).forEach((x) => out.push(`${what}: se eliminó ${name(x) || 'uno sin nombre'}`));
  const order = (l: T[], other: Set<string>) => l.filter((x) => other.has(x.id)).map((x) => x.id);
  if (!same(order(before, now), order(after, new Set(old.keys())))) out.push(`${what}: nuevo orden`);
  return out;
}

export function changes(a: Content, b: Content): string[] {
  const es = (x: Bi) => tr(x, 'es');
  const out = [
    ...listChanges(a.products, b.products, (p) => es(p.name), (p, q) => [
      ...(p.price !== q.price ? [`precio ${priceChange(p.price, q.price)}`] : []),
      ...(p.available !== q.available ? [q.available ? 'se vuelve a hornear' : 'en pausa'] : []),
      ...(p.goneOn !== q.goneOn ? [q.goneOn ? 'se acabó hoy' : 'hay otra vez'] : []),
      ...(!same(p.days, q.days) ? ['días'] : []),
      ...(p.time !== q.time ? [`sale a las ${q.time}`] : []),
      ...(!same(p.image, q.image) ? ['foto'] : []),
      ...(!same([p.name, p.description], [q.name, q.description]) ? ['textos'] : []),
    ], 'Pan'),
    ...listChanges(a.cakes.sizes, b.cakes.sizes, (x) => es(x.name), (p, q) => [...(p.price !== q.price ? [`precio ${priceChange(p.price, q.price)}`] : []), ...(p.portions !== q.portions ? ['porciones'] : []), ...(!same(p.name, q.name) ? ['nombre'] : [])], 'Tamaño de torta'),
    ...listChanges(a.cakes.flavors, b.cakes.flavors, (x) => es(x.name), (p, q) => [...(p.extra !== q.extra ? ['precio'] : []), ...(p.cover !== q.cover ? ['cubierta'] : []), ...(!same(p.name, q.name) ? ['nombre'] : [])], 'Sabor de torta'),
    ...listChanges(a.promos, b.promos, (p) => es(p.name), (p, q) => [
      ...(p.on !== q.on ? [q.on ? 'encendida' : 'apagada'] : []),
      ...(p.percent !== q.percent ? [`${p.percent} % → ${q.percent} %`] : []),
      ...(p.start !== q.start || p.end !== q.end ? ['fechas'] : []),
      ...(!same(p.productIds, q.productIds) ? ['panes'] : []),
      ...(!same([p.name, p.text], [q.name, q.text]) ? ['textos'] : []),
    ], 'Promo'),
    ...listChanges(a.faq, b.faq, (f) => es(f.q), () => ['texto'], 'Pregunta'),
    ...listChanges(a.closures, b.closures, (c) => `Cerrado el ${c.date}`, () => [], 'Día cerrado'),
  ];
  if (!same(a.notice, b.notice)) out.push(a.notice.on !== b.notice.on ? `Aviso de arriba: ${b.notice.on ? 'encendido' : 'apagado'}` : 'Aviso de arriba: texto');
  if (a.cakes.on !== b.cakes.on) out.push(`Encargos de tortas: ${b.cakes.on ? 'encendidos' : 'apagados'}`);
  if (a.cakes.lead !== b.cakes.lead) out.push(`Anticipación para tortas: ${b.cakes.lead} días`);
  if (!same([a.cakes.title, a.cakes.text], [b.cakes.title, b.cakes.text])) out.push('Textos de las tortas');
  if (!same(a.hours, b.hours)) out.push('Horario de la semana');
  if (!same(a.business, b.business)) out.push('Datos de contacto');
  if (!same(a.hero, b.hero)) out.push('Portada');
  if (!same(a.story, b.story)) out.push('Nuestra historia');
  return out;
}
