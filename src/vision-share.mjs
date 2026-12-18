// Single-use, opt-in viewer. The web server has no frame retrieval endpoint.
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const types = new Map([['/', 'vision.html'], ['/vision.css','vision.css'],
  ['/vision-page.mjs','vision-page.mjs'], ['/vision-frame.mjs','vision-frame.mjs']])
const mime = { html: 'text/html', css: 'text/css', mjs: 'text/javascript' }
const MAX_BYTES = 1200000
const random = () => randomBytes(24).toString('hex')
const count = x => Number.isSafeInteger(x) && x >= 0 && x < 10000000

// Refuse anything except a small, bounded browser JPEG. Never interpret text from a frame.
function jpeg(data) {
  if (typeof data !== 'string' || !data.startsWith('/9j/') || data.length > MAX_BYTES ||
      !/^[A-Za-z0-9+/]+=*$/.test(data)) return false
  const b = Buffer.from(data, 'base64')
  if (b.toString('base64') !== data || b.at(-2) !== 255 || b.at(-1) !== 217) return false
  for (let p = 2; p + 9 < b.length;) {
    if (b[p] !== 255) return false
    const marker = b[p+1], n = b.readUInt16BE(p+2)
    if (n < 2 || p + n + 2 > b.length) return false
    if (marker === 192 || marker === 194) {
      const h = b.readUInt16BE(p+5), w = b.readUInt16BE(p+7)
      return n >= 8 && w && h && w <= 1600 && h <= 1400 && w*h <= 1800000
    }
    if (marker === 218) break
    p += 2+n
  }
  return false
}

function validate(body, pending) {
  if (!pending || body?.id !== pending.id || !['image','quiet','unavailable'].includes(body.kind)) return
  const { kind, seen, keys, shown, skipped, ageMs, staleMs, data } = body
  if (![seen,keys,shown,skipped,ageMs,staleMs].every(count) || keys > seen || shown > 4) return
  if (kind === 'image' ? (!shown || !jpeg(data)) : (shown || data != null)) return
  return { kind, seen, keys, shown, skipped, ageMs, staleMs, data }
}

export async function serve({ lifetimeMs = 300000 } = {}) {
  if (!Number.isInteger(lifetimeMs) || lifetimeMs < 1000 || lifetimeMs > 300000) throw Error('Invalid duration')
  const key = random(), expires = Date.now() + lifetimeMs
  let host, pipe, pending, stopped = false, tick, timer, ready = false, pulse = 0
  let resolveClosed
  const closed = new Promise(resolve => { resolveClosed = resolve })
  function finish(result) {
    if (!pending) return
    const item = pending
    pending = null
    clearTimeout(item.timer)
    item.resolve(result)
  }
  function send(obj) {
    if (pipe && !pipe.destroyed) pipe.write(JSON.stringify(obj) + '\n')
  }
  function stop() {
    if (stopped) return
    stopped = true
    finish({ kind:'closed' })
    clearTimeout(timer)
    clearInterval(tick)
    send({ op:'stop' })
    pipe?.end()
    server.close()
    server.closeAllConnections()
    resolveClosed()
  }
  function take(op='story', waitMs=0) {
    if (!['story','now','change'].includes(op) || !Number.isInteger(waitMs) || waitMs < 0 || waitMs > 12000)
      throw Error('Invalid request')
    if (stopped || Date.now() >= expires) return Promise.resolve({ kind:'closed' })
    if (!ready) return Promise.resolve({ kind:'waiting' })
    if (pending) return Promise.resolve({ kind:'busy' })
    const id = random()
    return new Promise(resolve => {
      pending = { id, resolve, timer:setTimeout(() => {
        send({op:'cancel',id})
        finish({kind:'timeout'})
      },waitMs + 2500) }
      send({ op, id, waitMs })
    })
  }
  async function route(req,res) {
    const reply = code => { res.writeHead(code); res.end() }
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('Permissions-Policy','camera=(), microphone=(), display-capture=(self)')
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; media-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    if (stopped || req.headers.host !== host) return reply(403)
    if (req.method === 'GET' && types.has(req.url)) {
      const file = types.get(req.url)
      const data = await readFile(new URL(file, import.meta.url))
      res.setHeader('Content-Type',mime[file.split('.').pop()] + '; charset=utf-8')
      return res.end(data)
    }
    if (req.method !== 'POST' || req.headers.origin !== 'http://' + host ||
        req.headers['x-vision'] !== key) return reply(403)
    if (req.url === '/pipe') {
      if (pipe) return reply(409)
      pipe = res
      res.writeHead(200, { 'Content-Type':'application/x-ndjson' })
      res.once('close', stop)
      res.once('error', stop)
      pulse = Date.now()
      send({ op:'open', expires })
      tick = setInterval(() => {
        if (Date.now() - pulse > 9000) return stop()
        send({ op:'ping' })
      }, 2000)
      return
    }
    if (!pipe) return reply(409)
    if (req.url === '/pulse') { pulse = Date.now(); return reply(204) }
    if (req.url === '/ready' && !ready) { ready = true; return reply(204) }
    if (req.url === '/stop') { reply(204); return stop() }
    if (req.url !== '/result' || !ready || !pending) return reply(409)
    const length = Number(req.headers['content-length'])
    if (!Number.isSafeInteger(length) || length <= 0 || length > MAX_BYTES + 512) return reply(413)
    const parts = []
    let n = 0
    for await (const chunk of req) {
      n += chunk.length
      if (n > length) return reply(413)
      parts.push(chunk)
    }
    const result = validate(JSON.parse(Buffer.concat(parts).toString('utf8')), pending)
    if (!result || stopped || Date.now() >= expires) return reply(400)
    finish(result)
    reply(204)
  }
  const server = createServer({ maxHeaderSize:4096, headersTimeout:6000, requestTimeout:10000 },
    (req,res) => { route(req,res).catch(() => {
      if (!res.headersSent) res.writeHead(400)
      res.end()
    }) })
  server.maxConnections = 12
  await new Promise((resolve,reject) => server.once('error',reject).listen(0, '127.0.0.1',resolve))
  host = '127.0.0.1:' + server.address().port
  timer = setTimeout(stop, lifetimeMs)
  return { url:'http://' + host + '/#' + key, stop, closed, take,
    status:() => ({ kind:stopped ? 'closed' : ready ? 'ready' : 'waiting',
      remaining:Math.max(0,Math.ceil((expires-Date.now())/1000)) }) }
}
