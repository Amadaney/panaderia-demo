// El panel en modo cliente, con la librería real de Supabase y panel.sql en un Postgres real.
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import factory from '../src/data/contenido.json';
import { clean } from '../src/lib/rules';
import { supabaseStore } from '../src/lib/store-supabase';
import { startSupabase } from './supabase-local';

let sb: Awaited<ReturnType<typeof startSupabase>>;
const owner = ['duena@prueba.test', 'clave-de-prueba-1'] as const;
const stranger = ['otra@prueba.test', 'clave-de-prueba-2'] as const;
const content = clean(factory);
const named = (name: string) => ({ ...content, business: { ...content.business, name } });
const code = (c: string) => expect.objectContaining({ code: c });
const photo = (bytes: number, type = 'image/webp') => new Blob([new Uint8Array(bytes)], { type });

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
/** Un navegador nuevo; con el mismo `storage` es el mismo navegador recargado. */
const device = (storage = memory()) => supabaseStore(sb.url, 'clave-publica', createClient(sb.url, 'clave-publica', { auth: { storage, autoRefreshToken: false } }));
const inside = async (who: readonly [string, string] = owner, storage = memory()) => {
  const s = device(storage);
  await s.signIn(...who);
  return s;
};

beforeAll(async () => {
  vi.stubGlobal('location', { origin: 'https://tienda.test' });
  sb = await startSupabase();
  await sb.addUser(...owner, true);
  await sb.addUser(...stranger);
}, 60_000);
beforeEach(async () => {
  Object.assign(sb.control, { ttl: 3600, down: false, lose: '', limitLogin: false });
  await sb.db.exec('delete from public.site_published; delete from public.site_versions; delete from public.site_draft;');
});
afterAll(() => sb.close());

describe('entrar y salir', () => {
  it('la dueña entra, sigue dentro al recargar y sale', async () => {
    const storage = memory();
    const s = await inside(owner, storage);
    expect(await device(storage).session()).toBe(true);
    await s.signOut();
    expect(await device(storage).session()).toBe(false);
  });
  it('explica la clave mala, la cuenta sin permiso y los demasiados intentos', async () => {
    await expect(device().signIn(owner[0], 'mala')).rejects.toEqual(code('login'));
    await expect(device().signIn(...stranger)).rejects.toEqual(code('not-admin'));
    sb.control.limitLogin = true;
    await expect(device().signIn(...owner)).rejects.toEqual(code('wait'));
  });
  it('sin internet dice que no hay conexión, y no que la cuenta esté mal', async () => {
    const storage = memory();
    await inside(owner, storage);
    sb.control.down = true;
    await expect(device().signIn(...owner)).rejects.toEqual(code('network'));
    await expect(device(storage).session()).rejects.toEqual(code('network'));
  });
  it('salir cierra este equipo aunque no haya internet, y no saca a los demás', async () => {
    const phone = memory();
    const shared = memory();
    await inside(owner, phone);
    const s = await inside(owner, shared);
    sb.control.down = true;
    await s.signOut();
    sb.control.down = false;
    expect(await device(shared).session()).toBe(false);
    const other = await inside(owner, shared);
    await other.signOut();
    expect(await device(phone).session()).toBe(true);
  });
  it('si la sesión se cerró en otro lado, lo dice', async () => {
    sb.control.ttl = 1;
    const s = await inside();
    sb.revokeAll();
    await new Promise((ok) => setTimeout(ok, 1100));
    await expect(s.saveDraft(content)).rejects.toEqual(code('session'));
    await expect(s.publish(content, 0)).rejects.toEqual(code('session'));
    await expect(s.upload(photo(10), true)).rejects.toEqual(code('session'));
  });
});

describe('permisos', () => {
  it('ni un visitante ni otra cuenta leen el borrador, publican o suben fotos', async () => {
    await (await inside()).saveDraft(named('Secreto'));
    const other = createClient(sb.url, 'clave-publica', { auth: { storage: memory(), autoRefreshToken: false } });
    for (const login of [false, true]) {
      if (login) await other.auth.signInWithPassword({ email: stranger[0], password: stranger[1] });
      expect((await other.from('site_draft').select('doc')).data ?? []).toEqual([]);
      expect((await other.from('site_versions').select('doc')).data ?? []).toEqual([]);
      expect((await other.from('site_draft').upsert({ id: 1, doc: {} })).error).toBeTruthy();
      expect((await other.from('site_published').upsert({ id: 1, doc: {} })).error).toBeTruthy();
      expect((await other.rpc('publish_site', { new_doc: {}, expected: 0 })).error?.code).toBe('42501');
      expect((await other.storage.from('fotos').upload('x.webp', photo(10))).error).toBeTruthy();
      await other.from('site_draft').delete().eq('id', 1);
    }
    expect((await (await inside()).draft())?.business.name).toBe('Secreto');
  });
  it('si le quitan el permiso con el panel abierto, no puede guardar', async () => {
    const temp = await sb.addUser('temporal@prueba.test', 'clave-de-prueba-3', true);
    const s = await inside(['temporal@prueba.test', 'clave-de-prueba-3']);
    await sb.db.query('delete from public.admins where user_id = $1', [temp.id]);
    await expect(s.saveDraft(content)).rejects.toEqual(code('not-admin'));
    await expect(s.publish(content, 0)).rejects.toEqual(code('not-admin'));
    await expect(s.upload(photo(10), true)).rejects.toEqual(code('not-admin'));
  });
});

describe('publicar', () => {
  it('el cambio llega a un visitante y queda en el historial', async () => {
    const s = await inside();
    await s.saveDraft(named('Nueva'));
    expect(await s.publish(named('Nueva'), 0)).toBe(1);
    expect((await device().published())?.content.business.name).toBe('Nueva');
    expect(await s.draft()).toBeNull();
    expect((await s.versions()).map((v) => v.version)).toEqual([1]);
  });
  it('si se perdió la respuesta, reintentar no acusa a otra persona', async () => {
    const s = await inside();
    sb.control.lose = 'publish_site';
    await expect(s.publish(named('Nueva'), 0)).rejects.toEqual(code('network'));
    expect(await s.publish(named('Nueva'), 0)).toBe(1);
  });
  it('si el navegador reenvía solo la petición cortada, tampoco acusa a otra persona', async () => {
    // Chrome repite el POST cuando se corta la conexión: el panel solo ve el conflicto del segundo envío.
    const s = await inside();
    await (await inside()).publish(named('Nueva'), 0);
    expect(await s.publish(named('Nueva'), 0)).toBe(1);
    expect((await s.versions()).length).toBe(1);
  });
  it('avisa si otra persona publicó antes', async () => {
    const [a, b] = [await inside(), await inside()];
    await a.publish(named('De A'), 0);
    await expect(b.publish(named('De B'), 0)).rejects.toEqual(code('conflict'));
  });
  it('sin internet no publica ni guarda, y lo dice', async () => {
    const s = await inside();
    sb.control.down = true;
    await expect(s.saveDraft(content)).rejects.toEqual(code('network'));
    await expect(s.publish(content, 0)).rejects.toEqual(code('network'));
  });
});

describe('fotos', () => {
  it('una foto normal se sube y cualquiera la ve', async () => {
    const img = await (await inside()).upload(photo(50_000), true);
    expect((await fetch(img.src)).status).toBe(200);
  });
  it('explica la foto muy pesada, el tipo no permitido y la falta de internet', async () => {
    const s = await inside();
    await expect(s.upload(photo(3_145_729), true)).rejects.toEqual(code('photo-size'));
    await expect(s.upload(photo(10, 'image/svg+xml'), true)).rejects.toEqual(code('photo-type'));
    sb.control.down = true;
    await expect(s.upload(photo(10), true)).rejects.toEqual(code('network'));
  });
});

describe('contraseña olvidada', () => {
  it('manda a la página de clave nueva y deja entrar con ella', async () => {
    const s = await inside();
    await s.sendReset(owner[0]);
    expect(sb.control.mails.at(-1)).toBe('https://tienda.test/panel/?clave=nueva');
    await expect(s.setPassword(owner[1])).rejects.toEqual(code('login'));
    await s.setPassword('otra-clave-larga');
    await device().signIn(owner[0], 'otra-clave-larga');
    await s.setPassword(owner[1]);
  });
});
