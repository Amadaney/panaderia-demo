// Navegador: pone el contenido más nuevo, y maneja el día elegido, el pedido, la torta y vista previa del panel.
import { ui } from '../i18n/ui';
import { cakeUrl, known, lines, orderUrl, setQty, sum, type Cart } from '../lib/cart';
import { dayOf, dayWord, longDate, regions, type RegionName } from '../lib/render';
import { cakeDay, cakePrice, clean, firstCakeDay, money } from '../lib/rules';
import { onDemoPublish, readPublished } from '../lib/store';
import type { Content, Lang } from '../lib/types';
import { openWhatsApp, watchLinks } from './demo';

const $ = <T extends HTMLElement = HTMLElement>(s: string, from: ParentNode = document) => from.querySelector<T>(s)!;
const $$ = <T extends HTMLElement = HTMLElement>(s: string, from: ParentNode = document) => [...from.querySelectorAll<T>(s)];

const start = JSON.parse($('#site-data').textContent!) as { content: Content; lang: Lang; now: string };
const { lang } = start;
const t = ui[lang];
const factory = start.content;
let content = factory;
/** true dentro del panel: muestra el borrador y no abre WhatsApp. */
const preview = window.parent !== window && new URLSearchParams(location.search).has('vista-previa');
if (!preview) watchLinks();

/** Día de retiro elegido, AAAA-MM-DD. Vacío = el primero en que se atiende. */
let day = '';
const ctx = () => ({ content, lang, now: new Date(), day });

// ---------- Contenido ----------

const shown = new Map<string, string>();
for (const el of $$('[data-region]')) {
  const name = el.dataset.region as RegionName;
  shown.set(name, regions[name]({ content: factory, lang, now: new Date(start.now) }));
}

/** Vuelve a dibujar solo las partes que cambiaron. */
function paint() {
  const c = ctx();
  for (const el of $$('[data-region]')) {
    const name = el.dataset.region as RegionName;
    const html = regions[name](c);
    if (html === shown.get(name)) continue;
    el.innerHTML = html;
    shown.set(name, html);
  }
  document.title = `${content.business.name} · ${content.hero.title[lang] || content.hero.title.es}`;
  $$('[data-cakes], [data-cakes-link]').forEach((el) => (el.hidden = !content.cakes.on));
  paintCart();
  paintCake();
}

async function refresh() {
  try {
    content = (await readPublished())?.content ?? factory;
  } catch {
    /* sin internet o base caída: queda lo último que se construyó */
  }
  paint();
}

// ---------- Pedido ----------

const KEY = 'miga-y-lena:cart:v1';
const dialog = $<HTMLDialogElement>('[data-cart]');
const form = $<HTMLFormElement>('[data-cart-form]');
const nameInput = form.elements.namedItem('name') as unknown as HTMLInputElement;
const nameError = $('[data-name-error]');
const addressInput = form.elements.namedItem('address') as unknown as HTMLInputElement;
const addressError = $('[data-address-error]');
const undoBox = $('[data-undo]');
/** El pedido como estaba antes de quitar algo, por si fue sin querer. */
let beforeRemove: Cart | null = null;
let cart: Cart = {};
try {
  const saved = preview ? {} : JSON.parse(localStorage.getItem(KEY) ?? '{}');
  cart = saved?.items ?? {};
  day = typeof saved?.day === 'string' ? saved.day : '';
} catch {
  /* modo privado o dato dañado: empieza vacío */
}

function paintCart() {
  cart = known(cart, content);
  const c = ctx();
  const chosen = dayOf(c);
  if (!preview) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ day, items: cart }));
    } catch {
      /* el pedido sigue en memoria */
    }
  }
  const list = lines(cart, content, lang, chosen);
  const count = sum(list, 'qty');
  const total = money(sum(list, 'total'));
  const saved = sum(list, 'saved');
  $$('[data-count]').forEach((el) => (el.textContent = String(count)));
  $('[data-total]').textContent = $('[data-total-bar]').textContent = total;
  $('[data-saved-row]').hidden = !saved;
  $('[data-saved]').textContent = money(saved);
  $('[data-phonebar]').hidden = !count;
  document.documentElement.classList.toggle('has-bar', count > 0);
  $('[data-cart-empty]').hidden = list.length > 0;
  form.hidden = !list.length;
  $<HTMLButtonElement>('[data-cart-send]').disabled = !count;
  $('[data-cart-day]').textContent = longDate(chosen, lang);
  $('[data-cart-lines]').replaceChildren(
    ...list.map((l) => {
      const li = document.createElement('li');
      li.dataset.id = l.id;
      li.classList.toggle('is-off', !l.ok);
      li.innerHTML = `<span class="cart__img"></span><div><strong></strong><span class="cart__price"></span>
        <div class="qty" role="group"><button type="button" data-step="-1">−</button><output></output><button type="button" data-step="1">+</button></div></div>
        <button type="button" class="cart__rm" data-rm>${t.remove}</button>`;
      if (l.image) {
        const img = new Image();
        img.src = l.image.small ?? l.image.src;
        img.alt = '';
        img.className = l.image.cutout ? 'cutout' : 'cover';
        $('.cart__img', li).append(img);
      }
      $('strong', li).textContent = l.name;
      $('.cart__price', li).textContent = l.ok ? money(l.total) : t.notThatDay.replace('{day}', dayWord(c, chosen));
      $('output', li).textContent = String(l.qty);
      $('.qty', li).setAttribute('aria-label', `${t.qty}: ${l.name}`);
      $('[data-step="-1"]', li).setAttribute('aria-label', `${t.less} ${l.name}`);
      $('[data-step="1"]', li).setAttribute('aria-label', `${t.more} ${l.name}`);
      $('[data-rm]', li).setAttribute('aria-label', `${t.removeLabel} ${l.name}`);
      return li;
    }),
  );
}

$('[data-cart-lines]').addEventListener('click', (e) => {
  const button = (e.target as HTMLElement).closest('button');
  const id = button?.closest('li')?.dataset.id;
  if (!button || !id) return;
  const step = button.dataset.step;
  const before = cart;
  const label = $('strong', button.closest('li')!).textContent!;
  cart = setQty(cart, id, step ? (cart[id] ?? 0) + Number(step) : 0);
  paintCart();
  undoBox.hidden = id in cart;
  if (!undoBox.hidden) {
    beforeRemove = before;
    $('span', undoBox).textContent = t.undoText.replace('{name}', () => label);
    $('button', undoBox).focus();
    return;
  }
  // Al volver a dibujar la lista, el foco vuelve al mismo botón.
  ($(`[data-id="${id}"] [data-step="${step}"]`) ?? $('[data-cart-close]')).focus();
});
$('button', undoBox).addEventListener('click', () => {
  if (beforeRemove) cart = beforeRemove;
  undoBox.hidden = true;
  paintCart();
  $('[data-cart-lines] button').focus();
});

const needed = [[nameInput, nameError], [addressInput, addressError]] as const;
for (const [input, error] of needed) {
  input.addEventListener('input', () => {
    error.hidden = true;
    input.removeAttribute('aria-invalid');
  });
}
const wantsHome = () => new FormData(form).get('delivery') === 'home';
form.addEventListener('change', () => ($('[data-address]').hidden = !wantsHome()));
/** Marca lo que falta y lleva al primer cuadro vacío. */
function complete() {
  const empty = needed.filter(([input]) => !input.value.trim() && (input !== addressInput || wantsHome()));
  for (const [input, error] of empty) {
    error.hidden = false;
    input.setAttribute('aria-invalid', 'true');
  }
  empty[0]?.[0].focus();
  return !empty.length;
}
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!complete()) return;
  const name = nameInput.value.trim();
  if (preview) return;
  const f = new FormData(form);
  const href = orderUrl(lines(cart, content, lang, dayOf(ctx())), content, lang, { name, day: dayOf(ctx()), home: wantsHome(), address: addressInput.value.trim(), note: String(f.get('note') ?? '').trim() });
  openWhatsApp(href);
});
dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
dialog.addEventListener('close', () => (undoBox.hidden = true));

// ---------- Torta ----------

const cakeForm = $<HTMLFormElement>('[data-cake-form]');
const cakeField = (name: string) => cakeForm.elements.namedItem(name) as HTMLInputElement;
const cakeNameError = $('[data-cake-name-error]');
/** Lo elegido se guarda aparte: al redibujar los tamaños o sabores no se pierde. */
const cake = { size: '', flavor: '' };

function paintCake() {
  const { sizes, flavors, on } = content.cakes;
  if (!on || !sizes.length || !flavors.length) return null;
  const size = sizes.find((x) => x.id === cake.size) ?? sizes[Math.min(1, sizes.length - 1)];
  const flavor = flavors.find((x) => x.id === cake.flavor) ?? flavors[0];
  for (const [group, value] of [['size', size.id], ['flavor', flavor.id]]) {
    $$<HTMLInputElement>(`[name="${group}"]`, cakeForm).forEach((i) => (i.checked = i.value === value));
  }
  const src = `/img/torta-${flavor.cover}`;
  const photo = $<HTMLImageElement>('[data-cake-photo]');
  if (!photo.srcset.includes(`${src}.webp`)) {
    photo.srcset = `${src}-480.webp 480w, ${src}.webp 900w`;
    photo.src = `${src}.webp`;
  }
  const box = $('[data-cake]');
  const n = sizes.length;
  box.style.setProperty('--size', String(n > 1 ? 0.76 + (0.24 * sizes.indexOf(size)) / (n - 1) : 1));
  box.dataset.cover = flavor.cover;
  const message = cakeField('message').value.trim();
  const text = $('[data-cake-text]');
  text.textContent = message || t.cakePlaceholder;
  text.classList.toggle('is-example', !message);
  // Mientras más largo el mensaje, más pequeña la letra: siempre cabe en la torta.
  text.style.setProperty('--fit', String(Math.min(1, Math.max(0.68, 1.16 - text.textContent.length * 0.015))));
  $('[data-cake-total]').textContent = money(cakePrice(size, flavor));

  const now = new Date();
  const first = firstCakeDay(content, now);
  const date = cakeField('day');
  date.min = first;
  if (!date.value) date.value = first;
  const state = cakeDay(content, now, date.value);
  const help = $('[data-day-help]');
  help.textContent = (state === 'ok' ? t.cakeLead : state === 'cerrado' ? t.cakeClosed : t.cakeEarly).replace('{day}', longDate(first, lang));
  help.classList.toggle('error', state !== 'ok');
  date.setAttribute('aria-invalid', String(state !== 'ok'));
  return { size, flavor, message, day: date.value, ok: state === 'ok' };
}
cakeForm.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.name === 'size' || el.name === 'flavor') cake[el.name] = el.value;
  if (el.name === 'name') {
    cakeNameError.hidden = true;
    el.removeAttribute('aria-invalid');
  }
  paintCake();
});
cakeForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const order = paintCake();
  if (!order) return;
  if (!order.ok) return cakeField('day').focus();
  const name = cakeField('name').value.trim();
  if (!name) {
    cakeNameError.hidden = false;
    cakeField('name').setAttribute('aria-invalid', 'true');
    cakeField('name').focus();
    return;
  }
  if (!preview) openWhatsApp(cakeUrl(content, lang, { ...order, name }));
});

// ---------- Clics (sirven también para lo que se dibuja después) ----------

const menu = $('[data-menu]');
const setMenu = (open: boolean) => {
  menu.setAttribute('aria-expanded', String(open));
  $('#menu').classList.toggle('is-open', open);
};
document.addEventListener('keydown', (e) => e.key === 'Escape' && setMenu(false));

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('a, button');
  if (!el) return;
  const d = el.dataset;
  if (d.add) {
    cart = setQty(cart, d.add, (cart[d.add] ?? 0) + 1);
    paintCart();
    const label = el.matches('.add') ? $('span', el) : null;
    if (label) label.textContent = t.added;
    el.classList.remove('is-added');
    void el.offsetWidth; // reinicia la animación si se toca varias veces
    el.classList.add('is-added');
    $('[data-status]').textContent = `${t.added}. ${t.cart}: ${$('[data-count]').textContent}`;
    $$('.bag__n').forEach((n) => n.animate({ scale: [1, 1.35, 1] }, 350));
    window.setTimeout(() => {
      if (label) label.textContent = t.add;
      el.classList.remove('is-added');
    }, 1300);
  }
  if (d.day) {
    day = d.day;
    paint();
    $(`[data-day="${day}"]`)?.focus();
    $('[data-status]').textContent = $('#pan-title').textContent;
  }
  if ('cartOpen' in d) dialog.showModal();
  if ('cartClose' in d) dialog.close();
  if ('toShop' in d) $('#pan').scrollIntoView();
  if ('menu' in d) setMenu(el.getAttribute('aria-expanded') !== 'true');
  else if (el.closest('#menu')) setMenu(false);
  if (preview && el instanceof HTMLAnchorElement && !el.getAttribute('href')!.startsWith('#')) e.preventDefault();
});

// ---------- Arranque ----------

if (preview) {
  document.documentElement.classList.add('is-preview');
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== window.parent || e.data?.type !== 'web:content') return;
    content = clean(e.data.content);
    paint();
    // scrollTo y no scrollIntoView: el segundo también movería el panel que contiene el marco.
    const place = e.data.go && document.getElementById(e.data.go);
    if (place) window.scrollTo(0, place.getBoundingClientRect().top + window.scrollY - 76);
  });
  window.parent.postMessage({ type: 'web:ready' }, location.origin);
} else {
  void refresh();
  onDemoPublish(refresh);
  // Promos y horario dependen de la hora: se revisan al volver a la pestaña.
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void refresh());
}
