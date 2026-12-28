// El panel: entrar, editar el borrador, verlo en vivo y publicar.
import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import factory from '../data/contenido.json';
import { BIG, changes, clean, problems, type Section } from '../lib/rules';
import { StoreError, panelStore, resetDemo, say, type PanelStore, type Version } from '../lib/store';
import type { Content } from '../lib/types';
import { Breads, Cakes, History, Home, Promos, Schedule, Texts, type Screen } from './screens';

const tabs = [
  ['hoy', 'Hoy'], ['panes', 'Panes'], ['tortas', 'Tortas'], ['promos', 'Promos'], ['horario', 'Horario'], ['textos', 'Textos'], ['historial', 'Historial'],
] as const;
type Tab = (typeof tabs)[number][0];
/** A qué parte de la web salta la vista previa en cada pestaña. */
const places: Partial<Record<Tab, string>> = { hoy: 'main', panes: 'pan', tortas: 'tortas', horario: 'visita', textos: 'main', promos: 'pan' };


// Supabase avisa en la dirección si el enlace del correo ya venció. Se lee antes de que la librería la limpie.
const badLink = /[#&]error=/.test(location.hash) ? 'Ese enlace ya venció o ya se usó. Escribe tu correo y pide otro en "Olvidé mi contraseña".' : '';

export function App() {
  const [store, setStore] = useState<PanelStore | null>(null);
  const [inside, setInside] = useState<boolean | null>(null);
  const [newPass, setNewPass] = useState(!badLink && new URLSearchParams(location.search).get('clave') === 'nueva');
  const [error, setError] = useState('');
  const [again, setAgain] = useState(false);
  const [entries, setEntries] = useState(0);
  useEffect(() => {
    panelStore().then(async (s) => {
      setInside(await s.session());
      setStore(s);
    }).catch((e) => setError(say(e)));
  }, []);
  if (error) return <main class="login"><h1>Panel</h1><p class="bad" role="alert">{error}</p><button type="button" class="b b--main" onClick={() => location.reload()}>Intentar otra vez</button></main>;
  if (!store) return <p class="wait">Abriendo el panel…</p>;
  if (newPass && inside) return <NewPassword store={store} done={() => { history.replaceState(null, '', '/panel/'); setNewPass(false); }} />;
  if (!inside) return <main><Login store={store} note={badLink} done={() => setInside(true)} /></main>;
  return (
    <>
      <Editor store={store} entries={entries} expired={() => setAgain(true)} out={() => void store.signOut().then(() => setInside(false))} />
      {again && <Again close={() => setAgain(false)}><Login store={store} note={say(new StoreError('session'))} done={() => { setAgain(false); setEntries((n) => n + 1); }} /></Again>}
    </>
  );
}

/** La sesión se cerró a mitad del trabajo: se entra aquí mismo, sin perder lo escrito. */
function Again({ close, children }: { close: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return <dialog ref={ref} class="confirm" aria-label="Entrar otra vez" onClose={close}>{children}</dialog>;
}

function Login({ store, note = '', done }: { store: PanelStore; note?: string; done: () => void }) {
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [msg, setMsg] = useState(note);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg('');
    try { await fn(); } catch (e) { setMsg(say(e)); } finally { setBusy(false); }
  };
  return (
    <div class="login">
      <h1>Panel de tu web</h1>
      <form onSubmit={(e) => { e.preventDefault(); void run(async () => { await store.signIn(email.trim(), pass); done(); }); }}>
        <div class="field"><label for="mail">Correo</label><input id="mail" type="email" autocomplete="username" required value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></div>
        <div class="field"><label for="pass">Contraseña</label><input id="pass" type="password" autocomplete="current-password" required value={pass} onInput={(e) => setPass((e.target as HTMLInputElement).value)} /></div>
        {msg && <p class="bad" role="alert">{msg}</p>}
        <button class="b b--main" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
        <button type="button" class="b b--text" disabled={busy} onClick={() => (email.trim() ? void run(async () => { await store.sendReset(email.trim()); setMsg('Si esa cuenta existe, te llegó un correo para crear una contraseña nueva.'); }) : setMsg('Escribe tu correo arriba y vuelve a tocar aquí.'))}>Olvidé mi contraseña</button>
      </form>
    </div>
  );
}

function NewPassword({ store, done }: { store: PanelStore; done: () => void }) {
  const [pass, setPass] = useState('');
  const [msg, setMsg] = useState('');
  return (
    <main class="login">
      <h1>Contraseña nueva</h1>
      <form onSubmit={(e) => {
        e.preventDefault();
        if (pass.length < 10) return setMsg('Usa al menos 10 caracteres.');
        store.setPassword(pass).then(done).catch((e) => setMsg(e instanceof StoreError && e.code === 'network' ? say(e) : 'No se pudo cambiar. Usa una contraseña distinta a la anterior, o pide otro correo.'));
      }}>
        <div class="field"><label for="np">Escríbela aquí</label><input id="np" type="password" autocomplete="new-password" value={pass} onInput={(e) => setPass((e.target as HTMLInputElement).value)} /><small>Al menos 10 caracteres.</small></div>
        {msg && <p class="bad" role="alert">{msg}</p>}
        <button class="b b--main">Guardar contraseña</button>
      </form>
    </main>
  );
}

function Editor({ store, entries, expired, out }: { store: PanelStore; entries: number; expired: () => void; out: () => void }) {
  const [live, setLive] = useState<{ content: Content; version: number } | null>(null);
  const [draft, setDraft] = useState<Content | null>(null);
  const [past, setPast] = useState<Content[]>([]);
  const [[tab, opened], setView] = useState<[Tab, string | undefined]>(['hoy', undefined]);
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean; draft?: boolean } | null>(null);
  const [tries, setTries] = useState(0);
  const [saved, setSaved] = useState<'ok' | 'saving' | 'bad' | 'closed'>('ok');
  const [busy, setBusy] = useState(false);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [look, setLook] = useState(false);
  const [wide, setWide] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const lastEdit = useRef(0);
  const dirty = useRef(false);
  const latest = useRef(draft);
  latest.current = draft;
  const saving = useRef(Promise.resolve());

  useEffect(() => {
    Promise.all([store.published(), store.draft()])
      .then(([p, d]) => {
        const base = p ?? { content: clean(factory), version: 0 };
        setLive(base);
        setDraft(d ?? base.content);
      })
      .catch((e) => setMsg({ text: say(e), bad: true }));
  }, [store]);

  const set = useCallback((next: Content) => {
    setDraft((prev) => {
      // Lo que se escribe seguido cuenta como un solo paso para Deshacer.
      const now = Date.now();
      if (prev && now - lastEdit.current > 900) setPast((h) => [...h.slice(-49), prev]);
      lastEdit.current = now;
      return next;
    });
    dirty.current = true;
    setSaved('saving');
    setMsg(null);
  }, []);

  const list = live && draft ? changes(live.content, draft) : [];

  // Guarda el borrador solo, medio segundo después del último cambio.
  useEffect(() => {
    if (!draft || !live || !dirty.current) return;
    const id = setTimeout(() => {
      // En fila: si la señal es lenta, un guardado viejo no puede llegar después y pisar al nuevo.
      saving.current = saving.current
        .then(() => (latest.current === draft && dirty.current ? store.saveDraft(changes(live.content, draft).length ? draft : null) : undefined))
        .then(() => {
          if (latest.current !== draft) return;
          dirty.current = false;
          setSaved('ok');
          setMsg((m) => (m?.draft ? null : m));
        })
        .catch((e) => {
          const closed = e instanceof StoreError && e.code === 'session';
          setSaved(closed ? 'closed' : 'bad');
          setMsg({ text: `El borrador no se guardó. ${say(e)}`, bad: true, draft: true });
          if (closed) expired();
        });
    }, 500);
    return () => clearTimeout(id);
  }, [draft, live, store, tries, entries]);
  // Si no se pudo guardar, vuelve a probar solo: cada 10 segundos y apenas regresa el internet.
  useEffect(() => {
    if (saved !== 'bad') return;
    const retry = () => setTries((n) => n + 1);
    const id = setInterval(retry, 10_000);
    window.addEventListener('online', retry);
    return () => {
      clearInterval(id);
      window.removeEventListener('online', retry);
    };
  }, [saved]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => dirty.current && e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  // Vista previa: la web de verdad, en un marco, con el borrador.
  const send = useCallback((go?: string) => {
    if (draft) frame.current?.contentWindow?.postMessage({ type: 'web:content', content: draft, go }, location.origin);
  }, [draft]);
  useEffect(() => send(), [send]);
  useEffect(() => {
    const ready = (e: MessageEvent) => e.origin === location.origin && e.source === frame.current?.contentWindow && e.data?.type === 'web:ready' && send();
    window.addEventListener('message', ready);
    return () => window.removeEventListener('message', ready);
  }, [send]);

  // En "computadora", la web se dibuja a 1280 px y se achica hasta caber.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(() => el.style.setProperty('--k', String(el.clientWidth / 1280)));
    watch.observe(el);
    return () => watch.disconnect();
  }, [!live]);

  const go = (t: string, open?: string) => {
    setView([t as Tab, open]);
    document.querySelector('.work')?.scrollTo(0, 0);
    window.scrollTo(0, 0);
    send(places[t as Tab]);
    if (t === 'historial') {
      setVersions(null);
      store.versions().then(setVersions).catch((e) => setMsg({ text: say(e), bad: true }));
    }
  };

  if (!live || !draft) return msg ? <main class="login"><p class="bad" role="alert">{msg.text}</p><button type="button" class="b b--main" onClick={() => location.reload()}>Intentar otra vez</button></main> : <p class="wait">Cargando tu web…</p>;

  const bad = problems(draft);
  const publish = async () => {
    setBusy(true);
    try {
      await saving.current;
      const content = clean(draft);
      const version = await store.publish(content, live.version);
      dirty.current = false;
      setLive({ content, version });
      setDraft(content);
      setPast([]);
      setSaved('ok');
      setMsg({ text: 'Publicado. Tu web ya muestra los cambios.' });
      if (tab === 'historial') void store.versions().then(setVersions);
    } catch (e) {
      // Un fallo de internet se borra solo cuando el borrador logra guardarse; los demás se quedan a la vista.
      setMsg({ text: say(e), bad: true, draft: e instanceof StoreError && e.code === 'network' });
      if (e instanceof StoreError && e.code === 'session') expired();
      // Al publicar, la otra persona vació el borrador: se guarda otra vez para cumplir lo que dice el aviso.
      if (e instanceof StoreError && e.code === 'conflict') {
        dirty.current = true;
        setTries((n) => n + 1);
      }
    } finally {
      setBusy(false);
      setAsk(false);
    }
  };
  const undo = () => {
    const prev = past.at(-1);
    if (!prev) return;
    setPast(past.slice(0, -1));
    dirty.current = true;
    lastEdit.current = 0;
    setSaved('saving');
    setDraft(prev);
  };
  const screen: Screen = { c: draft, set, upload: store.upload, go, opened };

  return (
    <div class={`panel${look ? ' is-look' : ''}`}>
      <aside>
        <p class="logo">{draft.business.name || 'Tu web'}</p>
        <Tabs tab={tab} go={go} />
        <div class="aside__end">
          <a href="/" target="_blank" rel="noopener">Abrir mi web</a>
          {store.mode === 'supabase' ? <button type="button" onClick={out}>Salir</button>
            : <button type="button" onClick={() => void resetDemo().then(() => location.reload())}>Reiniciar la demo</button>}
        </div>
      </aside>

      <main class="work">
        {store.mode === 'demo' && <p class="demo">Esto es una demo: juega tranquilo. Lo que cambies se ve solo en este navegador.</p>}
        {tab === 'hoy' && <Home {...screen} />}
        {tab === 'panes' && <Breads {...screen} />}
        {tab === 'tortas' && <Cakes {...screen} />}
        {tab === 'promos' && <Promos {...screen} />}
        {tab === 'horario' && <Schedule {...screen} />}
        {tab === 'textos' && <Texts {...screen} />}
        {tab === 'historial' && <History list={versions} live={live.version} onRestore={(v) => { set(v.content); setMsg({ text: 'Lista como borrador. Revísala y toca Publicar.' }); }} />}
      </main>

      <section class="look" aria-label="Vista previa de la web">
        <div class="look__bar"><b>Así se verá</b><button type="button" class="b" onClick={() => setWide(!wide)}>{wide ? 'Ver en celular' : 'Ver en computadora'}</button><button type="button" class="b look__close" onClick={() => setLook(false)}>Seguir editando</button></div>
        <div ref={box} class={wide ? 'look__box is-wide' : 'look__box'}><iframe ref={frame} src="/?vista-previa=1" title="Vista previa de tu web" /></div>
      </section>

      <div class="bar">
        <p role="status" class={msg?.bad ? 'bad' : ''}>
          {msg ? msg.text : list.length ? `${list.length} ${list.length === 1 ? 'cambio' : 'cambios'} sin publicar${saved === 'saving' ? '' : saved === 'ok' ? ', borrador guardado' : ''}` : 'Tu web está al día'}
        </p>
        <button type="button" class="b look__open" onClick={() => setLook(true)}>Ver</button>
        <button type="button" class="b" disabled={!past.length} onClick={() => { setMsg(null); undo(); }}>Deshacer</button>
        <button type="button" class="b b--main" disabled={!list.length} onClick={() => { setMsg(null); setAsk(true); }}>Publicar</button>
      </div>

      {ask && <Confirm list={list} bad={bad} busy={busy} close={() => setAsk(false)} publish={() => void publish()}
        fix={(s, id) => { setAsk(false); go(s, id); }} discard={() => { set(live.content); setAsk(false); }} />}
    </div>
  );
}

/** Las secciones. En el celular no caben todas: la flecha avisa que hay más. */
function Tabs({ tab, go }: { tab: Tab; go: (t: string) => void }) {
  const nav = useRef<HTMLElement>(null);
  const [more, setMore] = useState(false);
  const check = () => nav.current && setMore(nav.current.scrollWidth - nav.current.clientWidth - nav.current.scrollLeft > 8);
  useEffect(() => {
    const watch = new ResizeObserver(check);
    watch.observe(nav.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <div class="tabs">
      <nav ref={nav} aria-label="Secciones del panel" onScroll={check}>{tabs.map(([id, label]) => <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}>{label}</button>)}</nav>
      {more && <button type="button" class="tabs__more" tabIndex={-1} aria-hidden="true" onClick={() => nav.current?.scrollBy({ left: 220, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>›</button>}
    </div>
  );
}

function Confirm(p: { list: string[]; bad: ReturnType<typeof problems>; busy: boolean; close: () => void; publish: () => void; fix: (s: Section, id?: string) => void; discard: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} class="confirm" aria-labelledby="ask" onClose={p.close}>
      {p.bad.length ? (
        <>
          <h2 id="ask">Falta corregir algo</h2>
          <ul>{p.bad.map((x) => <li key={x.text + x.id}><span>{x.text}</span><button type="button" class="b" onClick={() => p.fix(x.section, x.id)}>Ir a corregir</button></li>)}</ul>
          <div class="row"><button type="button" class="b b--text" onClick={p.close}>Seguir editando</button></div>
        </>
      ) : (
        <>
          <h2 id="ask">¿Publicar estos cambios?</h2>
          <ul>{p.list.map((x, i) => <li key={i} class={x.includes(BIG) ? 'bad' : undefined}>{x}</li>)}</ul>
          <div class="row"><button type="button" class="b b--main" disabled={p.busy} onClick={p.publish}>{p.busy ? 'Publicando…' : 'Publicar'}</button><button type="button" class="b" onClick={p.close}>Seguir editando</button><button type="button" class="b b--text" onClick={p.discard}>Descartar todo</button></div>
        </>
      )}
    </dialog>
  );
}
