// Un Supabase de mentira para las pruebas, con la base de datos de verdad: corre supabase/panel.sql
// en Postgres (PGlite) y responde por HTTP como Auth, PostgREST y Storage, solo en lo que usa el panel.
// No reemplaza la prueba con un proyecto real: ver docs/INSTALAR-CLIENTE.md.
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PGlite, type Transaction } from '@electric-sql/pglite';

/** Lo mínimo que un proyecto de Supabase ya trae antes de pegar panel.sql. */
export const base = `
  create role anon; create role authenticated;
  create schema auth; create schema storage;
  grant usage on schema auth, storage, public to anon, authenticated;
  create table auth.users (id uuid primary key, email text unique);
  create function auth.uid() returns uuid language sql stable as $$
    select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  create table storage.buckets (id text primary key, name text, public bool, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, unique (bucket_id, name));
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated;
  grant select on storage.buckets to anon, authenticated;`;

type User = { id: string; email: string; password: string };
type Claims = { sub: string; exp: number; session_id: string };
type Reply = { status: number; body?: unknown; headers?: Record<string, string>; raw?: Buffer };

const b64 = (s: string) => Buffer.from(s).toString('base64url');
const sign = (s: string) => createHmac('sha256', 'solo-para-pruebas').update(s).digest('base64url');
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const read = async (req: IncomingMessage) => {
  const parts: Buffer[] = [];
  for await (const p of req) parts.push(p as Buffer);
  return Buffer.concat(parts);
};

export async function startSupabase(port = 0) {
  const db = new PGlite();
  await db.exec(base);
  await db.exec(readFileSync('supabase/panel.sql', 'utf8'));

  const users: User[] = [];
  const sessions = new Map<string, string>(); // refresh token -> usuario
  const alive = new Map<string, string>(); // session_id -> refresh token
  const files = new Map<string, { type: string; data: Buffer }>();
  /** Lo que cada prueba puede cambiar. `lose`: la base hace el trabajo pero la respuesta se pierde. */
  const control = { ttl: 3600, down: false, lose: '', limitLogin: false, mails: [] as string[] };

  const token = (u: User) => {
    const session_id = randomUUID();
    const refresh = randomUUID();
    const exp = Math.floor(Date.now() / 1000) + control.ttl;
    const body = `${b64('{"alg":"HS256","typ":"JWT"}')}.${b64(JSON.stringify({ sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email, session_id, exp }))}`;
    sessions.set(refresh, u.id);
    alive.set(session_id, refresh);
    return { access_token: `${body}.${sign(body)}`, token_type: 'bearer', expires_in: control.ttl, expires_at: exp, refresh_token: refresh, user: { id: u.id, email: u.email, aud: 'authenticated' } };
  };
  /** null = visitante; 'expired' = la sesión venció. */
  const who = (req: IncomingMessage): Claims | null | 'expired' => {
    const jwt = req.headers.authorization?.replace(/^Bearer /i, '') ?? '';
    const [h, p, s] = jwt.split('.');
    if (!p || sign(`${h}.${p}`) !== s) return null;
    const claims = JSON.parse(Buffer.from(p, 'base64url').toString()) as Claims;
    return claims.exp * 1000 < Date.now() ? 'expired' : claims;
  };
  const as = <T>(c: Claims | null, run: (tx: Transaction) => Promise<T>) =>
    db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [c ? JSON.stringify(c) : '']);
      await tx.exec(`set local role ${c ? 'authenticated' : 'anon'}`);
      return run(tx);
    });

  const auth = async (path: string, q: URLSearchParams, req: IncomingMessage, raw: Buffer): Promise<Reply> => {
    const no = (status: number, error_code: string, msg = error_code): Reply => ({ status, body: { code: status, error_code, msg } });
    const body = raw.length ? JSON.parse(raw.toString()) : {};
    if (path === 'signup') return no(422, 'signup_disabled', 'Signups not allowed for this instance');
    if (path === 'token' && q.get('grant_type') === 'password') {
      if (control.limitLogin) return no(429, 'over_request_rate_limit');
      const u = users.find((x) => x.email === body.email && x.password === body.password);
      return u ? { status: 200, body: token(u) } : no(400, 'invalid_credentials', 'Invalid login credentials');
    }
    if (path === 'token') {
      const u = users.find((x) => x.id === sessions.get(body.refresh_token));
      sessions.delete(body.refresh_token);
      return u ? { status: 200, body: token(u) } : no(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
    }
    if (path === 'recover') {
      const to = q.get('redirect_to') ?? '';
      if (users.some((x) => x.email === body.email)) control.mails.push(to);
      return { status: 200, body: {} };
    }
    const c = who(req);
    if (c === 'expired' || !c) return no(403, 'bad_jwt', 'invalid JWT: token is expired');
    if (path === 'logout') {
      const mine = q.get('scope') === 'local' ? [c.session_id] : [...alive.keys()].filter((k) => sessions.get(alive.get(k)!) === c.sub);
      for (const k of mine) {
        sessions.delete(alive.get(k)!);
        alive.delete(k);
      }
      return { status: 204 };
    }
    const u = users.find((x) => x.id === c.sub);
    if (!alive.has(c.session_id)) return no(403, 'session_not_found', 'Session from session_id claim in JWT does not exist');
    if (!u) return no(403, 'user_not_found');
    if (req.method === 'PUT') {
      if (body.password === u.password) return no(422, 'same_password');
      u.password = body.password;
    }
    return { status: 200, body: { id: u.id, email: u.email, aud: 'authenticated' } };
  };

  const rest = async (path: string, q: URLSearchParams, req: IncomingMessage, raw: Buffer): Promise<Reply> => {
    const c = who(req);
    if (c === 'expired') return { status: 401, body: { code: 'PGRST303', message: 'JWT expired', details: null, hint: null } };
    const body = raw.length ? JSON.parse(raw.toString()) : null;
    const name = (s: string) => `"${s.replace(/\W/g, '')}"`;
    try {
      const rows = await as(c, async (tx) => {
        if (path.startsWith('rpc/')) {
          const args = Object.keys(body);
          const r = await tx.query<{ v: unknown }>(`select public.${name(path.slice(4))}(${args.map((a, i) => `${name(a)} => $${i + 1}`)}) as v`, args.map((a) => (typeof body[a] === 'object' ? JSON.stringify(body[a]) : body[a])));
          return r.rows[0].v;
        }
        const table = `public.${name(path)}`;
        const eq = [...q].filter(([, v]) => v.startsWith('eq.'));
        const where = eq.length ? ` where ${eq.map(([k], i) => `${name(k)}::text = $${i + 1}`).join(' and ')}` : '';
        const values = eq.map(([, v]) => v.slice(3));
        if (req.method === 'GET') {
          const [col, dir] = (q.get('order') ?? '').split('.');
          const order = col ? ` order by ${name(col)} ${dir === 'desc' ? 'desc' : 'asc'}` : '';
          return (await tx.query(`select ${(q.get('select') ?? '').split(',').map(name)} from ${table}${where}${order}${q.has('limit') ? ` limit ${Number(q.get('limit'))}` : ''}`, values)).rows;
        }
        if (req.method === 'DELETE') return void (await tx.query(`delete from ${table}${where}`, values));
        const cols = Object.keys(body);
        await tx.query(`insert into ${table} (${cols.map(name)}) values (${cols.map((_, i) => `$${i + 1}`)}) on conflict (id) do update set ${cols.map((k) => `${name(k)} = excluded.${name(k)}`)}`, cols.map((k) => (typeof body[k] === 'object' ? JSON.stringify(body[k]) : body[k])));
      });
      if (rows === undefined) return { status: 204 };
      return { status: 200, body: rows };
    } catch (e) {
      const { code, message } = e as { code?: string; message: string };
      return { status: code === '42501' ? (c ? 403 : 401) : 400, body: { code, message, details: null, hint: null } };
    }
  };

  const storage = async (path: string, req: IncomingMessage, raw: Buffer): Promise<Reply> => {
    if (req.method === 'GET') {
      const f = files.get(path.replace('object/public/', ''));
      return f ? { status: 200, raw: f.data, headers: { 'content-type': f.type } } : { status: 404, body: { statusCode: '404', error: 'not_found', message: 'Object not found' } };
    }
    const no = (http: number, statusCode: string, error: string, message: string): Reply => ({ status: http, body: { statusCode, error, message } });
    const [, bucket, ...rest] = path.split('/');
    const c = who(req);
    if (c === 'expired') return no(400, '403', 'Unauthorized', '"exp" claim timestamp check failed');
    const type = req.headers['content-type'] ?? '';
    const form = await new Response(new Uint8Array(raw), { headers: { 'content-type': type } }).formData();
    const file = [...form.values()].find((v) => typeof v !== 'string') as File;
    const rule = (await db.query<{ file_size_limit: number; allowed_mime_types: string[] }>('select * from storage.buckets where id = $1', [bucket])).rows[0];
    if (!rule) return no(400, '404', 'Bucket not found', 'Bucket not found');
    if (!rule.allowed_mime_types.includes(file.type)) return no(400, '415', 'invalid_mime_type', `mime type ${file.type} is not supported`);
    if (file.size > rule.file_size_limit) return no(400, '413', 'Payload too large', 'The object exceeded the maximum allowed size');
    try {
      await as(c, (tx) => tx.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, rest.join('/')]));
    } catch (e) {
      return no(400, '403', 'Unauthorized', (e as Error).message);
    }
    files.set(`${bucket}/${rest.join('/')}`, { type: file.type, data: Buffer.from(await file.arrayBuffer()) });
    return { status: 200, body: { Id: randomUUID(), Key: `${bucket}/${rest.join('/')}` } };
  };

  const server = createServer(async (req, res) => {
    if (req.method === 'OPTIONS') return void res.writeHead(204, cors).end();
    const raw = await read(req);
    if (control.down) return void req.socket.destroy();
    const { pathname, searchParams } = new URL(req.url!, 'http://x');
    const [, service, , ...path] = pathname.split('/');
    const run = { auth: () => auth(path.join('/'), searchParams, req, raw), rest: () => rest(path.join('/'), searchParams, req, raw), storage: () => storage(path.join('/'), req, raw) }[service];
    const r = run ? await run().catch((e: Error): Reply => ({ status: 500, body: { message: e.message } })) : { status: 404 };
    if (control.lose && pathname.endsWith(control.lose)) {
      control.lose = '';
      return void req.socket.destroy();
    }
    const h = { ...cors, 'x-supabase-api-version': '2024-01-01', ...(r as Reply).headers };
    if ((r as Reply).raw) return void res.writeHead(r.status, h).end((r as Reply).raw);
    const body = (r as Reply).body;
    // Auth manda el código de error en "code" desde la versión 2024-01-01 de su API.
    const out = service === 'auth' && body && typeof body === 'object' && 'error_code' in body ? { code: body.error_code, message: (body as { msg?: string }).msg } : body;
    res.writeHead(r.status, { 'content-type': 'application/json', ...h }).end(out === undefined ? undefined : JSON.stringify(out));
  });
  await new Promise<void>((ok) => server.listen(port, '127.0.0.1', ok));

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    db,
    control,
    files,
    /** Lo mismo que Authentication > Users > Add user. */
    async addUser(email: string, password: string, admin = false) {
      const u = { id: randomUUID(), email, password };
      users.push(u);
      await db.query('insert into auth.users values ($1, $2)', [u.id, email]);
      if (admin) await db.query('insert into public.admins (user_id) select id from auth.users where email = $1', [email]);
      return u;
    },
    /** El enlace que llegaría por correo. */
    mailLink(email: string) {
      const s = token(users.find((u) => u.email === email)!);
      return `${control.mails.at(-1)}#access_token=${s.access_token}&expires_at=${s.expires_at}&expires_in=${s.expires_in}&refresh_token=${s.refresh_token}&token_type=bearer&type=recovery`;
    },
    /** Como si se cambiara la clave o se borrara la cuenta desde otro equipo. */
    revokeAll() {
      sessions.clear();
      alive.clear();
    },
    async close() {
      server.closeAllConnections();
      await new Promise((ok) => server.close(ok));
      await db.close();
    },
  };
}
