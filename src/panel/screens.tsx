// Las pantallas del panel. Todas reciben el borrador y avisan con set(nuevoBorrador).
import { useState } from 'preact/hooks';
import { breadOn, dayNames, isOpenDay, localNow, money, openState, plain, priceOf, promoState, promosOn, tr } from '../lib/rules';
import { covers, type CakeFlavor, type CakeSize, type Content, type Img, type Product, type Promo } from '../lib/types';
import type { Version } from '../lib/store';
import { BiField, Card, Field, Moves, Photo, PriceInput, Switch, Thumb, moved, newId, swap } from './fields';

export interface Screen {
  c: Content;
  set: (c: Content) => void;
  upload: (b: Blob, cutout: boolean) => Promise<Img>;
  go: (tab: string, open?: string) => void;
  opened?: string;
}
const name = (p: { name: { es: string; en: string } }) => tr(p.name, 'es') || 'Sin nombre';
const week = [1, 2, 3, 4, 5, 6, 0];
const todayOf = (c: Content) => localNow(new Date(), c.business.timezone).date;
/** "todos los días", "lun, mié y vie" */
const daysText = (days: number[]) => (days.length === 7 ? 'todos los días' : days.length ? week.filter((d) => days.includes(d)).map((d) => dayNames.es[d].slice(0, 3).toLowerCase()).join(', ') : 'sin días');

export function Home({ c, set, go }: Screen) {
  const s = openState(c, new Date());
  const today = todayOf(c);
  const baked = isOpenDay(c, today) ? c.products.filter((p) => breadOn(p, today) !== 'otro-dia').sort((a, b) => a.time.localeCompare(b.time)) : [];
  const gone = baked.filter((p) => p.goneOn === today).length;
  const promos = promosOn(c, today).length;
  const next = c.promos.filter((p) => promoState(p, today) === 'programada').length;
  return (
    <>
      <h1>Hoy en tu web</h1>
      <div class="tiles">
        <button type="button" onClick={() => go('horario')}><b>{s.open ? 'Abierto' : 'Cerrado'}</b><span>{s.open ? `Hasta las ${s.time}` : s.time ? `Abre ${s.inDays === 0 ? 'hoy' : s.inDays === 1 ? 'mañana' : `el ${dayNames.es[s.weekday].toLowerCase()}`} a las ${s.time}` : 'Sin horario'}</span></button>
        <button type="button" onClick={() => go('panes')}><b>{baked.length - gone}</b><span>{baked.length - gone === 1 ? 'pan disponible hoy' : 'panes disponibles hoy'}</span></button>
        <button type="button" onClick={() => go('promos')}><b>{promos}</b><span>{promos === 1 ? 'promo activa' : 'promos activas'}{next ? `, ${next} por empezar` : ''}</span></button>
      </div>
      <Card title="¿Qué se acabó hoy?">
        <p class="hint">{baked.length ? 'Apaga lo que ya no tienes y publica. Mañana vuelve solo, no tienes que encenderlo.' : 'Hoy no hay panes en la lista: la panadería está cerrada o nada se hornea este día.'}</p>
        {baked.length > 0 && <ul class="quick">{baked.map((p) => (
          <li key={p.id}><Switch label={`${name(p)}, ${p.time}`} on={p.goneOn !== today} onChange={(on) => set({ ...c, products: swap(c.products, { ...p, goneOn: on ? '' : today }) })} /></li>
        ))}</ul>}
      </Card>
      <Card title="Aviso arriba de la web">
        <Switch label="Mostrar el aviso" on={c.notice.on} onChange={(on) => set({ ...c, notice: { ...c.notice, on } })} />
        <BiField label="Texto del aviso" max={160} value={c.notice.text} onInput={(text) => set({ ...c, notice: { ...c.notice, text } })} />
      </Card>
    </>
  );
}

export function Breads({ c, set, go, upload, opened }: Screen) {
  const [q, setQ] = useState('');
  const p = c.products.find((x) => x.id === opened);
  const put = (x: Product) => set({ ...c, products: swap(c.products, x) });

  if (p) {
    const price = priceOf(p, promosOn(c, todayOf(c)));
    return (
      <>
        <button type="button" class="b b--text back" onClick={() => go('panes')}>← Todos los panes</button>
        <h1>{name(p)}</h1>
        <Card title="Lo básico">
          <Photo label="Foto" value={p.image} upload={upload} onChange={(image) => put({ ...p, image })} />
          <BiField label="Nombre" max={90} value={p.name} onInput={(v) => put({ ...p, name: v })} />
          <BiField label="Descripción" max={300} long help="Peso, relleno o ingredientes. Una frase." value={p.description} onInput={(description) => put({ ...p, description })} />
          <PriceInput label="Precio en dólares" value={p.price} onInput={(v) => put({ ...p, price: v })} />
          {price.promo && <p class="hint">Con la promo "{name(price.promo)}" se vende a {money(price.final)}.</p>}
        </Card>
        <Card title="Cuándo sale del horno">
          <fieldset class="weekdays"><legend>Días</legend>{week.map((d) => {
            const on = p.days.includes(d);
            return <label key={d}><input type="checkbox" checked={on} onChange={() => put({ ...p, days: on ? p.days.filter((x) => x !== d) : [...p.days, d].sort() })} /><span>{dayNames.es[d].slice(0, 3)}<span class="sr">{dayNames.es[d].slice(3)}</span></span></label>;
          })}</fieldset>
          <Field label="Hora" type="time" help="Los panes con la misma hora salen juntos en la web." value={p.time} onInput={(time) => time && put({ ...p, time })} />
          <Switch label={p.available ? 'Se está horneando' : 'En pausa: no sale en la web'} on={p.available} onChange={(available) => put({ ...p, available })} />
        </Card>
        <button type="button" class="b b--danger" onClick={() => {
          set({ ...c, products: c.products.filter((x) => x.id !== p.id), promos: c.promos.map((x) => ({ ...x, productIds: x.productIds.filter((i) => i !== p.id) })) });
          go('panes');
        }}>Eliminar pan</button>
      </>
    );
  }

  const add = () => {
    const id = newId();
    set({ ...c, products: [{ id, name: { es: '', en: '' }, description: { es: '', en: '' }, price: 0, image: null, days: [...week].sort(), time: '07:00', available: true, goneOn: '' }, ...c.products] });
    go('panes', id);
  };
  const list = c.products.map((x, i) => ({ x, i })).filter(({ x }) => plain(`${x.name.es} ${x.name.en}`).includes(plain(q)));
  return (
    <>
      <div class="row"><h1>Panes</h1><button type="button" class="b b--main" onClick={add}>Agregar pan</button></div>
      <p class="hint">Los 8 primeros de cada día, con foto, van sobre la mesa de la portada. Cambia el orden con las flechas: el primero y el segundo se ven más grandes.</p>
      <Field label="Buscar" type="search" value={q} onInput={setQ} />
      <ul class="list">{list.map(({ x, i }) => (
        <li key={x.id}>
          <button type="button" class="open" onClick={() => go('panes', x.id)}><Thumb img={x.image} /><span><b>{name(x)}</b><small>{x.available ? `${x.time}, ${daysText(x.days)}` : 'En pausa'}</small></span></button>
          <PriceInput hideLabel label={`Precio de ${name(x)}`} value={x.price} onInput={(price) => put({ ...x, price })} />
          <Switch state={x.available ? 'Se hornea' : 'En pausa'} label={`Hornear ${name(x)}`} on={x.available} onChange={(available) => put({ ...x, available })} />
          {!q && <Moves i={i} n={c.products.length} name={name(x)} move={(to) => set({ ...c, products: moved(c.products, i, to) })} />}
        </li>
      ))}</ul>
      {!list.length && <p class="hint">{q ? 'No hay panes con ese nombre.' : 'Todavía no tienes panes. Agrega el primero.'}</p>}
    </>
  );
}

const coverNames = { crema: 'Crema', chocolate: 'Chocolate', mora: 'Mora', manjar: 'Manjar' };

export function Cakes({ c, set }: Screen) {
  const k = c.cakes;
  const put = (v: Partial<typeof k>) => set({ ...c, cakes: { ...k, ...v } });
  const size = (v: CakeSize) => put({ sizes: swap(k.sizes, v) });
  const flavor = (v: CakeFlavor) => put({ flavors: swap(k.flavors, v) });
  return (
    <>
      <h1>Tortas por encargo</h1>
      <Card title="Encargos">
        <Switch label={k.on ? 'Recibiendo encargos' : 'Sin encargos: la sección no se ve'} on={k.on} onChange={(on) => put({ on })} />
        <Field label="Días de anticipación" inputMode="numeric" help="Con 2, quien escribe el lunes puede retirar desde el miércoles. La web no deja elegir días cerrados." value={String(k.lead)} onInput={(v) => put({ lead: Math.min(30, Number(v.replace(/\D/g, '')) || 0) })} />
        <BiField label="Título" max={90} value={k.title} onInput={(title) => put({ title })} />
        <BiField label="Texto" max={400} long value={k.text} onInput={(text) => put({ text })} />
      </Card>
      <Card title="Tamaños">
        <p class="hint">Ordénalos del más pequeño al más grande: la torta de la web crece en ese orden.</p>
        {k.sizes.map((x, i) => (
          <div class="sub" key={x.id}>
            <BiField label="Nombre del tamaño" max={40} value={x.name} onInput={(v) => size({ ...x, name: v })} />
            <div class="two">
              <Field label="Porciones" inputMode="numeric" value={x.portions ? String(x.portions) : ''} onInput={(v) => size({ ...x, portions: Math.min(999, Number(v.replace(/\D/g, '')) || 0) })} />
              <PriceInput label="Precio en dólares" value={x.price} onInput={(price) => size({ ...x, price })} />
            </div>
            <div class="row"><button type="button" class="b b--text" onClick={() => put({ sizes: k.sizes.filter((y) => y.id !== x.id) })}>Quitar tamaño</button><Moves i={i} n={k.sizes.length} name={name(x)} move={(to) => put({ sizes: moved(k.sizes, i, to) })} /></div>
          </div>
        ))}
        <button type="button" class="b" disabled={k.sizes.length >= 8} onClick={() => put({ sizes: [...k.sizes, { id: newId(), name: { es: '', en: '' }, portions: 0, price: 0 }] })}>Agregar tamaño</button>
      </Card>
      <Card title="Sabores">
        {k.flavors.map((x, i) => (
          <div class="sub" key={x.id}>
            <BiField label="Nombre del sabor" max={60} value={x.name} onInput={(v) => flavor({ ...x, name: v })} />
            <fieldset class="covers"><legend>Color de la cubierta</legend>{covers.map((v) => <label key={v}><input type="radio" name={`cover-${x.id}`} checked={x.cover === v} onChange={() => flavor({ ...x, cover: v })} /><img src={`/img/torta-${v}-480.webp`} alt="" width="56" height="56" /><span>{coverNames[v]}</span></label>)}</fieldset>
            <PriceInput label="Se suma al precio" value={x.extra} onInput={(extra) => flavor({ ...x, extra })} />
            <div class="row"><button type="button" class="b b--text" onClick={() => put({ flavors: k.flavors.filter((y) => y.id !== x.id) })}>Quitar sabor</button><Moves i={i} n={k.flavors.length} name={name(x)} move={(to) => put({ flavors: moved(k.flavors, i, to) })} /></div>
          </div>
        ))}
        <button type="button" class="b" disabled={k.flavors.length >= 12} onClick={() => put({ flavors: [...k.flavors, { id: newId(), name: { es: '', en: '' }, cover: 'crema', extra: 0 }] })}>Agregar sabor</button>
      </Card>
    </>
  );
}

const stateText = { activa: 'Activa', programada: 'Por empezar', terminada: 'Terminó', apagada: 'Apagada' };
const shortDate = (d: string) => (d ? new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)) : 'sin fecha');

export function Promos({ c, set, go, opened }: Screen) {
  const today = localNow(new Date(), c.business.timezone).date;
  const p = c.promos.find((x) => x.id === opened);
  const put = (x: Promo) => set({ ...c, promos: swap(c.promos, x) });

  if (p) {
    const all = p.productIds.length === c.products.length;
    return (
      <>
        <button type="button" class="b b--text back" onClick={() => go('promos')}>← Todas las promos</button>
        <div class="row"><h1>{name(p)}</h1><span class={`state s-${promoState(p, today)}`}>{stateText[promoState(p, today)]}</span></div>
        <Card title="La promo">
          <Switch label="Promo encendida" on={p.on} onChange={(on) => put({ ...p, on })} />
          <BiField label="Título" max={80} value={p.name} onInput={(v) => put({ ...p, name: v })} />
          <BiField label="Frase corta" max={200} value={p.text} onInput={(text) => put({ ...p, text })} />
          <Field label="Descuento en %" inputMode="numeric" value={p.percent ? String(p.percent) : ''} onInput={(v) => put({ ...p, percent: Math.min(90, Number(v.replace(/\D/g, '')) || 0) })} help="De 1 a 90. La web calcula el precio nuevo." />
          <div class="two">
            <Field label="Empieza" type="date" value={p.start} onInput={(start) => put({ ...p, start })} />
            <Field label="Termina" type="date" value={p.end} onInput={(end) => put({ ...p, end })} />
          </div>
          <p class="hint">Se enciende y se apaga sola en esas fechas, con la hora de tu negocio. Los dos días cuentan.</p>
        </Card>
        <Card title="Panes en promo">
          <button type="button" class="b" onClick={() => put({ ...p, productIds: all ? [] : c.products.map((x) => x.id) })}>{all ? 'Quitar todos' : 'Elegir todos'}</button>
          <ul class="quick">{c.products.map((x) => {
            const on = p.productIds.includes(x.id);
            const base = Math.round(x.price * 100);
            return <li key={x.id}><label class="check"><input type="checkbox" checked={on} onChange={() => put({ ...p, productIds: on ? p.productIds.filter((i) => i !== x.id) : [...p.productIds, x.id] })} /><span>{name(x)}</span><small>{money(base)}{on && p.percent > 0 ? ` → ${money(Math.round((base * (100 - p.percent)) / 100))}` : ''}</small></label></li>;
          })}</ul>
        </Card>
        <button type="button" class="b b--danger" onClick={() => { set({ ...c, promos: c.promos.filter((x) => x.id !== p.id) }); go('promos'); }}>Eliminar promo</button>
      </>
    );
  }
  return (
    <>
      <div class="row"><h1>Promos</h1><button type="button" class="b b--main" onClick={() => {
        const id = newId();
        set({ ...c, promos: [{ id, name: { es: '', en: '' }, text: { es: '', en: '' }, percent: 10, productIds: [], start: today, end: today, on: true }, ...c.promos] });
        go('promos', id);
      }}>Crear promo</button></div>
      <ul class="list">{c.promos.map((x) => (
        <li key={x.id}><button type="button" class="open" onClick={() => go('promos', x.id)}><span class="pct">{x.percent} %</span><span><b>{name(x)}</b><small>{shortDate(x.start)} al {shortDate(x.end)}</small></span></button>
          <span class={`state s-${promoState(x, today)}`}>{stateText[promoState(x, today)]}</span></li>
      ))}</ul>
      {!c.promos.length && <p class="hint">Crea una promo con fechas y descuento. La web cambia los precios sola.</p>}
    </>
  );
}

export function Schedule({ c, set }: Screen) {
  const b = c.business;
  const biz = (v: Partial<typeof b>) => set({ ...c, business: { ...b, ...v } });
  return (
    <>
      <h1>Horario y contacto</h1>
      <Card title="Horario de la semana">
        <ul class="week">{[1, 2, 3, 4, 5, 6, 0].map((w) => {
          const d = c.hours[w];
          const put = (v: Partial<typeof d>) => set({ ...c, hours: c.hours.map((x, i) => (i === w ? { ...x, ...v } : x)) });
          const time = (k: 'open' | 'close', label: string) => <input type="time" aria-label={`${dayNames.es[w]}, ${label}`} value={d[k]} onInput={(e) => { const v = (e.target as HTMLInputElement).value; if (v) put({ [k]: v }); }} />;
          return <li key={w}><Switch label={dayNames.es[w]} on={!d.closed} onChange={(on) => put({ closed: !on })} />{d.closed ? <span class="hint">Cerrado</span> : <span class="times">{time('open', 'abre')} a {time('close', 'cierra')}</span>}</li>;
        })}</ul>
      </Card>
      <Card title="Días cerrados">
        <p class="hint">Feriados o vacaciones. Ese día la web dice que está cerrado.</p>
        {c.closures.map((x) => {
          const put = (v: typeof x) => set({ ...c, closures: swap(c.closures, v) });
          return <div class="sub" key={x.id}><Field label="Fecha" type="date" value={x.date} onInput={(date) => put({ ...x, date })} /><BiField label="Motivo" max={90} value={x.reason} onInput={(reason) => put({ ...x, reason })} /><button type="button" class="b b--text" onClick={() => set({ ...c, closures: c.closures.filter((k) => k.id !== x.id) })}>Quitar este día</button></div>;
        })}
        <button type="button" class="b" onClick={() => set({ ...c, closures: [...c.closures, { id: newId(), date: '', reason: { es: '', en: '' } }] })}>Agregar día cerrado</button>
      </Card>
      <Card title="Contacto">
        <Field label="Nombre del negocio" max={60} value={b.name} onInput={(v) => biz({ name: v })} />
        <Field label="WhatsApp donde llegan los pedidos" inputMode="tel" max={16} help="Con código de país y solo números. En Ecuador: 5939 y ocho números más." value={b.whatsapp} onInput={(v) => biz({ whatsapp: v.replace(/\D/g, '') })} />
        <BiField label="Dirección" max={160} value={b.address} onInput={(address) => biz({ address })} />
        <Field label="Enlace de Google Maps" type="url" help="En Google Maps: Compartir, y copia el enlace." value={b.mapUrl} onInput={(mapUrl) => biz({ mapUrl })} />
        <BiField label="Entrega a domicilio" max={160} value={b.delivery} onInput={(delivery) => biz({ delivery })} />
        <Field label="Correo" type="email" max={120} value={b.email} onInput={(email) => biz({ email })} />
        <Field label="Usuario de Instagram" max={40} help="Sin la @. Déjalo vacío para no mostrarlo." value={b.instagram} onInput={(v) => biz({ instagram: v.replace(/[^\w.]/g, '') })} />
      </Card>
    </>
  );
}

export function Texts({ c, set }: Screen) {
  return (
    <>
      <h1>Textos de la web</h1>
      <Card title="Portada">
        <BiField label="Título" max={90} help="Corto se ve mejor: hasta 6 palabras." value={c.hero.title} onInput={(title) => set({ ...c, hero: { ...c.hero, title } })} />
        <BiField label="Texto" max={260} long value={c.hero.lead} onInput={(lead) => set({ ...c, hero: { ...c.hero, lead } })} />
      </Card>
      <Card title="Nuestro horno">
        <BiField label="Título" max={90} value={c.story.title} onInput={(title) => set({ ...c, story: { ...c.story, title } })} />
        <BiField label="Texto" max={900} long value={c.story.text} onInput={(text) => set({ ...c, story: { ...c.story, text } })} />
      </Card>
      <Card title="Preguntas frecuentes">
        {c.faq.map((f, i) => {
          const put = (v: typeof f) => set({ ...c, faq: swap(c.faq, v) });
          return <div class="sub" key={f.id}><BiField label="Pregunta" max={140} value={f.q} onInput={(q) => put({ ...f, q })} /><BiField label="Respuesta" max={600} long value={f.a} onInput={(a) => put({ ...f, a })} />
            <div class="row"><button type="button" class="b b--text" onClick={() => set({ ...c, faq: c.faq.filter((x) => x.id !== f.id) })}>Quitar pregunta</button><Moves i={i} n={c.faq.length} name="la pregunta" move={(to) => set({ ...c, faq: moved(c.faq, i, to) })} /></div></div>;
        })}
        <button type="button" class="b" disabled={c.faq.length >= 20} onClick={() => set({ ...c, faq: [...c.faq, { id: newId(), q: { es: '', en: '' }, a: { es: '', en: '' } }] })}>Agregar pregunta</button>
      </Card>
    </>
  );
}

export function History({ list, live, onRestore }: { list: Version[] | null; live: number; onRestore: (v: Version) => void }) {
  const when = (d: string) => new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d));
  return (
    <>
      <h1>Historial</h1>
      <p class="hint">Cada vez que publicas queda guardada una copia. Al volver a una, primero la ves como borrador.</p>
      {list === null ? <p class="hint">Cargando…</p> : !list.length ? <p class="hint">Todavía no has publicado cambios.</p> : (
        <ul class="list">{list.map((v) => <li key={v.version}><span class="open"><span><b>{when(v.date)}</b><small>{v.version === live ? 'Es la que se ve ahora' : `Versión ${v.version}`}</small></span></span>{v.version !== live && <button type="button" class="b" onClick={() => onRestore(v)}>Volver a esta</button>}</li>)}</ul>
      )}
    </>
  );
}
