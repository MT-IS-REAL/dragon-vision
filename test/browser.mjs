// Run with node, in a fresh headless browser. No desktop/camera stream is opened.
// The only source is a test canvas; even the chooser is a test double.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { renderedOverlays } from './overlay-browser.mjs'
import { serve } from '../src/vision-share.mjs'

const require = createRequire(import.meta.url)
const local = name => require(name)
const {chromium} = local('playwright')
const jpeg = local('jpeg-js')
const browser = await chromium.launch({headless:true,channel:process.env.VISION_TEST_BROWSER || 'msedge'})
const errors = []
const links = []
const colors = ['#224a72','#ec8939','#36b193','#923a65']

async function fixture(link, mode = 'window') {
  if (!link) {
    link = await serve({lifetimeMs:59000})
    links.push(link)
  }
  const p = await browser.newPage({ viewport:{ width:1100,height:910 } })
  p.setDefaultTimeout(4800)
  p.on('pageerror',e => errors.push(e.message))
  await p.route('**/*',r => {
    const url = new URL(r.request().url())
    if (url.origin === new URL(link.url).origin) return r.continue()
    return r.abort()
  })
  await p.addInitScript(palette => {
    const c = document.createElement('canvas')
    c.width = 800
    c.height = 450
    window.testCanvas = c
    const g = c.getContext('2d')
    let index = 0
    window.mode = 'monitor'
    window.draw = n => {
      index = n
      g.fillStyle = palette[index]
      g.fillRect(0,0,800,450)
      g.fillStyle = '#fff'
      g.font = 'bold 52px Segoe UI'
      g.fillText(['Preparing','Check settings','Complete','Retry'][n],56,126)
      g.font = '24px Segoe UI'
      g.fillText('WINDOW OBSERVER   /   TEST SIGNAL',58,342)
      g.fillRect(58,372,110+180*n,8)
    }
    window.draw(0)
    let replay
    window.replayDemo = async encoded => {
      const bytes=Uint8Array.from(atob(encoded),s=>s.charCodeAt(0))
      const frame = await createImageBitmap(new Blob([bytes],{type:'image/png'}))
      replay?.close()
      replay = frame
      c.width = frame.width
      c.height = frame.height
      g.drawImage(frame,0,0)
    }
    setInterval(()=>replay ? g.drawImage(replay,0,0) : window.draw(index),84)
    Object.defineProperty(navigator.mediaDevices,'getDisplayMedia',{ value:async opts => {
      if (opts.audio !== false || opts.monitorTypeSurfaces !== 'exclude') throw Error('Invalid constraints')
      if (window.mode === 'cancel') throw new DOMException('cancel','NotAllowedError')
      if (window.mode === 'blocked') throw new DOMException('blocked','NotReadableError')
      const stream = c.captureStream(12)
      if (window.mode === 'silent') {
        window.MediaStreamTrackProcessor = class {
          readable = new ReadableStream()
        }
      }
      const track = stream.getVideoTracks()[0]
      window.testTrack = track
      const displaySurface = window.mode === 'silent' ? 'window' : window.mode
      Object.defineProperty(track,'getSettings',{configurable:true,value:()=>({displaySurface})})
      if (window.mode === 'broken') Object.defineProperty(track,'getSettings',{value:()=>{throw Error('bad settings')}})
      if (window.mode === 'multi') {
        window.extra = track.clone()
        stream.addTrack(window.extra)
      }
      return stream
    } })
  },colors)
  await p.goto(link.url)
  await p.waitForSelector('#start:enabled')
  if (await p.locator('html').getAttribute('lang') !== 'zh-CN') await p.click('#language')
  assert.equal(await p.locator('#start').textContent(), '选择窗口')
  assert.ok(await p.isVisible('#scope'))
  assert.match(await p.textContent('#scope'), /单个标签页.*其他标签标题.*地址栏/)
  assert.equal(await p.getAttribute('#start','aria-describedby'),'scope notice')
  await p.click('#language')
  assert.equal(await p.locator('#start').textContent(), 'Choose a window')
  assert.match(await p.textContent('#scope'), /one tab.*other tab titles.*address bar/)
  await p.setViewportSize({width:360,height:800})
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),360)
  await p.setViewportSize({width:1100,height:910})
  await p.click('#language')
  if (process.env.VISION_PREVIEW && mode !== 'silent') {
    await sleep(550)
    await p.screenshot({path:join(process.env.VISION_PREVIEW,'landing.png')})
  }
  assert.equal(await p.evaluate(()=>location.hash),'')
  for (const [mode,hint] of [['cancel','未获共享权限'],['blocked','窗口不可用'],['monitor','已拒绝'],['broken','已拒绝'],['multi','已拒绝']]) {
    await p.evaluate(mode=>{window.mode=mode},mode)
    await p.click('#start')
    await p.waitForSelector('#start:enabled')
    assert.ok((await p.locator('#hint').textContent()).includes(hint))
    assert.ok(await p.evaluate(()=>[window.testTrack,window.extra].every(t=>!t || t.readyState === 'ended')))
    assert.equal((await link.status()).kind,'waiting')
  }
  await p.evaluate(mode=>{ window.mode=mode },mode)
  await p.click('#start')
  if (mode === 'silent') {
    await p.waitForFunction(()=>document.querySelector('#status').textContent === '等待第一帧')
    assert.equal((await link.status()).kind,'waiting')
    await p.waitForFunction(()=>window.testTrack.readyState === 'ended',null,{timeout:13500})
    assert.match(await p.locator('#heading').textContent(),/没有收到画面/)
    assert.equal(await p.locator('#preview').isVisible(),false)
    await p.close()
    await link.closed
    assert.equal(link.status().kind,'closed')
    console.log('Passed no-frame timeout and track release')
    return
  }
  await p.waitForSelector('#status.live')
  assert.equal(await p.textContent('#badge'),mode==='browser' ? '单个标签页' : '整个窗口')
  assert.match(await p.textContent('#scope'),mode==='browser' ? /正在共享单个标签页/ : /正在共享整个窗口.*其他标签标题/)
  await p.click('#language')
  assert.equal(await p.textContent('#badge'),mode==='browser' ? 'Single tab' : 'Whole window')
  assert.match(await p.textContent('#scope'),mode==='browser' ? /Sharing one tab/ : /Sharing the whole window/)
  await p.click('#language')
  for (let i=0;i<50 && (await link.status()).kind!=='ready';i++) await sleep(30)
  assert.equal((await link.status()).kind,'ready')
  return { p, link }
}

// Paint a scrolling synthetic signal, briefly overlay a toast and inspect
// actual MCP JPEGs. The full screen and the OS picker are never accessed.
async function checkMotion(p,read) {
  await p.evaluate(()=>{
    const g=window.testCanvas.getContext('2d')
    window.renderMotion=(t,translucent=false)=>{
      g.fillStyle='#0a1c2a'
      g.fillRect(0,0,800,450)
      for(let i=0;i<80;i++) {
        const x=i*10
        const v=(x+t*.33)*.042
        const height=40+Math.abs(170*Math.sin(v)+92*Math.cos(v*1.75))
        g.fillStyle=i%3===0?'#487dbc':'#3da898'
        g.fillRect(x,240-height/2,8,height)
      }
      g.fillStyle='#c5e2ec'
      g.font='bold 22px Consolas'
      g.fillText('DRAGON VISION    /    MOTION TEST',24,42)
      g.fillText((t/1000).toFixed(2)+' s',676,42)
      if (t>=1480 && t<1830) {
        g.fillStyle=translucent?'rgba(242,54,196,.55)':'#ffc04e'
        g.beginPath()
        g.roundRect(464,104,302,76,12)
        g.fill()
        g.fillStyle=translucent?'#fff':'#312100'
        g.font='bold 26px Segoe UI'
        g.fillText(translucent?'Saved    DV-508':'Frame delay   DV-427',486,152)
      }
    }
  })
  // Simulate the same signal at several rates and sampler phases before
  // checking the real-time browser, stream and JPEG path below.
  const rates=await p.evaluate(async()=>{
    const {Keyframes,WIDTH,HEIGHT}=await import('/vision-frame.mjs')
    const mini=document.createElement('canvas')
    mini.width=WIDTH
    mini.height=HEIGHT
    const ctx=mini.getContext('2d',{willReadFrequently:true,alpha:false})
    const hits={}
    for (const fps of [12,10,8,6]) {
      hits[fps]=0
      for (let start=0;start<80;start+=5) {
        const frames=new Keyframes()
        const sample=t=>{
          ctx.drawImage(window.testCanvas,0,0,WIDTH,HEIGHT)
          frames.sample(ctx.getImageData(0,0,WIDTH,HEIGHT).data,t,()=>({release(){}}))
        }
        window.draw(0)
        sample(-200)
        frames.acknowledge(1)
        for(let t=start;t<4600;t+=1000/fps) {
          window.renderMotion(t)
          sample(t)
        }
        if (frames.select(4800).some(x=>x.at>=1480 && x.at<1830)) hits[fps]++
        frames.clear()
      }
    }
    window.draw(0)
    return hits
  })
  console.log('Moving canvas: hits per 16 start offsets at each fps',rates)
  for(const [fps,hits] of Object.entries(rates)) assert.ok(hits>=12,fps+' fps retained '+hits+'/16')
  await sleep(250)
  await read('now')
  await verifySheet(p,read,false)
  await verifySheet(p,read,true)
}

async function verifySheet(p,read,translucent) {
  await p.evaluate(glass=>{
    const start=performance.now()
    window.draw=()=>window.renderMotion(performance.now()-start,glass)
    window.draw()
  },translucent)
  await sleep(4600)
  await p.evaluate(()=>{window.draw=()=>{}})
  await sleep(250)
  const history=await read('story')
  const current=await read('now')
  function panelPixels(result) {
    assert.equal(result.kind,'image')
    const {data}=jpeg.decode(Buffer.from(result.data,'base64'),{useTArray:true})
    let n=0
    for(let i=0;i<data.length;i+=4) {
      const r=data[i],g=data[i+1],b=data[i+2]
      if (translucent ? r>112 && r-g>32 && b-g>36 : r>225 && g>152 && g<220 && b<120) n++
    }
    return n
  }
  assert.equal(history.shown,4)
  assert.ok(history.skipped>6)
  const type=translucent?'overlay':'motion'
  assert.ok(panelPixels(history)>3000,'missing notice in '+type+' sheet')
  assert.equal(panelPixels(current),0)
  if (process.env.VISION_MOTION_PREVIEW) {
    const fs=await import('node:fs/promises')
    await fs.writeFile(join(process.env.VISION_MOTION_PREVIEW,type+'.jpg'),Buffer.from(history.data,'base64'))
  }
  console.log(type,'350 ms toast in story, absent in now',history.shown,history.skipped)
}

// Keep the synthetic runs isolated from the live track and MCP timing tests.
async function checkOverlays(extra) {
  const link=await serve({lifetimeMs:59000})
  const p=await browser.newPage()
  try {
    await p.route('**/*',r=>new URL(r.request().url()).origin===new URL(link.url).origin ? r.continue() : r.abort())
    await p.goto(link.url)
    const rows=await p.evaluate(renderedOverlays,extra)
    const totals=Object.values(rows).reduce((r,x)=>({clips:r.clips+x.clips,hits:r.hits+x.hits}),{clips:0,hits:0})
    console.log(extra?'Extra overlays':'Overlay regression',rows,totals)
    assert.equal(totals.clips,160)
    // Font rasterization varies between machines. Only the fixed development
    // set has a floor. Keep the separate evaluation batch descriptive.
    if(!extra) {
      for(const k of ['editor','map','signal'])assert.ok(rows[k].hits>=24,k)
      assert.ok(totals.hits>=130)
    }
  } finally {
    await p.close()
    link.stop()
  }
}

async function checkMcp() {
  const child=spawn(process.execPath,[fileURLToPath(new URL('../src/vision-mcp.mjs',import.meta.url))],
    {stdio:['pipe','pipe','inherit'],windowsHide:true})
  const pending=new Map()
  let id=0
  const lines=createInterface({input:child.stdout})
  lines.on('line',line=>{
    const q=JSON.parse(line)
    pending.get(q.id)?.(q)
    pending.delete(q.id)
  })
  const call=(method,params)=>new Promise((resolve,reject)=>{
    const k=++id
    const time=setTimeout(()=>reject(Error('MCP response timed out')),4500)
    pending.set(k,q=>{clearTimeout(time); resolve(q)})
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:k,method,params})+'\n')
  })
  const run=async args=>{
    const q=await call('tools/call',{name:'dragon_vision',arguments:args})
    const [text,img]=q.result.content
    if (img) {assert.equal(img.type,'image');assert.equal(img.mimeType,'image/jpeg')}
    return {...JSON.parse(text.text),data:img?.data}
  }
  try {
    const init=await call('initialize',{protocolVersion:'2025-06-18',
      capabilities:{},clientInfo:{name:'fixture',version:'1'}})
    assert.equal(init.result.protocolVersion,'2025-06-18')
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n')
    assert.deepEqual((await call('tools/list')).result.tools.map(t=>t.name),['dragon_vision'])
    const {url,handle}=await run({op:'open'})
    assert.equal((await run({op:'open'})).kind,'busy')
    assert.equal((await run({op:'now',handle:'0'.repeat(32)})).kind,'no-session')
    const read=op=>run({op,handle})
    const {p}=await fixture({url,status:()=>read('status')},'browser')
    const delays=[]
    for(let i=0;i<10;i++) {
      const start=performance.now()
      const r=await read('now')
      delays.push(Math.round(performance.now()-start))
      assert.deepEqual(extract(r).labels,[0])
    }
    console.log('Direct stdio round trips with JPEG (ms)',JSON.stringify(delays))
    const waiting=read('change')
    const t=performance.now()
    await p.evaluate(()=>window.draw(1))
    const diff=await waiting
    console.log('Change to stdio image return (ms)',Math.round(performance.now()-t))
    assert.deepEqual(extract(diff).labels,[1])
    await checkMotion(p,read)
    const idle=read('change')
    assert.equal((await read('stop')).kind,'closed')
    assert.equal((await idle).kind,'closed')
    assert.equal((await read('status')).kind,'no-session')
    await p.waitForFunction(()=>window.testTrack.readyState==='ended')
    await p.close()
    console.log('Passed isolated stdio process, handle, stop, pending cancellation and track release')
  } finally {child.stdin.end();lines.close()}
}
function extract(r) {
  assert.equal(r.kind,'image')
  const data = Buffer.from(r.data,'base64')
  const img = jpeg.decode(data,{ useTArray:true })
  const labels = []
  for (let i=0;i<r.shown;i++) {
    const x = r.shown === 1 ? img.width/2 : r.shown === 3 ? [255,255,955][i] : i%2*700 + 350
    const y = r.shown === 1 ? img.height/2 : r.shown === 3 ? [175,493,334][i] : Math.floor(i/2)*427 + 225
    const n = (y*img.width+x)*4
    const label = colors.findIndex(color => [0,1,2].every(d=>
      Math.abs(img.data[n+d]-parseInt(color.slice(1+d*2,3+d*2),16)) < 10))
    assert.notEqual(label,-1)
    labels.push(label)
  }
  return { labels, bytes:data.length, samples:r.seen, keys:r.keys, skipped:r.skipped }
}
async function checkDemo() {
  const p=await browser.newPage({viewport:{width:375,height:820}})
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto(new URL('../examples/demo.html',import.meta.url).href)
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),375)
  assert.deepEqual(errors,[])
  await p.evaluate(()=>{
    const panel=document.querySelector('#panel')
    new MutationObserver(()=>{
      if (panel.classList.contains('warn')) window.alertCode=document.querySelector('#code').textContent
    }).observe(panel,{attributes:true,attributeFilter:['class']})
  })
  await p.click('#play')
  await p.waitForSelector('#panel.done',{timeout:6500})
  const code=await p.evaluate(()=>window.alertCode)
  assert.match(code,/^DV-[0-9]{3}$/)
  assert.equal(await p.locator('#answer').isVisible(),false)
  assert.equal(await p.locator('#code').textContent(),'—')
  await p.click('#show')
  assert.ok((await p.locator('#answer').textContent()).includes(code))
  await p.close()
  console.log('Offline demo passed, including the hidden result and reveal')
}
// Render the bundled demo in a separate headless page. Feed its pixels to the
// test canvas, never to the native screen picker. Only the demo clock is frozen.
async function checkReplay() {
  const demo=await browser.newPage({viewport:{width:1100,height:850},locale:'zh-CN'})
  const {p,link}=await fixture()
  const start = new Date('2025-01-01T00:00:00Z')
  await demo.clock.install({time:start})
  await demo.clock.pauseAt(new Date(start.getTime()+10000))
  await demo.goto(new URL('../examples/demo.html',import.meta.url).href)
  const transfer = async () => {
    const png = await demo.screenshot()
    await p.evaluate(data=>window.replayDemo(data),png.toString('base64'))
    await sleep(195)
  }
  await transfer()
  assert.equal((await link.take('now')).kind,'image')
  await demo.evaluate(()=>document.getElementById('play').click())
  for (let i=0;i<16;i++) {
    await demo.clock.runFor(255)
    await transfer()
  }
  assert.ok(await demo.locator('#panel.done').count())
  const result = await link.take('story')
  assert.equal(result.kind,'image')
  const bytes=Buffer.from(result.data,'base64')
  const {data}=jpeg.decode(bytes,{useTArray:true})
  let amber=0
  for(let i=0;i<data.length;i+=4)
    if(data[i]>235 && data[i+1]>160 && data[i+1]<205 && data[i+2]<135) amber++
  assert.ok(amber>5000,'missing amber alert in the returned JPEG')
  assert.ok(result.shown>=2 && result.shown<=4,'expected a contact sheet')
  assert.equal((await link.take('story')).kind,'quiet')
  if(process.env.VISION_DEMO_PREVIEW) {
    const fs = await import('node:fs/promises')
    await fs.writeFile(join(process.env.VISION_DEMO_PREVIEW,'demo-story.jpg'),bytes)
  }
  console.log('Bundled demo replay: amber panel retained',result.keys,result.shown,result.skipped)
  await demo.close()
  await p.close()
  await link.closed
}
try {
  await Promise.all([fixture(undefined,'silent'),checkDemo().then(checkReplay)])
  const {p,link} = await fixture()
  const first = extract(await link.take('now'))
  assert.deepEqual(first.labels,[0])
  assert.equal((await link.take('change',340)).kind,'quiet')
  const event = link.take('change',1800)
  const start = performance.now()
  await p.evaluate(()=>window.draw(3))
  const next = await event
  const timing = Math.round(performance.now()-start)
  assert.deepEqual(extract(next).labels,[3])
  console.log('Canvas change to returned JPEG (ms)',timing)
  if (process.env.VISION_PREVIEW) await p.screenshot({path:join(process.env.VISION_PREVIEW,'live.png')})
  const delays = []
  for (let i=0;i<12;i++) {
    const waiting = link.take('change',1700)
    const t = performance.now()
    await p.evaluate(n=>window.draw(n),i%3)
    const result = await waiting
    delays.push(Math.round(performance.now()-t))
    assert.deepEqual(extract(result).labels,[i%3])
    assert.equal((await link.take('story')).kind,'quiet')
  }
  console.log('Changes, no manual retries (ms)',JSON.stringify(delays))
  const pending = link.take('change',3000)
  await p.click('#stop')
  assert.equal(await p.isVisible('#scope'),false)
  assert.equal(await p.isVisible('#badge'),false)
  assert.equal((await pending).kind,'closed')
  await link.closed
  assert.equal(await p.evaluate(()=>window.testTrack.readyState),'ended')
  assert.equal(await p.locator('#preview').isVisible(),false)
  await p.close()
  const test = await fixture()
  const read = op => test.link.take(op)
  const initial = extract(await read('now'))
  const t0 = performance.now()
  await test.p.evaluate(()=>{
    setTimeout(()=>window.draw(1),1200)
    setTimeout(()=>window.draw(0),1550)
    setTimeout(()=>window.draw(2),6000)
  })
  await sleep(10000)
  const before = performance.now()
  const recent = await read('story')
  const after = performance.now()
  const single = await read('now')
  const end = performance.now()
  console.log('Consecutive readings',recent.kind,single.kind)
  const series = extract(recent), current = extract(single)
  assert.deepEqual(series.labels,[1,0,2])
  assert.deepEqual(current.labels,[2])
  assert.equal((await read('story')).kind,'quiet')
  if (process.env.VISION_PREVIEW) {
    const fs = await import('node:fs/promises')
    await fs.writeFile(join(process.env.VISION_PREVIEW,'samples.jpg'),Buffer.from(recent.data,'base64'))
  }
  console.log(JSON.stringify({ elapsedMs:Math.round(before-t0), initial, series,
    seriesMs:Math.round(after-before), current, currentMs:Math.round(end-after) }))
  await test.p.close()
  await test.link.closed
  assert.equal(test.link.status().kind,'closed')
  assert.deepEqual(errors,[])
  console.log('Passed browser transport, denial, static suppression, transient, stop and close')
  await checkMcp()
  await checkOverlays(false)
  if (process.argv.includes('--extended')) await checkOverlays(true)
  assert.deepEqual(errors,[])
} finally {
  links.forEach(l=>l.stop())
  await browser.close()
}
