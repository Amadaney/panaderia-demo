import { describe, expect, it } from 'vitest';
import factory from '../src/data/contenido.json';
import { cakeUrl, known, lines, orderUrl, setQty, sum } from '../src/lib/cart';
import { regions, type RegionName } from '../src/lib/render';
import { changes, clean, problems } from '../src/lib/rules';
import { isExample } from '../src/scripts/demo';

const now = new Date('2026-12-22T15:00:00Z');
const base = () => clean(structuredClone(factory));

describe('lo que se dibuja en la web', () => {
  it('ningún texto del panel puede meter HTML', () => {
    const c = base();
    const evil = '"><img src=x onerror=alert(1)><script>x</script>';
    const b = { es: evil, en: evil };
    c.products[0].name = c.products[0].description = b;
    c.cakes.title = c.cakes.text = c.cakes.sizes[0].name = c.cakes.flavors[0].name = c.promos[0].name = c.promos[0].text = c.hero.title = c.hero.lead = b;
    c.story.title = c.story.text = c.faq[0].q = c.faq[0].a = c.business.address = c.business.delivery = b;
    c.notice = { on: true, text: b };
    c.business.name = c.business.email = c.business.instagram = evil;
    c.business.mapUrl = 'javascript:alert(1)';
    const html = (Object.keys(regions) as RegionName[]).map((r) => regions[r]({ content: clean(c), lang: 'es', now })).join('');
    expect(html).not.toMatch(/<script|<img src=x|javascript:/);
  });
  it('un pan que se acabó sale de la mesa y no se puede agregar', () => {
    const c = base();
    c.products.forEach((p) => (p.goneOn = '2026-12-22'));
    const ctx = { content: c, lang: 'es' as const, now };
    expect(regions.counter(ctx)).toContain('Se acabó');
    expect(regions.counter(ctx) + regions.table(ctx)).not.toContain('data-add');
    expect(regions.table({ ...ctx, day: '2026-12-23' })).toContain('data-add');
  });
  it('un día que ya pasó o está cerrado cae en el primero posible', () => {
    const html = regions.days({ content: base(), lang: 'es', now, day: '2026-12-25' });
    expect(html).toContain('data-day="2026-12-22" aria-pressed="true"');
    expect(html).not.toContain('2026-12-25');
  });
  it('sin días abiertos no revienta', () => {
    const c = base();
    c.hours.forEach((h) => (h.closed = true));
    for (const r of Object.keys(regions) as RegionName[]) expect(() => regions[r]({ content: c, lang: 'es', now })).not.toThrow();
  });
  it('sin promos activas no dibuja el bloque', () => {
    const c = base();
    c.promos.forEach((p) => (p.on = false));
    expect(regions.promo({ content: c, lang: 'es', now }).trim()).toBe('');
  });
  it('sin inglés, la web en inglés usa el español', () => {
    const c = base();
    c.hero.title = { es: 'Solo español', en: '' };
    expect(regions.hero({ content: c, lang: 'en', now })).toContain('Solo español');
  });
});

describe('el pedido', () => {
  const day = '2026-12-22';
  it('cobra el precio con promo y lo manda al WhatsApp del panel', () => {
    const c = base();
    c.business.whatsapp = '12025550199';
    const list = lines(setQty({}, 'canela', 2), c, 'es', day);
    expect(sum(list, 'total')).toBe(256);
    const url = orderUrl(list, c, 'es', { name: 'Ana & José', day, home: true, address: 'Calle 5 & Loja', note: '¿Con café?' });
    expect(decodeURIComponent(url)).toContain('Dirección: Calle 5 & Loja');
    expect(decodeURIComponent(orderUrl(list, c, 'es', { name: 'Ana & José', day, home: false, address: 'Calle 5 & Loja', note: '¿Con café?' }))).not.toContain('Calle 5');
    expect(url).toContain('12025550199');
    expect(decodeURIComponent(url)).toMatch(/Ana & José/);
    expect(decodeURIComponent(url)).toMatch(/martes,? 22 de diciembre/);
  });
  it('la promo se calcula con el día de retiro', () => {
    const c = base();
    c.promos[0].end = '2026-12-22';
    expect(sum(lines({ canela: 1 }, c, 'es', '2026-12-23'), 'total')).toBe(160);
  });
  it('lo que no sale ese día se queda en la lista, sin cobrarse ni enviarse', () => {
    const c = base();
    const list = lines({ centeno: 1, lazo: 2 }, c, 'es', day);
    expect(list.map((l) => l.ok)).toEqual([false, true]);
    expect(sum(list, 'qty')).toBe(2);
    expect(decodeURIComponent(orderUrl(list, c, 'es', { name: 'A', day, home: false, address: '', note: '' }))).not.toContain('centeno');
  });
  it('olvida panes que ya no existen y cantidades dañadas', () => {
    expect(known({ lazo: 2, fantasma: 1, crema: -3, dona: 1.5 }, base())).toEqual({ lazo: 2 });
  });
  it('el encargo de torta lleva todo', () => {
    const c = base();
    const text = decodeURIComponent(cakeUrl(c, 'es', { size: c.cakes.sizes[1], flavor: c.cakes.flavors[2], message: 'Feliz 30, Pao', day: '2026-12-26', name: 'Leo' }));
    for (const x of ['Mediana (15 porciones)', 'Chocolate', 'Feliz 30, Pao', '26 de diciembre', '$27.00', 'Leo']) expect(text).toContain(x);
  });
});

describe('antes de publicar', () => {
  it('el contenido de fábrica no tiene errores', () => expect(problems(base())).toEqual([]));
  it('un pan vacío bloquea y dice cuál abrir', () => {
    const c = base();
    c.products.unshift({ ...c.products[0], id: 'nuevo', name: { es: '', en: '' }, price: 0 });
    expect(problems(c).every((x) => x.id === 'nuevo')).toBe(true);
    expect(changes(base(), c)).toEqual(['Pan: se agregó uno sin nombre']);
  });
});

describe('modo demo de WhatsApp', () => {
  it('reconoce el número de ejemplo y se apaga con uno real', () => {
    expect(isExample(`https://wa.me/${base().business.whatsapp}?text=Hola`)).toBe(true);
    expect(isExample('https://wa.me/12025550147')).toBe(true);
    expect(isExample('https://wa.me/12025551234?text=Hola')).toBe(false);
    expect(isExample('https://wa.me/593000000000')).toBe(false);
  });
});
