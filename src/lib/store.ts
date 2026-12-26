// Dónde se guarda el contenido. Dos versiones con las mismas funciones:
//   demo:     en el navegador de quien visita (IndexedDB). No sale de su equipo.
//   supabase: en la base del cliente, con correo y contraseña.
// Se usa Supabase solo si existen las dos variables PUBLIC_ (ver .env.example).
import { clean } from './rules';
import type { Content, Img } from './types';

export interface Published {
  content: Content;
  version: number;
}
export interface Version extends Published {
  date: string;
}
export class StoreError extends Error {
  constructor(public code: 'conflict' | 'login' | 'not-admin' | 'session' | 'wait' | 'network' | 'space' | 'photo-size' | 'photo-type') {
    super(code);
  }
}

const messages: Record<StoreError['code'], string> = {
  conflict: 'Otra persona publicó cambios mientras editabas. Tu borrador queda guardado: recarga la página y revisa la lista antes de publicar, para no borrar lo suyo.',
  login: 'El correo o la contraseña no coinciden.',
  'not-admin': 'Esa cuenta no tiene permiso para editar esta web.',
  session: 'Tu sesión se cerró. Entra otra vez: lo que escribiste sigue aquí.',
  wait: 'Demasiados intentos seguidos. Espera unos minutos y vuelve a probar.',
  network: 'No pudimos conectar. Revisa tu internet y vuelve a intentar.',
  space: 'No queda espacio en este navegador para más fotos.',
  'photo-size': 'La foto pesa demasiado. Prueba con otra, o con una captura de pantalla de esa foto.',
  'photo-type': 'Ese tipo de archivo no sirve. Usa una foto JPG, PNG o WebP.',
};
export const say = (e: unknown) => (e instanceof StoreError ? messages[e.code] : 'Algo falló. Vuelve a intentar.');

export interface PanelStore {
  mode: 'demo' | 'supabase';
  /** true si hay un administrador con sesión abierta. */
  session(): Promise<boolean>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  sendReset(email: string): Promise<void>;
  setPassword(password: string): Promise<void>;
  published(): Promise<Published | null>;
  draft(): Promise<Content | null>;
  saveDraft(content: Content | null): Promise<void>;
  publish(content: Content, expected: number): Promise<number>;
  versions(): Promise<Version[]>;
  upload(file: Blob, cutout: boolean): Promise<Img>;
}

const url = import.meta.env.PUBLIC_SUPABASE_URL as string | undefined;
const key = import.meta.env.PUBLIC_SUPABASE_ANON_KEY as string | undefined;
export const isDemo = !(url && key);

// ---------- Demo: IndexedDB ----------

const DB = 'miga-y-lena-demo';
const CHANNEL = 'miga-y-lena-demo';

function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function kv<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise((ok, no) => {
      const tx = db.transaction('kv', mode);
      const req = run(tx.objectStore('kv'));
      tx.oncomplete = () => ok(req ? (req.result as T) : undefined);
      tx.onabort = tx.onerror = () => no(new StoreError(tx.error?.name === 'QuotaExceededError' ? 'space' : 'network'));
    });
  } finally {
    db.close();
  }
}
const get = <T>(k: string) => kv<T>('readonly', (s) => s.get(k));

const toDataUrl = (b: Blob) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => no(r.error);
    r.readAsDataURL(b);
  });

const demo: PanelStore = {
  mode: 'demo',
  session: async () => true,
  signIn: async () => {},
  signOut: async () => {},
  sendReset: async () => {},
  setPassword: async () => {},
  published: async () => {
    const p = await get<Published>('published');
    return p ? { content: clean(p.content), version: p.version } : null;
  },
  draft: async () => {
    const d = await get('draft');
    return d ? clean(d) : null;
  },
  saveDraft: async (c) => {
    await kv('readwrite', (s) => void (c ? s.put(c, 'draft') : s.delete('draft')));
  },
  publish: async (content, expected) => {
    const current = (await get<Published>('published'))?.version ?? 0;
    if (current !== expected) throw new StoreError('conflict');
    const version = expected + 1;
    const list = (await get<Version[]>('versions')) ?? [];
    await kv('readwrite', (s) => {
      s.put({ content, version }, 'published');
      s.put([{ content, version, date: new Date().toISOString() }, ...list].slice(0, 10), 'versions');
      s.delete('draft');
    });
    new BroadcastChannel(CHANNEL).postMessage('published');
    return version;
  },
  versions: async () => ((await get<Version[]>('versions')) ?? []).map((v) => ({ ...v, content: clean(v.content) })),
  upload: async (file, cutout) => ({ src: await toDataUrl(file), cutout }),
};

/** Solo demo: borra todo lo guardado en este navegador. */
export async function resetDemo() {
  await kv('readwrite', (s) => void s.clear());
  new BroadcastChannel(CHANNEL).postMessage('published');
}

// ---------- Lo que usa la web pública (sin cargar la librería de Supabase) ----------

export async function readPublished(): Promise<Published | null> {
  if (isDemo) return demo.published();
  const res = await fetch(`${url}/rest/v1/site_published?id=eq.1&select=doc,version`, { headers: { apikey: key! } });
  if (!res.ok) throw new StoreError('network');
  const [row] = (await res.json()) as { doc: unknown; version: number }[];
  return row ? { content: clean(row.doc), version: row.version } : null;
}

export function onDemoPublish(run: () => void) {
  if (isDemo) new BroadcastChannel(CHANNEL).addEventListener('message', run);
}

export async function panelStore(): Promise<PanelStore> {
  if (isDemo) return demo;
  const { supabaseStore } = await import('./store-supabase');
  return supabaseStore(url!, key!);
}
