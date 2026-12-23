import { neon } from '@neondatabase/serverless';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { run, cover, Fail } from './_core.js';
const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const sql = process.env.DATABASE_URL && neon(process.env.DATABASE_URL);
const q = (t, p) => sql.query(t, p);
const base = process.env.NEON_AUTH_BASE_URL; const keys = base && createRemoteJWKSet(new URL(`${base}/.well-known/jwks.json`));
async function caller(req) {
  const token = (req.headers.get('authorization') ?? '').replace(/^bearer /i, ''); if (!token) return null;
  let p; try { ({ payload: p } = await jwtVerify(token, keys, { issuer: new URL(base).origin })); } catch { throw new Fail(401, 'sign_in'); }
  if (p.role !== 'authenticated' || !p.sub) return null;
  const [u] = await q('select name, email from neon_auth."user" where id::text = $1', [p.sub]); return u ? { id: p.sub, name: u.name, email: u.email } : null;
}
const guard = (f) => async (req) => { try { if (!sql || !base) throw new Fail(503, 'not_ready'); return await f(req); } catch (e) { if (e instanceof Fail) return json({ error: e.message }, e.status); console.error(e); return json({ error: 'server' }, 500); } };
export const GET = guard(async (req) => {
  const id = new URL(req.url, 'http://x').searchParams.get('cover'); if (!id) return json({ auth: base });
  const image = await cover(q, id); return image ? new Response(image, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' } }) : json({ error: 'not_found' }, 404);
});
export const POST = guard(async (req) => json(await run(await req.json().catch(() => ({})), { q, user: await caller(req), env: process.env })));
