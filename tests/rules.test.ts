import { describe, expect, it } from 'vitest';
import factory from '../src/data/contenido.json';
import { priceChange, batches, breadOn, cakeDay, cakePrice, changes, clean, firstCakeDay, groupHours, localNow, openState, priceOf, problems, promoState, promosOn, sellingDays, tr } from '../src/lib/rules';

const content = () => clean(structuredClone(factory));
const at = (iso: string) => new Date(iso); // Ecuador = UTC-5

describe('contenido de fábrica', () => {
  it('pasa la limpieza sin perder nada y no tiene problemas', () => {
    expect(clean(factory)).toEqual(factory);
    expect(problems(content())).toEqual([]);
  });
});

describe('promos', () => {
  const promo = { ...content().promos[0], start: '2026-12-24', end: '2026-12-25', percent: 15 };
  it('vale desde el primer minuto hasta el último del día en Cuenca', () => {
    const c = { ...content(), promos: [promo] };
    expect(promosOn(c, localNow(at('2026-12-24T04:59:00Z'), c.business.timezone).date)).toHaveLength(0); // 23:59 del 23
    expect(promosOn(c, localNow(at('2026-12-24T05:00:00Z'), c.business.timezone).date)).toHaveLength(1);
    expect(promosOn(c, localNow(at('2026-12-26T04:59:00Z'), c.business.timezone).date)).toHaveLength(1);
    expect(promosOn(c, localNow(at('2026-12-26T05:00:00Z'), c.business.timezone).date)).toHaveLength(0);
  });
  it('dice su estado', () => {
    expect(promoState(promo, '2026-12-20')).toBe('programada');
    expect(promoState(promo, '2026-12-26')).toBe('terminada');
    expect(promoState({ ...promo, on: false }, '2026-12-24')).toBe('apagada');
  });
  it('usa el mejor descuento y no los suma', () => {
    const p = { ...content().products[0], id: 'x', price: 9.99 };
    const a = { ...promo, productIds: ['x'], percent: 10 };
    const b = { ...promo, productIds: ['x'], percent: 25 };
    expect(priceOf(p, [a, b])).toMatchObject({ base: 999, final: 749, promo: b });
    expect(priceOf(p, [])).toMatchObject({ final: 999, promo: null });
  });
});

describe('horario', () => {
  it('usa la hora de Cuenca y no la de quien visita', () => {
    expect(localNow(at('2026-12-22T02:00:00Z'), 'America/Guayaquil')).toEqual({ date: '2026-12-21', time: '21:00', weekday: 1 });
  });
  it('abierto, antes de abrir, después de cerrar y día cerrado', () => {
    const c = content();
    expect(openState(c, at('2026-12-22T16:00:00Z'))).toMatchObject({ open: true, time: '19:30' });
    expect(openState(c, at('2026-12-22T11:00:00Z'))).toMatchObject({ open: false, time: '06:30', inDays: 0 });
    expect(openState(c, at('2026-12-27T19:00:00Z'))).toMatchObject({ open: false, inDays: 1, weekday: 1 }); // domingo tarde → lunes
  });
  it('respeta los días cerrados especiales', () => {
    const c = { ...content(), closures: [{ id: 'n', date: '2026-12-25', reason: { es: 'Navidad', en: '' } }] };
    const s = openState(c, at('2026-12-25T16:00:00Z'));
    expect(s).toMatchObject({ open: false, inDays: 1, weekday: 6 });
    expect(s.closure?.reason.es).toBe('Navidad');
  });
  it('no se cuelga si nunca abre', () => {
    const c = { ...content(), hours: content().hours.map((d) => ({ ...d, closed: true })) };
    expect(openState(c, new Date())).toMatchObject({ open: false, time: null });
  });
  it('junta días iguales', () => {
    expect(groupHours(content().hours).map((g) => [g.from, g.to])).toEqual([[1, 6], [0, 0]]);
  });
});

describe('el pan de cada día', () => {
  const c = content();
  const lazo = c.products.find((p) => p.id === 'lazo')!;
  const centeno = c.products.find((p) => p.id === 'centeno')!; // lunes, miércoles y viernes
  it('respeta los días de horneado', () => {
    expect(breadOn(centeno, '2026-12-21')).toBe('si');
    expect(breadOn(centeno, '2026-12-22')).toBe('otro-dia');
    expect(breadOn({ ...centeno, available: false }, '2026-12-21')).toBe('otro-dia');
  });
  it('lo que se acabó hoy vuelve solo al día siguiente', () => {
    const p = { ...lazo, goneOn: '2026-12-21' };
    expect(breadOn(p, '2026-12-21')).toBe('se-acabo');
    expect(breadOn(p, '2026-12-22')).toBe('si');
  });
  it('junta por hora, en orden, y deja lo acabado al final', () => {
    const x = content();
    x.products[0].goneOn = '2026-12-21';
    const g = batches(x, '2026-12-21');
    expect(g.map((b) => b.time)).toEqual(['06:30', '10:00', '16:00']);
    expect(g[0].products.at(-1)!.id).toBe('hogaza');
  });
  it('ofrece solo días abiertos, y hoy hasta la hora de cierre', () => {
    const days = (iso: string) => sellingDays(c, at(iso)).map((d) => d.date);
    expect(days('2026-12-24T15:00:00Z').slice(0, 2)).toEqual(['2026-12-24', '2026-12-26']); // Navidad cerrado
    expect(days('2026-12-25T00:30:00Z')[0]).toBe('2026-12-26'); // 19:30 del 24: ya cerró
    expect(sellingDays({ ...c, hours: c.hours.map((h) => ({ ...h, closed: true })) }, at('2026-12-24T15:00:00Z'))).toEqual([]);
  });
});

describe('tortas por encargo', () => {
  const c = content();
  it('pide anticipación y salta los días cerrados', () => {
    expect(firstCakeDay(c, at('2026-12-21T15:00:00Z'))).toBe('2026-12-23');
    expect(firstCakeDay(c, at('2026-12-23T15:00:00Z'))).toBe('2026-12-26');
    expect(cakeDay(c, at('2026-12-21T15:00:00Z'), '2026-12-22')).toBe('pronto');
    expect(cakeDay(c, at('2026-12-21T15:00:00Z'), '2026-12-25')).toBe('cerrado');
    expect(cakeDay(c, at('2026-12-21T15:00:00Z'), '2026-12-26')).toBe('ok');
    expect(cakeDay(c, at('2026-12-21T15:00:00Z'), '')).toBe('pronto');
  });
  it('suma tamaño y sabor en centavos exactos', () => {
    expect(cakePrice({ ...c.cakes.sizes[0], price: 14.1 }, { ...c.cakes.flavors[0], extra: 2.2 })).toBe(1630);
  });
});

describe('limpieza', () => {
  it('no revienta con basura', () => {
    for (const x of [null, undefined, 3, 'x', [], { products: 'x', hours: [null], faq: [5], cakes: 7 }, { products: [{ id: 'a', days: 'x', time: 9 }], cakes: { sizes: [null], flavors: 'x', lead: -4 } }]) expect(clean(x).hours).toHaveLength(7);
  });
  it('corta enlaces y fotos peligrosas', () => {
    const c = clean({
      business: { mapUrl: 'javascript:alert(1)', instagram: 'a"><b', whatsapp: '+593 99-123', timezone: 'Marte/Uno' },
      products: [{ id: 'a"b', image: { src: 'data:image/svg+xml;base64,AAAA' } }, { id: 'c', image: { src: '/img/../x' } }, { id: 'd', image: { src: 'https://x.co/a.webp" onerror="x' } }],
    });
    expect(c.business).toMatchObject({ mapUrl: '', instagram: 'ab', whatsapp: '59399123', timezone: 'America/Guayaquil' });
    expect(c.products.map((p) => [p.id, p.image])).toEqual([['ab', null], ['c', null], ['d', null]]);
  });
  it('usa el otro idioma si falta una traducción', () => {
    expect(tr({ es: 'Hola', en: ' ' }, 'en')).toBe('Hola');
  });
});

describe('antes de publicar', () => {
  it('encuentra los errores comunes', () => {
    const c = content();
    c.products[0].price = 0;
    c.products[1].days = [];
    c.cakes.sizes[0].price = 0;
    c.promos[0].end = '2026-01-01';
    c.business.whatsapp = '099';
    c.hours[2].close = '06:00';
    c.products.forEach((p) => (p.days = p.days.filter((d) => d !== 2)));
    expect(problems(c).map((p) => p.section)).toEqual(['panes', 'panes', 'tortas', 'promos', 'horario', 'horario']);
  });
  it('avisa si un pan sale después de cerrar', () => {
    const c = content();
    c.products.find((p) => p.id === 'canela')!.days.push(0);
    expect(problems(c)).toMatchObject([{ section: 'panes', id: 'canela' }]);
    expect(problems(c)[0].text).toContain('domingo');
  });
  it('cuenta en palabras qué cambió', () => {
    const a = content();
    const b = content();
    expect(changes(a, b)).toEqual([]);
    b.products[0].price = 7;
    b.products[1].goneOn = '2026-12-22';
    b.products[2].time = '17:00';
    b.cakes.lead = 3;
    b.products.splice(4, 1);
    b.notice.on = true;
    expect(changes(a, b)).toEqual([
      'Hogaza de masa madre: precio $4.50 → $7.00', 'Medialuna de mantequilla: se acabó hoy', 'Rollo de canela: sale a las 17:00', 'Pan: se eliminó Baguette', 'Aviso de arriba: encendido', 'Anticipación para tortas: 3 días',
    ]);
    const o = content();
    o.products.reverse();
    expect(changes(a, o)).toEqual(['Pan: nuevo orden']);
  });
});

describe('un precio que salta mucho', () => {
  it('avisa si parece que faltó el punto', () => {
    expect(priceChange(12.5, 1250)).toContain('revisa el punto');
    expect(priceChange(12.5, 1.25)).toContain('revisa el punto');
  });
  it('no molesta con un cambio normal ni con un producto nuevo', () => {
    expect(priceChange(12.5, 14)).toBe('$12.50 → $14.00');
    expect(priceChange(0, 14)).toBe('$0.00 → $14.00');
  });
});
