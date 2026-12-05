// Local stand-in for the Supabase gateway: auth (anonymous sign-in), REST via PostgREST, storage in memory.
import http from 'node:http'
import crypto from 'node:crypto'
const SECRET = 'local-test-secret-local-test-secret-1234'
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url')
const sign = (p) => { const h = b64({ alg: 'HS256', typ: 'JWT' }), b = b64(p); return `${h}.${b}.${crypto.createHmac('sha256', SECRET).update(`${h}.${b}`).digest('base64url')}` }
const decode = (t) => { try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()) } catch { return null } }
export const ANON = sign({ role: 'anon', iss: 'local', exp: 2000000000 })
const files = new Map()
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
const session = (id) => {
  const exp = Math.floor(Date.now() / 1000) + 3600
  const user = { id, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() }
  return { access_token: sign({ sub: id, role: 'authenticated', aud: 'authenticated', exp, is_anonymous: true }), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r-' + id, user }
}
const body = (req) => new Promise((r) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => r(Buffer.concat(c))) })
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
  const json = (code, o) => { res.writeHead(code, { ...cors, 'content-type': 'application/json' }); res.end(JSON.stringify(o)) }
  if (u.pathname === '/auth/v1/signup') return json(200, session(crypto.randomUUID()))
  if (u.pathname === '/auth/v1/token') { const b = JSON.parse((await body(req)).toString() || '{}'); return json(200, session(String(b.refresh_token || '').slice(2) || crypto.randomUUID())) }
  if (u.pathname === '/auth/v1/user') { const p = decode((req.headers.authorization || '').slice(7)); return p?.sub ? json(200, session(p.sub).user) : json(401, {}) }
  if (u.pathname === '/auth/v1/logout') { res.writeHead(204, cors); return res.end() }
  if (u.pathname.startsWith('/storage/v1/object/public/')) { const f = files.get(u.pathname.split('/object/public/')[1]); if (!f) return json(404, {}); res.writeHead(200, { ...cors, 'content-type': f.type }); return res.end(f.data) }
  if (u.pathname.startsWith('/storage/v1/object/')) { const key = u.pathname.split('/object/')[1]; files.set(key, { type: req.headers['content-type'], data: await body(req) }); return json(200, { Key: key }) }
  if (u.pathname.startsWith('/rest/v1/')) {
    const data = await body(req)
    const headers = { ...req.headers }; delete headers.host
    if (!headers.authorization) headers.authorization = 'Bearer ' + ANON
    const p = http.request({ host: '127.0.0.1', port: 3000, path: u.pathname.slice(8) + u.search, method: req.method, headers }, (r) => {
      res.writeHead(r.statusCode, { ...r.headers, ...cors }); r.pipe(res)
    })
    p.on('error', (e) => json(502, { message: String(e) }))
    return p.end(data)
  }
  json(404, { message: 'not here' })
}).listen(54321, () => console.log('gateway on 54321 anon=' + ANON))
