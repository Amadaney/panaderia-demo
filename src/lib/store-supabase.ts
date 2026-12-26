// El panel contra Supabase. La seguridad real está en supabase/panel.sql (RLS):
// aunque alguien cambie este código en su navegador, la base solo le hace caso a un administrador.
import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { clean } from './rules';
import { StoreError, type PanelStore } from './store';
import type { Content } from './types';

// Con mala señal, una petición puede quedarse colgada: a los 30 s (fotos, 2 min) se avisa y se puede reintentar.
const patient: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(String(input).includes('/storage/') ? 120_000 : 30_000) });

export function supabaseStore(url: string, key: string, client = createClient(url, key, { global: { fetch: patient } })): PanelStore {
  /** Sin permiso: ¿la sesión se cerró, o la cuenta no es administradora? */
  const denied = async () => new StoreError((await client.auth.getSession()).data.session ? 'not-admin' : 'session');
  const fail = async (e: { code?: string; message: string } | null) => {
    if (!e) return;
    if (e.message.includes('version_conflict')) throw new StoreError('conflict');
    if (e.code === 'PGRST301' || e.code === 'PGRST303') throw new StoreError('session');
    if (e.code === '42501') throw await denied();
    throw new StoreError('network');
  };
  const isAdmin = async () => {
    const { data, error: offline } = await client.auth.getSession();
    if (offline && isAuthRetryableFetchError(offline)) throw new StoreError('network');
    if (!data.session) return false;
    const { data: row, error } = await client.from('admins').select('user_id').maybeSingle().retry(false);
    await fail(error);
    return !!row;
  };
  const published = async () => {
    const { data, error } = await client.from('site_published').select('doc,version').eq('id', 1).maybeSingle();
    await fail(error);
    return data ? { content: clean(data.doc), version: data.version as number } : null;
  };
  /** Lo que se intentó publicar sin recibir respuesta: puede que la base sí lo haya guardado. */
  const unsure = new Set<string>();
  const publish = async (content: Content, expected: number): Promise<number> => {
    const text = JSON.stringify(clean(content));
    const { data, error } = await client.rpc('publish_site', { new_doc: content, expected });
    try {
      await fail(error);
    } catch (e) {
      if (!(e instanceof StoreError)) throw e;
      if (e.code === 'network') unsure.add(text);
      if (e.code !== 'conflict') throw e;
      // Si la conexión se corta, el navegador puede reenviar la petición solo: el conflicto puede ser con lo mío.
      const now = await published();
      const mine = now && JSON.stringify(now.content);
      if (!mine || now.version !== expected + 1 || (mine !== text && !unsure.has(mine))) throw e;
      unsure.clear();
      return mine === text ? now.version : publish(content, now.version);
    }
    unsure.clear();
    return data as number;
  };
  return {
    mode: 'supabase',
    session: isAdmin,
    signIn: async (email, password) => {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw new StoreError(error.status === 429 ? 'wait' : error.status && error.status < 500 ? 'login' : 'network');
      if (!(await isAdmin())) {
        await client.auth.signOut({ scope: 'local' });
        throw new StoreError('not-admin');
      }
    },
    // 'local': cierra este equipo aunque no haya internet, y no saca a la dueña de su celular.
    signOut: async () => void (await client.auth.signOut({ scope: 'local' })),
    sendReset: async (email) => {
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/panel/?clave=nueva` });
      if (error?.status === 429) throw new StoreError('wait');
      if (error && (!error.status || error.status >= 500)) throw new StoreError('network');
    },
    setPassword: async (password) => {
      const { error } = await client.auth.updateUser({ password });
      if (error) throw new StoreError(isAuthRetryableFetchError(error) ? 'network' : 'login');
    },
    published,
    draft: async () => {
      const { data, error } = await client.from('site_draft').select('doc').eq('id', 1).maybeSingle();
      await fail(error);
      return data ? clean(data.doc) : null;
    },
    saveDraft: async (c) => {
      const table = client.from('site_draft');
      const { error } = c ? await table.upsert({ id: 1, doc: c, updated_at: new Date().toISOString() }) : await table.delete().eq('id', 1);
      await fail(error);
    },
    publish,
    versions: async () => {
      const { data, error } = await client.from('site_versions').select('version,doc,published_at').order('version', { ascending: false }).limit(20);
      await fail(error);
      return (data ?? []).map((v) => ({ version: v.version, content: clean(v.doc), date: v.published_at }));
    },
    upload: async (file, cutout) => {
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/jpeg' ? 'jpg' : 'webp';
      const path = `${crypto.randomUUID()}.${ext}`;
      const { error } = await client.storage.from('fotos').upload(path, file, { contentType: file.type, cacheControl: '31536000' });
      if (error) {
        const why = String((error as { statusCode?: string }).statusCode ?? '');
        if (why === '413' || why === 'EntityTooLarge') throw new StoreError('photo-size');
        if (why === '415' || why === 'InvalidMimeType') throw new StoreError('photo-type');
        if (['401', '403', 'AccessDenied', 'InvalidJWT'].includes(why)) throw await denied();
        throw new StoreError('network');
      }
      return { src: client.storage.from('fotos').getPublicUrl(path).data.publicUrl, cutout };
    },
  };
}
