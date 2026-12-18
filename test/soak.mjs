// Five-minute loopback comparison, synthetic frames only. No call to a model.
// Use the same source and clip timing for both schedules and alternate their order.
// The CPU figures include drawing the scene and decoding the replies in this test.
import {createRequire} from 'node:module'
import {performance} from 'node:perf_hooks'
import {setTimeout as delay} from 'node:timers/promises'
import os from 'node:os'
import {serve} from '../src/vision-share.mjs'
import assert from 'node:assert/strict'
const req=createRequire(import.meta.url)
const {chromium}=req('playwright'),jpeg=req('jpeg-js')
const browser=await chromium.launch({channel:process.env.VISION_TEST_BROWSER || 'msedge',headless:true})
// JSON lines on stdout contain metrics only. No test images or handles are written.
const log=obj=>console.log(JSON.stringify(obj))
const rows=[]
function inspect(data) {
 const bytes=Buffer.from(data,'base64')
 const img=jpeg.decode(bytes,{useTArray:true})
 let count=0
 for(let j=0;j<img.data.length;j+=4){
  if(img.data[j]>143 && img.data[j]-img.data[j+1]>65 && img.data[j+2]>136) count++
 }
 return {hit:count>2000,bytes:bytes.length,pixels:img.width*img.height}
}
let link
try{
 link=await serve()
 const start=performance.now()
 const p=await browser.newPage({viewport:{width:1100,height:900},locale:'zh-CN'})
 await p.route('**/*',r=>new URL(r.request().url()).origin===new URL(link.url).origin?r.continue():r.abort())
 await p.addInitScript(()=>{
  const c=document.createElement('canvas')
  c.width=1280;c.height=720
  const g=c.getContext('2d',{alpha:false})
  let state=null
  const paint=()=>{
   const t=state?Math.min(8200,performance.now()-state.t):0
   g.setTransform(c.width/960,0,0,c.height/540,0,0)
   g.fillStyle='#081623';g.fillRect(0,0,960,540)
   const variant=state?.variant??0
   g.font='bold 24px Segoe UI'
   if(variant===0){
     for(let i=0;i<80;i++){
      const h=36+Math.abs(Math.sin(i*.25+t*.0048)*144+Math.cos(i*.89-t*.0016)*70)
      g.fillStyle=i%2?'#409d9c':'#34698b'
      g.fillRect(i*12,278-h,9,2*h)
     }
   }else if(variant===1){
     g.font='16px Consolas,monospace'
     for(let i=0;i<92;i++){
       const y=i*27-t*.211
       if(y<0||y>562)continue
       g.fillStyle=i%4?'#acdcd8':'#87acc6'
       g.fillText((i+1)+'      Layer render     output_'+(i*97)+'          ' + (i%3?'ready':'checking'),26+23*(i%4),y)
     }
   }else{
    for(let i=0;i<89;i++){
     const x=((i*181+t*(.04+.007*(i%10)))%1030)-36,y=58+((i*97+t*.052)%452)
     g.fillStyle=i%3?'#418cbb':'#226288'
     g.beginPath();g.arc(x,y,12+i%25,0,Math.PI*2);g.fill()
    }
   }
   g.fillStyle='#142534';g.fillRect(0,0,960,38);g.fillStyle='#ecf6fb'
   g.fillText('Local test   '+(t/1000).toFixed(2)+' s',22,27)
   if(state?.alert && t>=state.alert && t<state.alert+350) {
     g.fillStyle='rgba(247,44,212,.73)'; g.fillRect(520,164,327,74)
     g.fillStyle='white'; g.font='bold 28px Segoe UI';g.fillText('Check output  H52',548,212)
   }
  }
  paint()
  globalThis.newClip=(w,v,alert)=>{if(w!==c.width){c.width=w;c.height=w*9/16}
   state={variant:v,alert,t:performance.now()};paint()}
  setInterval(paint,84)
  Object.defineProperty(navigator.mediaDevices,'getDisplayMedia',{value:async opt=>{
   if(opt.audio!==false||opt.monitorTypeSurfaces!=='exclude')throw Error('Unexpected selection options')
   const stream=c.captureStream(12)
   const track=globalThis.fixtureTrack=stream.getVideoTracks()[0]
   Object.defineProperty(track,'getSettings',{value:()=>({displaySurface:'browser'})})
   return stream
  }})
 })
 const top=await browser.newBrowserCDPSession(),cdp=await p.context().newCDPSession(p)
 await cdp.send('Performance.enable')
 async function stats(){
  const {processInfo}=await top.send('SystemInfo.getProcessInfo')
  const m=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]))
  return {t:Math.round(performance.now()-start),cpu:Math.round(1000*processInfo.reduce((s,x)=>s+x.cpuTime,0)),serverCPU:Math.round(Object.values(process.cpuUsage()).reduce((a,b)=>a+b)/1000),nodeMiB:+(process.memoryUsage().rss/1048576).toFixed(1),heapMiB:+(m.JSHeapUsedSize/1048576).toFixed(2),nodes:m.Nodes}
 }
 await p.goto(link.url)
 await p.click('#start')
 await p.waitForSelector('#status.live',{timeout:7000})
 await delay(250)
 const first=await link.take('now')
 assert.equal(first.kind,'image')
 log({version:browser.version(),cores:os.cpus().length,coldReadyMs:Math.round(performance.now()-start),...await stats()})
 const clips=[1400,2320,3260,4680,5770,7150,2050,3880,6950,1630,4740,6050]
 for(let i=0;i<clips.length;i++){
  const width=[1280,1920,2560][i%3],variant=Math.floor(i/3)%3
  const scale=[1,1.25,1.5,2][Math.floor(i/3)]
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1024,height:840,deviceScaleFactor:scale,mobile:false})
  for(const op of (i%2?['now','story']:['story','now'])){
   await p.evaluate(([w,v])=>window.newClip(w,v,null),[width,variant])
   await delay(400)
   const flush=await link.take('now')
   assert.equal(flush.kind,'image')
   assert.equal(inspect(flush.data).hit,false,'Unmarked clip looks like the test banner')
   const record={i,width,variant,scale,op,hit:false,bytes:0,pixels:0,requests:0,replies:0,errors:[],ms:[],...await stats()}
   const t=performance.now()
   await p.evaluate(([w,v,f])=>window.newClip(w,v,f),[width,variant,clips[i]])
   for (const tick of op==='now'?[2400,4850,8200]:[8200]){
    await delay(Math.max(0,t+tick-performance.now()))
    const send=performance.now()
    const data=await link.take(op)
    record.requests++
    record.ms.push(Math.round(performance.now()-send))
    if(data.kind!=='image'){record.errors.push(data.kind);continue}
    const {hit,bytes,pixels}=inspect(data.data)
    record.hit ||= hit
    record.bytes+=bytes
    record.pixels+=pixels
    record.replies++
    record.seen=data.seen-flush.seen;record.keys=data.keys-flush.keys
   }
   const end=await stats()
   record.cpuDiff=end.cpu-record.cpu;record.nodeDiff=end.serverCPU-record.serverCPU
   record.elapsed=end.t-record.t
   rows.push(record)
   log(record)
  }
 }
 log({check:'after clips',...await stats()})
 for(const op of ['now','story']){
  const group=rows.filter(x=>x.op===op)
  const sum=field=>group.reduce((n,x)=>n+x[field],0)
  const hits=group.filter(x=>x.hit).length
  const timings=group.map(x=>x.ms.reduce((a,b)=>a+b,0)).sort((a,b)=>a-b)
  log({summary:op,clips:group.length,hits,requests:sum('requests'),replies:sum('replies'),
   jpegBytes:sum('bytes'),pixels:sum('pixels'),browserCpuMs:sum('cpuDiff'),nodeCpuMs:sum('nodeDiff'),
   readMsPerClip:{min:timings[0],median:(timings[5]+timings[6])/2,max:timings.at(-1)}})
 }
 await link.closed
 await p.waitForFunction(()=>window.fixtureTrack.readyState==='ended',null,{timeout:12500})
 assert.equal((await link.take('now')).kind,'closed')
 log({expired:true,...await stats(),previewHidden:await p.locator('#preview').isHidden()})
 assert.ok(await p.locator('#preview').isHidden())
 assert.ok(rows.every(x=>x.requests===x.replies),'Some reads failed. See the per-clip errors.')
}finally{link?.stop();await browser.close()}
