// Corre supabase/panel.sql en un Postgres de verdad (dentro de Node) y prueba los permisos.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const db = new PGlite();
const owner = '00000000-0000-0000-0000-000000000001';
const stranger = '00000000-0000-0000-0000-000000000002';

async function as<T>(role: string, uid: string, sql: string, params: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [uid]);
    await tx.exec(`set local role ${role}`);
    return (await tx.query<T>(sql, params)).rows;
  });
}
const publish = (uid: string, doc: object, expected: number, role = 'authenticated') =>
  as<{ v: number }>(role, uid, 'select public.publish_site($1::jsonb, $2) as v', [JSON.stringify(doc), expected]);

beforeAll(async () => {
  // Lo mínimo que Supabase ya trae.
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage;
    grant usage on schema auth, storage, public to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table storage.buckets (id text primary key, name text, public bool, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id serial primary key, bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant all on storage.objects to anon, authenticated; grant usage on all sequences in schema storage to anon, authenticated;
    insert into auth.users values ('${owner}', 'duena@x.co'), ('${stranger}', 'otro@x.co');`);
  const sql = readFileSync('supabase/panel.sql', 'utf8');
  await db.exec(sql);
  await db.exec(sql); // se puede correr dos veces
  await db.exec(`insert into public.admins values ('${owner}')`);
}, 60_000);

describe('panel.sql', () => {
  it('la dueña publica y todos leen', async () => {
    expect(await publish(owner, { a: 1 }, 0)).toEqual([{ v: 1 }]);
    expect(await as('anon', '', 'select doc, version from public.site_published')).toEqual([{ doc: { a: 1 }, version: 1 }]);
  });
  it('un visitante o una cuenta sin permiso no puede publicar', async () => {
    await expect(publish('', { a: 2 }, 1, 'anon')).rejects.toThrow(/permission denied/);
    await expect(publish(stranger, { a: 2 }, 1)).rejects.toThrow(/not_admin/);
    await expect(as('authenticated', stranger, `insert into public.site_draft (doc) values ('{}')`)).rejects.toThrow(/row-level security/);
    await as('authenticated', stranger, `update public.site_published set doc = '{"hack":1}'`);
    await expect(as('anon', '', `update public.site_published set doc = '{}'`)).rejects.toThrow(/permission denied/);
    expect(await as('anon', '', 'select doc from public.site_published')).toEqual([{ doc: { a: 1 } }]);
  });
  it('nadie se nombra administrador solo', async () => {
    await expect(as('authenticated', stranger, `insert into public.admins values ('${stranger}')`)).rejects.toThrow(/permission denied/);
    expect(await as('authenticated', stranger, 'select * from public.admins')).toEqual([]);
  });
  it('el borrador y las versiones son privados', async () => {
    await as('authenticated', owner, `insert into public.site_draft (doc) values ('{"secreto":1}')`);
    expect(await as('authenticated', stranger, 'select * from public.site_draft')).toEqual([]);
    expect(await as('authenticated', stranger, 'select * from public.site_versions')).toEqual([]);
    await expect(as('anon', '', 'select * from public.site_draft')).rejects.toThrow(/permission denied/);
  });
  it('avisa si otra persona publicó antes, y guarda solo 20 versiones', async () => {
    await expect(publish(owner, { a: 2 }, 0)).rejects.toThrow(/version_conflict/);
    for (let v = 1; v < 25; v++) await publish(owner, { a: v }, v);
    expect(await as('authenticated', owner, 'select count(*)::int n, min(version) m from public.site_versions')).toEqual([{ n: 20, m: 6 }]);
    expect(await as('authenticated', owner, 'select * from public.site_draft')).toEqual([]);
  });
  it('solo la dueña sube fotos', async () => {
    const up = `insert into storage.objects (bucket_id, name) values ('fotos', 'a.webp')`;
    await expect(as('authenticated', stranger, up)).rejects.toThrow(/row-level security/);
    await expect(as('anon', '', up)).rejects.toThrow(/row-level security/);
    await as('authenticated', owner, up);
  });
});
