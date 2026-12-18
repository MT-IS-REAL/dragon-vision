import { Keyframes, WIDTH, HEIGHT } from './vision-frame.mjs'

const el = id => document.getElementById(id)
const translations = {
  '只看网页请选单个标签页。共享整个浏览器窗口会带上其他标签标题和地址栏。':'For a web page, share one tab. A browser window also shows other tab titles and the address bar.',
  '正在共享单个标签页。请勿在此页打开私密内容。':'Sharing one tab. Keep private content out of this tab.',
  '正在共享整个窗口。浏览器的其他标签标题、地址栏和切换后的页面也可能可见。':'Sharing the whole window. Other tab titles, the address bar and any tab you switch to may be visible.',
  '单个标签页':'Single tab',
  '整个窗口':'Whole window',
  '正在连接':'Connecting', '等待选择':'Waiting', '正在观察':'Sharing',
  '窗口观察':'Window sharing', '一次只看你选的窗口或标签页，最长 5 分钟。':'Share one window or tab for up to five minutes.',
  '尚未共享画面':'Nothing shared yet', '先收起敏感内容，再选择窗口。':'Hide sensitive content before choosing a window.',
  '本机预览':'Local preview', '本机采样':'Samples', '关键帧':'Keyframes', '已返回客户端':'Images sent',
  '不采集音频，不保存录像':'No audio or video recording',
  '共享后，AI 客户端可请求图片，也可能将其发送给模型服务商。停止共享不会撤回已交付的图片。':'While sharing, your AI client can request images and may send them to a model provider. Stopping cannot recall images already sent.',
  '请在浏览器里选择窗口或标签页。':'Use the browser picker to select a window or tab.',
  '选择中…':'Choosing…', '正在读取所选画面…':'Reading your selection…',
  '未获共享权限。可以重新选择，或检查浏览器和系统权限。':'No access granted. Try again or check your browser and system permissions.',
  '没有收到画面。请让目标窗口保持可见，再用新链接重试。':'No frames received. Keep the window visible and try a new link.',
  '窗口不可用。请检查窗口是否可见，然后重新选择。':'Source unavailable. Make sure the window is visible and try again.',
  '选择窗口':'Choose a window', '停止共享':'Stop sharing',
  '画面变化在本机筛选 · 最多保留近 15 秒内的 10 帧 · 关闭此页即停止':'Local change detection · Up to 10 keyframes from the last 15 seconds · Close this page to stop',
  '共享已结束':'Sharing ended', '已关闭':'Closed', '临时画面已清空。再次使用时，请在聊天里重新开始。':'Preview cleared. Ask for a new link in your chat to start again.',
  '已停止':'Stopped', '读取中断，已停止共享':'Transfer interrupted. Sharing stopped.',
  '画面处理失败':'Frame processing failed', '画面读取失败':'Could not read the selected source',
  '只接收单个窗口或标签页，已拒绝整屏或来源不明的共享。':'Choose a single window or tab. Full screens and unknown sources are rejected.',
  '连接已结束':'Connection closed', '等待第一帧':'Waiting for a frame',
  '当前浏览器无法读取画面':'This browser could not read the shared window',
  '未共享。可重新选择，或使用支持窗口共享的 Edge / Chrome。':'Nothing shared. Try again in a desktop version of Edge or Chrome.',
  '请用 Edge 或 Chrome 打开新的链接':'Open a new link in Edge or Chrome',
  '连接已到期':'Session expired', '连接已中断':'Connection interrupted',
  '请使用聊天里新生成的一次性链接':'Ask your AI client for a new one-time link',
  '链接已用过或连接中断':'Link already used or connection lost'
}
let english = !navigator.language.toLowerCase().startsWith('zh')
const labels = new Map()
function label(id, zh) {
  labels.set(id, zh)
  el(id).textContent = english ? translations[zh] ?? zh : zh
}
for (const id of ['title','sub','status','heading','hint','badge','samplesLabel','keptLabel','readsLabel','scope','note','notice','start','stop','foot'])
  label(id,el(id).textContent)
function language() {
  document.documentElement.lang = english ? 'en' : 'zh-CN'
  document.title = 'Dragon Vision · ' + el('title').textContent
  el('clock').setAttribute('aria-label',english ? 'Remaining time' : '连接剩余时间')
  el('language').lang = english ? 'zh-CN' : 'en'
  el('language').textContent = english ? '中文' : 'English'
}
language()
el('language').onclick = () => {
  english = !english
  for (const [id,zh] of labels) label(id,zh)
  language()
}
const key = location.hash.slice(1)
history.replaceState(null, '', '/')
const abort = new AbortController()
const frames = new Keyframes()
const preview = el('preview')
const mini = document.createElement('canvas')
mini.width = WIDTH
mini.height = HEIGHT
const sensor = mini.getContext('2d', { willReadFrequently:true, alpha:false })
let stream, reader, fallback, firstFrame, clock, expires, lastBeat, active, ended, job, busy
let latestAt = -Infinity, pictures = 0, nextUpdate = 0

async function post(path, data) {
  const r = await fetch(path, { method:'POST', headers:{ 'X-Vision':key },
    body:data, signal:abort.signal, credentials:'omit', redirect:'error' })
  if (!r.ok) throw Error(String(r.status))
  return r
}

function finish(message='共享已结束') {
  if (ended) return
  ended = true
  active = false
  clearTimeout(firstFrame)
  clearInterval(fallback)
  clearInterval(clock)
  clearTimeout(job?.timer)
  job = null
  reader?.cancel().catch(() => {})
  stream?.getTracks().forEach(t => t.stop())
  stream = null
  frames.clear()
  preview.width = mini.width = 1
  preview.hidden = el('badge').hidden = el('stop').hidden = true
  el('scope').hidden = true
  el('placeholder').hidden = false
  el('status').className = ''
  label('status','已关闭')
  label('heading',message)
  label('hint','临时画面已清空。再次使用时，请在聊天里重新开始。')
  el('clock').textContent = '00:00'
  el('start').disabled = true
  el('start').hidden = false
  label('start','已停止')
  abort.abort()
}

function stop() {
  if (!ended && expires) fetch('/stop',{ method:'POST', headers:{'X-Vision':key},
    keepalive:true, credentials:'omit', redirect:'error' }).catch(() => {})
  finish()
}
el('stop').onclick = stop
addEventListener('pagehide', stop, { once:true })

function fit(canvas, w, h, maxW, maxH) {
  const scale = Math.min(1, maxW / w, maxH / h)
  const x = Math.max(1,Math.round(w * scale)), y = Math.max(1,Math.round(h * scale))
  if (canvas.width !== x) canvas.width = x
  if (canvas.height !== y) canvas.height = y
}

function snapshot() {
  const c = document.createElement('canvas')
  fit(c,preview.width,preview.height,1100,700)
  c.getContext('2d',{alpha:false}).drawImage(preview,0,0,c.width,c.height)
  return { canvas:c, release(){ c.width = c.height = 1 } }
}

function sheet(items, at) {
  if (items.length === 1) return items[0].image.canvas
  const c = document.createElement('canvas')
  const trio = items.length === 3
  const height = trio ? 286 : 395
  c.width = 1400
  c.height = Math.ceil(items.length/2) * (height + 32)
  const g = c.getContext('2d',{alpha:false})
  g.fillStyle = '#10161d'
  g.fillRect(0,0,c.width,c.height)
  g.fillStyle = '#bdf8dc'
  g.font = 'bold 18px Consolas, monospace'
  for (const [i,item] of items.entries()) {
    const src = item.image.canvas
    const newest = trio && i===2
    const width = trio ? newest ? 890 : 510 : 700
    const available = newest ? c.height-32 : height
    const scale = Math.min((width-4)/src.width,available/src.height)
    const x = trio ? newest ? 510 : 0 : (i%2)*700
    const y = (trio ? i===1 : i>=2) ? height+32 : 0
    const w = src.width*scale, h = src.height*scale
    g.drawImage(src,x+(width-w)/2,y+32+(available-h)/2,w,h)
    g.fillText('#'+item.id+'   -'+((at-item.at)/1000).toFixed(2)+' s',x+10,y+23)
  }
  return c
}

function asJpeg(canvas) {
  for (const q of [.86,.68,.48]) {
    const value = canvas.toDataURL('image/jpeg',q).split(',')[1]
    if (value && value.length < 1200000) return value
  }
  return null
}

async function deliver() {
  if (!job || ended) return
  if (busy) return
  busy = true
  const { id, op, timer } = job
  job = null
  clearTimeout(timer)
  const at = performance.now()
  const keys = frames.sequence
  const items = op === 'now' ? [] : frames.select(at)
  const source = op === 'now' ? preview : items.length ? sheet(items, at) : null
  const data = source && asJpeg(source)
  const shown = data ? Math.max(1,items.length) : 0
  const meta = { id, kind:data ? 'image' : source ? 'unavailable' : 'quiet',
    seen:frames.seen, keys, shown, skipped:Math.max(0,keys-frames.delivered-shown),
    ageMs:Math.round(at-(items.at(-1)?.at ?? latestAt)), staleMs:Math.round(at-latestAt), data }
  try {
    await post('/result',JSON.stringify(meta))
    if (ended) return
    if (data || !source) frames.acknowledge(keys)
    if (data) el('reads').textContent = ++pictures
  } catch { finish('读取中断，已停止共享') }
  finally {
    busy = false
    // A second command may arrive before the first HTTP acknowledgement.
    if (job && !ended) schedule()
  }
}

function dispatch() { deliver().catch(()=>finish('画面处理失败')) }
function schedule() {
  if (!job || busy || ended) return
  clearTimeout(job.timer)
  const ready = job.op !== 'change' || frames.select(performance.now()).length
  job.timer = setTimeout(dispatch,ready ? 0 : Math.max(0,job.deadline-performance.now()))
}

function sample(source, w, h) {
  if (ended || !w || !h) return
  const at = performance.now()
  if (at - latestAt < 74) return
  latestAt = at
  fit(preview,w,h,1440,936)
  const ctx = preview.getContext('2d',{alpha:false})
  ctx.drawImage(source,0,0,preview.width,preview.height)
  sensor.drawImage(source,0,0,WIDTH,HEIGHT)
  const keep = frames.sample(sensor.getImageData(0,0,WIDTH,HEIGHT).data,at,snapshot)
  if (!active) {
    clearTimeout(firstFrame)
    active = true
    post('/ready').catch(() => finish('连接已结束'))
    el('status').className='live'
    label('status','正在观察')
    preview.hidden = el('badge').hidden = false
    el('placeholder').hidden = true
  }
  if (keep || at >= nextUpdate) {
    el('samples').textContent = frames.seen
    el('kept').textContent = frames.sequence
    nextUpdate = at + 300
  }
  if (job && keep) dispatch()
}

async function watchDisplay(track) {
  // Only the display track explicitly returned by getDisplayMedia. No microphone.
  if (typeof MediaStreamTrackProcessor === 'function') {
    reader = new MediaStreamTrackProcessor({ track, maxBufferSize:1 }).readable.getReader()
    while (!ended) {
      const {value,done} = await reader.read()
      if (done) return stop()
      try { sample(value,value.displayWidth,value.displayHeight) }
      finally { value.close() }
    }
  } else {
    const video = document.createElement('video')
    video.muted = true
    video.srcObject = stream
    await video.play()
    if (ended) return
    fallback = setInterval(() => {
      try { if (video.readyState >= 2) sample(video,video.videoWidth,video.videoHeight) }
      catch { finish('画面读取失败') }
    },100)
  }
}

el('start').onclick = async () => {
  if (ended || stream || el('start').disabled) return
  el('start').disabled = true
  label('start','选择中…')
  label('hint','请在浏览器里选择窗口或标签页。')
  try {
    const selected = await navigator.mediaDevices.getDisplayMedia({
      video:{ displaySurface:'window',frameRate:{ ideal:12,max:12 } }, audio:false,
      selfBrowserSurface:'exclude', monitorTypeSurfaces:'exclude', surfaceSwitching:'exclude',
    })
    if (ended) { selected.getTracks().forEach(t => t.stop()); return }
    const [track] = selected.getVideoTracks()
    let surface, allowed = false
    try {
      surface = track?.getSettings().displaySurface
      allowed = selected.getTracks().length === 1 && track?.readyState === 'live' &&
        ['window','browser'].includes(surface)
    } catch { /* Missing source information must release the selection too. */ }
    if (!allowed) {
      selected.getTracks().forEach(t => t.stop())
      label('hint','只接收单个窗口或标签页，已拒绝整屏或来源不明的共享。')
      return
    }
    stream = selected
    label('badge',surface === 'browser' ? '单个标签页' : '整个窗口')
    label('scope',surface === 'browser' ? '正在共享单个标签页。请勿在此页打开私密内容。' : '正在共享整个窗口。浏览器的其他标签标题、地址栏和切换后的页面也可能可见。')
    track.addEventListener('ended',stop,{ once:true })
    track.addEventListener('mute',stop,{ once:true })
    el('stop').hidden = false
    el('start').hidden = true
    label('status','等待第一帧')
    label('hint','正在读取所选画面…')
    firstFrame = setTimeout(()=>finish('没有收到画面。请让目标窗口保持可见，再用新链接重试。'),10000)
    await watchDisplay(track)
  } catch (error) {
    if (ended) return
    if (stream) return finish('当前浏览器无法读取画面')
    label('hint',error?.name === 'NotAllowedError' ? '未获共享权限。可以重新选择，或检查浏览器和系统权限。' :
      error?.name === 'NotReadableError' ? '窗口不可用。请检查窗口是否可见，然后重新选择。' :
      '未共享。可重新选择，或使用支持窗口共享的 Edge / Chrome。')
  } finally {
    if (!ended && !stream) {
      label('start','选择窗口')
      el('start').disabled = false
    }
  }
}

function command(cmd) {
  if (ended) return
  lastBeat = Date.now()
  if (cmd.op === 'open') {
    expires = cmd.expires
    if (!navigator.mediaDevices?.getDisplayMedia) return finish('请用 Edge 或 Chrome 打开新的链接')
    label('status','等待选择')
    el('start').disabled = false
    clock = setInterval(() => {
      const remain = Math.ceil((expires-Date.now())/1000)
      if (remain <= 0 || Date.now() - lastBeat > 8000) return finish('连接已到期')
      frames.expire(performance.now())
      el('clock').textContent = [Math.floor(remain/60),remain%60].map(n=>String(n).padStart(2,'0')).join(':')
    },500)
  } else if (cmd.op === 'ping') {
    post('/pulse').catch(() => finish('连接已中断'))
  } else if (cmd.op === 'stop') finish()
  else if (cmd.op === 'cancel' && job?.id === cmd.id) {
    clearTimeout(job.timer)
    job = null
  }
  else if (active && ['now','story','change'].includes(cmd.op)) {
    clearTimeout(job?.timer)
    job = { ...cmd, deadline:performance.now()+cmd.waitMs }
    schedule()
  }
}

async function connect() {
  if (!/^[a-f0-9]{48}$/.test(key)) return finish('请使用聊天里新生成的一次性链接')
  const res = await post('/pipe')
  const input = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf = ''
  while (!ended) {
    const {value,done} = await input.read()
    if (done) return finish()
    buf += value
    const lines = buf.split('\n')
    buf = lines.pop()
    for (const line of lines) if (line) command(JSON.parse(line))
  }
}
connect().catch(() => finish('链接已用过或连接中断'))
