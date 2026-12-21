// El panel contra Supabase. La seguridad real está en supabase/panel.sql (RLS):
// aunque alguien cambie este código en su navegador, la base solo le hace caso a un administrador.
import { createClient } from '@supabase/supabase-js';
import { clean } from './rules';
import { StoreError, type PanelStore } from './store';

export function supabaseStore(url: string, key: string, client = createClient(url, key)): PanelStore {
  const fail = (e: { code?: string; message: string } | null) => {
    if (!e) return;
    if (e.message.includes('version_conflict')) throw new StoreError('conflict');
    if (e.code === '42501' || e.message.includes('not_admin')) throw new StoreError('not-admin');
    throw new StoreError('network');
  };
  const isAdmin = async () => {
    const { data } = await client.auth.getUser();
    if (!data.user) return false;
    const { data: row, error } = await client.from('admins').select('user_id').maybeSingle();
    fail(error);
    return !!row;
  };
  return {
    mode: 'supabase',
    session: isAdmin,
    signIn: async (email, password) => {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw new StoreError(error.status && error.status < 500 ? 'login' : 'network');
      if (!(await isAdmin())) {
        await client.auth.signOut();
        throw new StoreError('not-admin');
      }
    },
    signOut: async () => void (await client.auth.signOut()),
    sendReset: async (email) => {
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/panel/?clave=nueva` });
      if (error && (!error.status || error.status >= 500)) throw new StoreError('network');
    },
    setPassword: async (password) => {
      const { error } = await client.auth.updateUser({ password });
      if (error) throw new StoreError('login');
    },
    published: async () => {
      const { data, error } = await client.from('site_published').select('doc,version').eq('id', 1).maybeSingle();
      fail(error);
      return data ? { content: clean(data.doc), version: data.version } : null;
    },
    draft: async () => {
      const { data, error } = await client.from('site_draft').select('doc').eq('id', 1).maybeSingle();
      fail(error);
      return data ? clean(data.doc) : null;
    },
    saveDraft: async (c) => {
      const table = client.from('site_draft');
      const { error } = c ? await table.upsert({ id: 1, doc: c, updated_at: new Date().toISOString() }) : await table.delete().eq('id', 1);
      fail(error);
    },
    publish: async (content, expected) => {
      const { data, error } = await client.rpc('publish_site', { new_doc: content, expected });
      fail(error);
      return data as number;
    },
    versions: async () => {
      const { data, error } = await client.from('site_versions').select('version,doc,published_at').order('version', { ascending: false }).limit(20);
      fail(error);
      return (data ?? []).map((v) => ({ version: v.version, content: clean(v.doc), date: v.published_at }));
    },
    upload: async (file, cutout) => {
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/jpeg' ? 'jpg' : 'webp';
      const path = `${crypto.randomUUID()}.${ext}`;
      const { error } = await client.storage.from('fotos').upload(path, file, { contentType: file.type, cacheControl: '31536000' });
      if (error) throw new StoreError('network');
      return { src: client.storage.from('fotos').getPublicUrl(path).data.publicUrl, cutout };
    },
  };
}
