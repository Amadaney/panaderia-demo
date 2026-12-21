// Forma del contenido que el dueño puede cambiar desde el panel.
// La web y el panel usan estos mismos tipos.

export type Lang = 'es' | 'en';
export type Bi = Record<Lang, string>;

/** Foto. `cutout`: producto recortado, sin fondo; si no, la foto llena la tarjeta. */
export interface Img {
  src: string;
  small?: string;
  cutout: boolean;
}

export interface Product {
  id: string;
  name: Bi;
  description: Bi;
  price: number;
  image: Img | null;
  /** Días en que se hornea. 0 = domingo, como en Date.getDay(). */
  days: number[];
  /** Hora en que sale del horno, HH:MM. */
  time: string;
  /** false: no se hornea hasta nuevo aviso. */
  available: boolean;
  /** AAAA-MM-DD en que se acabó. Al día siguiente vuelve solo. */
  goneOn: string;
}

/** Cubiertas de torta: cada una tiene su foto en public/img/torta-*.webp. */
export const covers = ['crema', 'chocolate', 'mora', 'manjar'] as const;
export type Cover = (typeof covers)[number];

export interface CakeSize {
  id: string;
  name: Bi;
  portions: number;
  price: number;
}
export interface CakeFlavor {
  id: string;
  name: Bi;
  cover: Cover;
  /** Lo que se suma al precio del tamaño. */
  extra: number;
}

export interface Promo {
  id: string;
  name: Bi;
  text: Bi;
  percent: number;
  productIds: string[];
  /** AAAA-MM-DD, incluidos los dos días, en la hora del negocio. */
  start: string;
  end: string;
  on: boolean;
}

export interface Day {
  closed: boolean;
  open: string;
  close: string;
}

export interface Closure {
  id: string;
  date: string;
  reason: Bi;
}

export interface Question {
  id: string;
  q: Bi;
  a: Bi;
}

export interface Content {
  business: {
    name: string;
    whatsapp: string;
    address: Bi;
    mapUrl: string;
    email: string;
    instagram: string;
    delivery: Bi;
    timezone: string;
  };
  notice: { on: boolean; text: Bi };
  hero: { title: Bi; lead: Bi };
  story: { title: Bi; text: Bi };
  products: Product[];
  /** `lead`: días de anticipación para un encargo. */
  cakes: { on: boolean; title: Bi; text: Bi; lead: number; sizes: CakeSize[]; flavors: CakeFlavor[] };
  promos: Promo[];
  /** Posición 0 = domingo, como en Date.getDay(). */
  hours: Day[];
  closures: Closure[];
  faq: Question[];
}
