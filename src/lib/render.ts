// Las partes de la web que dependen del contenido del dueño, como HTML.
// Astro las usa al construir la página (buena para Google) y el navegador las vuelve a usar
// cuando hay contenido más nuevo o en la vista previa del panel. Todo texto pasa por esc().
import { ui } from '../i18n/ui';
import { batches, breadOn, cents, dayNames, groupHours, localNow, money, openState, priceOf, promosOn, sellingDays, tr, weekdayOf } from './rules';
import type { Content, Img, Lang, Product, Promo } from './types';

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const plus = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

function picture(img: Img | null, sizes: string, attrs = 'loading="lazy" decoding="async"') {
  if (!img) return '<span class="nophoto" aria-hidden="true"></span>';
  const set = img.small ? ` srcset="${esc(img.small)} 420w, ${esc(img.src)} 820w" sizes="${sizes}"` : '';
  return `<img class="${img.cutout ? 'cutout' : 'cover'}" src="${esc(img.src)}"${set} alt="" ${attrs}>`;
}

export interface Ctx {
  content: Content;
  lang: Lang;
  now: Date;
  /** Día elegido para retirar. Si falta o ya pasó, el primero en que se atiende. */
  day?: string;
}

const format = (iso: string, lang: Lang, o: Intl.DateTimeFormatOptions) =>
  iso ? new Intl.DateTimeFormat(lang === 'es' ? 'es-EC' : 'en-US', { ...o, timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`)) : '';
/** "martes, 22 de diciembre" */
export const longDate = (iso: string, lang: Lang) => format(iso, lang, { weekday: 'long', day: 'numeric', month: 'long' });
const dayMonth = (iso: string, lang: Lang) => format(iso, lang, { day: 'numeric', month: 'long' });

export function dayOf({ content, now, day }: Ctx) {
  const days = sellingDays(content, now);
  return days.find((d) => d.date === day)?.date ?? days[0]?.date ?? '';
}

/** "hoy", "mañana" o "el jueves": para decir de qué día son los panes. */
function dayWord(ctx: Ctx, date: string) {
  const t = ui[ctx.lang];
  const inDays = sellingDays(ctx.content, ctx.now).find((d) => d.date === date)?.inDays;
  const name = dayNames[ctx.lang][weekdayOf(date)];
  return inDays === 0 ? t.today : inDays === 1 ? t.tomorrow : ctx.lang === 'es' ? `el ${name.toLowerCase()}` : name;
}
export { dayWord };

const priceHtml = (p: Product, promos: Promo[], lang: Lang) => {
  const { base, final } = priceOf(p, promos);
  return final < base
    ? `<s><span class="visually-hidden">${ui[lang].before} </span>${money(base)}</s> <strong><span class="visually-hidden">${ui[lang].now} </span>${money(final)}</strong>`
    : `<strong>${money(base)}</strong>`;
};

export const regions = {
  brand: ({ content }: Ctx) => esc(content.business.name),

  notice: ({ content, lang }: Ctx) => {
    const text = tr(content.notice.text, lang);
    return content.notice.on && text ? `<p class="notice"><span class="wrap">${esc(text)}</span></p>` : '';
  },

  hero: ({ content, lang }: Ctx) => `<h1>${esc(tr(content.hero.title, lang))}</h1><p>${esc(tr(content.hero.lead, lang))}</p>`,

  status: ({ content, lang, now }: Ctx) => {
    const t = ui[lang];
    const s = openState(content, now);
    const reason = s.closure ? tr(s.closure.reason, lang) : '';
    let detail = '';
    if (s.open) detail = `${t.until} ${s.time}`;
    else if (s.time) {
      detail = s.inDays === 0 ? `${t.opensToday} ${s.time}` : s.inDays === 1 ? `${t.opensTomorrow} ${s.time}` : `${t.opens} ${lang === 'es' ? dayNames.es[s.weekday].toLowerCase() : dayNames.en[s.weekday]} ${t.at} ${s.time}`;
    }
    return `<i class="${s.open ? 'is-open' : ''}"></i><span><strong>${s.open ? t.openNow : t.closedNow}</strong> ${esc([reason, detail].filter(Boolean).join('. '))}</span>`;
  },

  // La mesa de la portada: hasta 8 panes de ese día. Los que se acabaron no salen.
  table: (ctx: Ctx) => {
    const { content, lang } = ctx;
    const day = dayOf(ctx);
    const promos = promosOn(content, day);
    return content.products.filter((p) => p.image && breadOn(p, day) === 'si').slice(0, 8)
      .map((p) => `<li><button type="button" data-add="${p.id}" aria-label="${ui[lang].addTo} ${esc(tr(p.name, lang))}, ${money(priceOf(p, promos).final)}"><span class="bread">${picture(p.image, '(min-width: 900px) 24vw, 44vw', 'fetchpriority="high"')}</span><span class="ticket"><b>${esc(tr(p.name, lang))}</b> ${money(priceOf(p, promos).final)}</span></button></li>`)
      .join('');
  },

  days: (ctx: Ctx) => {
    const { content, lang, now } = ctx;
    const chosen = dayOf(ctx);
    return sellingDays(content, now)
      .map((d) => {
        const word = d.inDays === 0 ? ui[lang].today : d.inDays === 1 ? ui[lang].tomorrow : dayNames[lang][weekdayOf(d.date)];
        return `<button type="button" data-day="${d.date}" aria-pressed="${d.date === chosen}"><b>${word[0].toUpperCase()}${word.slice(1)}</b><span>${format(d.date, lang, { day: 'numeric', month: 'short' })}</span></button>`;
      })
      .join('');
  },

  counterTitle: (ctx: Ctx) => {
    const day = dayOf(ctx);
    return day ? ui[ctx.lang].counterTitle.replace('{day}', () => dayWord(ctx, day)) : ui[ctx.lang].noDays;
  },

  counter: (ctx: Ctx) => {
    const { content, lang, now } = ctx;
    const t = ui[lang];
    const day = dayOf(ctx);
    if (!day) return '';
    const local = localNow(now, content.business.timezone);
    const promos = promosOn(content, day);
    const groups = batches(content, day);
    if (!groups.length) return `<p class="none">${t.nothing}</p>`;
    return groups
      .map((g) => {
        const out = day === local.date && local.time >= g.time;
        return `<section class="batch${out ? ' is-out' : ''}"><header><h3><time>${g.time}</time></h3><p>${out ? t.ready : t.leaves}</p></header><ul>${g.products
          .map((p) => {
            const name = esc(tr(p.name, lang));
            const gone = breadOn(p, day) === 'se-acabo';
            const { promo } = priceOf(p, promos);
            return `<li class="loaf${gone ? ' is-gone' : ''}" data-product="${p.id}"><div class="loaf__photo">${picture(p.image, '(min-width: 1000px) 260px, 44vw')}${gone ? `<span class="tag tag--gone">${t.gone}</span>` : promo ? `<span class="tag">−${promo.percent} %</span>` : ''}</div>
              <h4>${name}</h4><p>${esc(tr(p.description, lang))}</p><div class="loaf__foot"><span class="price">${priceHtml(p, promos, lang)}</span>${gone ? '' : `<button type="button" class="add" data-add="${p.id}" aria-label="${t.addTo} ${name}">${plus}<span>${t.add}</span></button>`}</div></li>`;
          })
          .join('')}</ul></section>`;
      })
      .join('');
  },

  // Lo que no se hornea ese día, y cuándo sí.
  others: (ctx: Ctx) => {
    const { content, lang } = ctx;
    const day = dayOf(ctx);
    const list = day ? content.products.filter((p) => p.available && p.days.length && breadOn(p, day) === 'otro-dia') : [];
    const when = (p: Product) => {
      const names = [1, 2, 3, 4, 5, 6, 0].filter((d) => p.days.includes(d)).map((d) => (lang === 'es' ? dayNames.es[d].toLowerCase() : dayNames.en[d]));
      return new Intl.ListFormat(lang, { type: 'conjunction' }).format(names);
    };
    return list.length
      ? `<h3>${ui[lang].others}</h3><ul>${list.map((p) => `<li>${picture(p.image, '64px')}<span><b>${esc(tr(p.name, lang))}</b> ${when(p)}</span></li>`).join('')}</ul>`
      : '';
  },

  promo: (ctx: Ctx) => {
    const { content, lang, now } = ctx;
    const today = localNow(now, content.business.timezone).date;
    return promosOn(content, today)
      .map((p) => {
        const items = content.products.filter((x) => p.productIds.includes(x.id) && x.image && x.available).slice(0, 3);
        const year = p.end.slice(0, 4) === today.slice(0, 4) ? '' : `${lang === 'es' ? ' de' : ','} ${p.end.slice(0, 4)}`;
        return `<article class="promo"><p class="promo__off">−${p.percent} %</p><div><h2>${esc(tr(p.name, lang))}</h2><p>${esc(tr(p.text, lang))}</p><p class="promo__date">${ui[lang].promoUntil} ${dayMonth(p.end, lang)}${year}</p></div><div class="promo__photos">${items.map((x) => picture(x.image, '180px')).join('')}</div></article>`;
      })
      .join('');
  },

  cakeText: ({ content, lang }: Ctx) => `<h2>${esc(tr(content.cakes.title, lang))}</h2><p>${esc(tr(content.cakes.text, lang))}</p>`,

  cakeSizes: ({ content, lang }: Ctx) =>
    content.cakes.sizes
      .map((s) => `<label class="pick"><input type="radio" name="size" value="${s.id}"><span><b>${esc(tr(s.name, lang))}</b><small>${s.portions} ${ui[lang].portions}</small><em>${money(cents(s.price))}</em></span></label>`)
      .join(''),

  cakeFlavors: ({ content, lang }: Ctx) =>
    content.cakes.flavors
      .map((f) => `<label class="pick pick--flavor"><input type="radio" name="flavor" value="${f.id}"><span><i class="k-${f.cover}"></i><b>${esc(tr(f.name, lang))}</b>${f.extra ? `<em>+${money(cents(f.extra))}</em>` : ''}</span></label>`)
      .join(''),

  story: ({ content, lang }: Ctx) => `<h2>${esc(tr(content.story.title, lang))}</h2>${tr(content.story.text, lang).split(/\n+/).map((p) => `<p>${esc(p)}</p>`).join('')}`,

  faq: ({ content, lang }: Ctx) =>
    content.faq.filter((f) => tr(f.q, lang) && tr(f.a, lang)).map((f) => `<details><summary>${esc(tr(f.q, lang))}${plus}</summary><p>${esc(tr(f.a, lang))}</p></details>`).join(''),

  hours: ({ content, lang, now }: Ctx) => {
    const t = ui[lang];
    const n = dayNames[lang];
    const low = (s: string) => (lang === 'es' ? s.toLowerCase() : s);
    const rows = groupHours(content.hours).map((g) => `<div><dt>${g.from === g.to ? n[g.from] : `${n[g.from]} ${t.to} ${low(n[g.to])}`}</dt><dd>${g.day.closed ? t.closed : `${g.day.open} – ${g.day.close}`}</dd></div>`);
    const today = localNow(now, content.business.timezone).date;
    const special = content.closures.filter((c) => c.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4)
      .map((c) => `<div class="special"><dt>${dayMonth(c.date, lang)}${tr(c.reason, lang) ? ` (${esc(tr(c.reason, lang))})` : ''}</dt><dd>${t.closed}</dd></div>`);
    return rows.concat(special).join('');
  },

  contact: ({ content, lang }: Ctx) => {
    const t = ui[lang];
    const b = content.business;
    const link = (href: string, text: string) => `<a href="${esc(href)}"${href.startsWith('https') ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(text)}</a>`;
    return [
      `<p>${esc(tr(b.address, lang))}</p>`,
      tr(b.delivery, lang) && `<p>${esc(tr(b.delivery, lang))}</p>`,
      b.mapUrl && `<p>${link(b.mapUrl, t.map)}</p>`,
      b.email && `<p>${link(`mailto:${b.email}`, b.email)}</p>`,
      b.instagram && `<p>${link(`https://instagram.com/${b.instagram}`, `@${b.instagram}`)}</p>`,
      `<a class="btn" href="https://wa.me/${b.whatsapp}" target="_blank" rel="noopener noreferrer">${t.write}</a>`,
    ].filter(Boolean).join('');
  },
} satisfies Record<string, (ctx: Ctx) => string>;

export type RegionName = keyof typeof regions;
