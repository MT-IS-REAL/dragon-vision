import test from 'node:test'
import assert from 'node:assert/strict'
import { Keyframes, WIDTH, HEIGHT, difference } from '../src/vision-frame.mjs'
import { serve } from '../src/vision-share.mjs'

const still = new Uint8Array(WIDTH*HEIGHT*4)
const pixels = (color=0,n=WIDTH*HEIGHT) => still.slice().fill(color,0,n*4)
const snap = () => ({release(){}})
test('static frames and minor noise do not allocate new images',()=>{
  const f=new Keyframes()
  let allocated=0
  for (let i=0;i<160;i++) f.sample(pixels(i%10),i*100,()=>{ allocated++;return snap() })
  assert.equal(allocated,1)
  assert.equal(f.select(16000).length,0)
  assert.equal(difference(pixels(255,3),still).significant,false)
  assert.equal(difference(pixels(255,40),still).significant,true)
})
test('brief local alert and return to baseline are retained and delivered once',()=>{
  const f=new Keyframes()
  f.sample(still,0,snap)
  f.acknowledge(1)
  f.sample(pixels(250,36),110,snap)
  f.sample(still,220,snap)
  assert.deepEqual(f.select(300).map(i=>i.id),[2,3])
  f.acknowledge(3)
  assert.deepEqual(f.select(301),[])
})
// A steady progress bar changes on both edges of a short, much brighter notice.
function progress(i, warning) {
  const frame = pixels(100, i * 32)
  if (warning) frame.fill(235,4000*4,4600*4)
  return frame
}
test('keep the alert itself, not just its dismissal, amid ongoing progress',()=>{
  for (const count of [8, 28]) {
    for (let start=2;start<count-1;start++) {
      const f=new Keyframes()
      for(let i=0;i<=count;i++) {
        f.sample(progress(i,i===start),i*350,snap)
        if (!i) f.acknowledge(1)
      }
      const items=f.select(count*350)
      assert.ok(items.some(item=>item.at===start*350), 'missed frame '+start+' of '+count)
      assert.equal(items.at(-1).at,count*350)
      assert.ok(items.length<=4 && f.recent.length<=10)
    }
  }
})
test('a short notice spanning two samples survives a busy progress bar',()=>{
  for (let start=2;start<14;start++) {
    const f=new Keyframes()
    for(let i=0;i<20;i++) f.sample(progress(i,i===start || i===start+1),i*300,snap)
    assert.ok(f.select(6000).some(x=>[start,start+1].includes(x.at/300)), 'missed frame '+start)
  }
})
test('motion bound by time, ring limit and four-image selection',()=>{
  let released=0
  const f=new Keyframes()
  for (let n=0;n<30;n++) f.sample(pixels(n%2*240),n*100,()=>({release(){released++}}))
  assert.equal(released,20)
  const batch=f.select(3100)
  assert.equal(batch.length,4)
  assert.equal(batch[0].id,1)
  assert.equal(batch.at(-1).id,30)
  assert.equal(new Set(batch).size,4)
  f.clear()
  assert.equal(released,30)
  assert.deepEqual(f.select(9999),[])
})
test('a ten-second burst retains both ends and gives priority to new events',()=>{
  const f=new Keyframes()
  for(let i=0;i<=120;i++) f.sample(pixels((i%2)*245),i*83,snap)
  const items=f.select(10000)
  assert.equal(f.recent.length,10)
  assert.equal(items[0].id,1)
  assert.equal(items.at(-1).id,121)
  assert.ok(items.some(x=>x.at>2000 && x.at<8000))
  f.acknowledge(121)
  f.sample(pixels(250),10100,snap)
  assert.deepEqual(f.select(10100).map(x=>x.id),[122])
  f.expire(26000)
  assert.equal(f.recent.length,0)
})
test('only holder of one-time local link can attach, only terminal can request',async t=>{
  const link=await serve()
  t.after(()=>link.stop())
  const u=new URL(link.url)
  const post=(path,key=u.hash.slice(1),origin=u.origin,body)=>fetch(u.origin+path,{
    method:'POST',headers:{'X-Vision':key, Origin:origin},body,
  })
  const index=await fetch(u.origin)
  assert.equal(index.status,200)
  assert.equal(index.headers.get('cache-control'),'no-store')
  assert.ok(!(await index.text()).includes(u.hash.slice(1)))
  assert.equal((await post('/pipe','other')).status,403)
  assert.equal((await post('/pipe',undefined,'https://invalid.example')).status,403)
  assert.equal((await post('/now')).status,409)
  assert.equal((await fetch(u.origin+'/result')).status,403)
  assert.equal((await link.take()).kind,'waiting')
  const pipe=await post('/pipe')
  const s=pipe.body.pipeThrough(new TextDecoderStream()).getReader()
  assert.equal(JSON.parse((await s.read()).value).op,'open')
  assert.equal((await post('/pipe')).status,409)
  assert.equal((await post('/ready')).status,204)
  const response=link.take('now')
  assert.equal((await link.take()).kind,'busy')
  const {id}=JSON.parse((await s.read()).value)
  const meta={kind:'image',id,seen:1,keys:1,shown:1,skipped:0,staleMs:1,ageMs:1,data:'bad'}
  const give=x=>post('/result',undefined,undefined,JSON.stringify(x))
  assert.equal((await give(meta)).status,400)
  Object.assign(meta,{kind:'quiet',shown:0,data:null})
  assert.equal((await give({...meta,id:'old'})).status,400)
  assert.equal((await give(meta)).status,204)
  assert.equal((await response).kind,'quiet')
  assert.equal((await give(meta)).status,409)
  const inFlight=link.take('change',2000)
  link.stop()
  assert.equal((await inFlight).kind,'closed')
  assert.equal(link.status().kind,'closed')
})
test('ends automatically and cancels pending reads', async()=>{
  const link=await serve({lifetimeMs:1000})
  await link.closed
  assert.equal((await link.take()).kind,'closed')
  await assert.rejects(fetch(link.url))
})

test('viewer keeps the link out of static assets and refuses reads without an active request',async t=>{
  const link=await serve()
  t.after(()=>link.stop())
  const u=new URL(link.url), key=u.hash.slice(1)
  assert.equal(u.hostname,'127.0.0.1')
  assert.ok(link.status().remaining<=300)
  for(const path of ['/','/vision.css','/vision-page.mjs','/vision-frame.mjs']){
    const r=await fetch(u.origin+path)
    assert.equal(r.status,200)
    assert.equal(r.headers.get('referrer-policy'),'no-referrer')
    assert.equal(r.headers.get('cache-control'),'no-store')
    assert.equal(r.headers.get('cross-origin-resource-policy'),'same-origin')
    assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/)
    assert.match(r.headers.get('permissions-policy'),/camera=\(\), microphone=\(\)/)
    assert.ok(!(await r.text()).includes(key))
  }
  const post=path=>fetch(u.origin+path,{method:'POST',headers:{'X-Vision':key,Origin:u.origin}})
  const pipe=await post('/pipe')
  assert.equal(pipe.status,200)
  assert.equal((await post('/ready')).status,204)
  for(const op of ['now','story','change','result']) assert.equal((await post('/'+op)).status,409)
  assert.equal((await post('/stop')).status,204)
  await link.closed
  await pipe.body.cancel().catch(()=>{})
  assert.equal((await link.take()).kind,'closed')
})
