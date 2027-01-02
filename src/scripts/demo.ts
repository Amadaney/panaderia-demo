// Modo demo: el teléfono de ejemplo no existe, así que en vez de abrir WhatsApp se muestra
// el mensaje tal como le llegaría al negocio. Con un número real se apaga solo.

const TEXTS = {
  es: {
    chat: 'Así le llega al negocio',
    open: 'Este botón abre un chat contigo',
    who: 'Cliente nuevo',
    note: 'Aquí no se envió nada: Miga y Leña es un negocio ficticio. En tu web, este botón abre WhatsApp con tu número.',
    cta: 'Quiero una para mi panadería',
    back: 'Seguir viendo la demo',
    url: 'https://linda-liu-portfolio.netlify.app/es/#contact',
  },
  en: {
    chat: 'This is what the business gets',
    open: 'This button opens a chat with you',
    who: 'New client',
    note: 'Nothing was sent: Miga y Leña is a fictional business. On your website, this button opens WhatsApp with your number.',
    cta: 'I want one for my bakery',
    back: 'Keep looking around',
    url: 'https://linda-liu-portfolio.netlify.app/#contact',
  },
};

/** Los números 555-01XX de Estados Unidos están reservados para ejemplos: nunca son de nadie. */
export const isExample = (href: string) => /^https:\/\/wa\.me\/1\d{3}55501\d\d(\?|$)/.test(href);

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') => {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
};

let box: HTMLDialogElement | undefined;
function show(href: string) {
  const t = document.documentElement.lang.startsWith('en') ? TEXTS.en : TEXTS.es;
  if (!box) {
    box = make('dialog', 'demo');
    box.setAttribute('aria-labelledby', 'demo-title');
    box.addEventListener('click', (e) => e.target === box && box?.close());
    document.body.append(box);
  }
  const message = new URL(href).searchParams.get('text');
  const title = make('h2', 'demo__title', message ? t.chat : t.open);
  title.id = 'demo-title';
  title.tabIndex = -1;
  const cta = make('a', 'btn demo__cta', t.cta);
  Object.assign(cta, { href: t.url, target: '_blank', rel: 'noopener' });
  const back = make('button', 'demo__back', t.back);
  back.type = 'button';
  back.addEventListener('click', () => box?.close());
  const chat = make('div', 'demo__chat');
  if (message) chat.append(make('p', 'demo__who', t.who), make('p', 'demo__msg', message));
  box.replaceChildren(title, ...(message ? [chat] : []), make('p', 'demo__note', t.note), cta, back);
  box.showModal();
  box.scrollTop = 0;
  title.focus();
}

/** Abre WhatsApp, o la muestra si el número es de ejemplo. Devuelve si de verdad se abrió. */
export function openWhatsApp(href: string) {
  if (isExample(href)) {
    show(href);
    return false;
  }
  window.open(href, '_blank', 'noopener');
  return true;
}

/** Los enlaces directos a WhatsApp ("Escríbenos") pasan por el mismo camino. */
export const watchLinks = () =>
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="https://wa.me/"]');
    if (!a || !isExample(a.href) || e.defaultPrevented) return;
    e.preventDefault();
    show(a.href);
  });
