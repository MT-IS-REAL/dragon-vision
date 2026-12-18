import test from 'node:test'
import assert from 'node:assert/strict'
import {Keyframes} from '../src/vision-frame.mjs'
import {scene,original,variations,replay,stress,mixedMotion,camera,independent,notices} from './motion-cases.mjs'

function check(options) {
  const frames=scene(options)
  const result=replay(Keyframes,frames)
  const {times}=result
  assert.ok(times.length<=4)
  assert.deepEqual(times,[...new Set(times)].sort((a,b)=>a-b))
  assert.ok(times.every(t=>t>0 && frames.at(-1).at-t<=15000))
  return result
}

for (const background of ['still','progress','stripes']) {
  test('350 ms notice at 46 offsets on '+background,()=>{
    const hits=[...original(background)].filter(options=>check(options).hit).length
    assert.equal(hits,46)
  })
}

test('varied contrast, location, scrolling direction, panning and unrelated noise',()=>{
  const hits={scroll:0,pan:0,noise:0}
  for (const options of variations()) if (check(options).hit) hits[options.background]++
  for (const [name,n] of Object.entries(hits)) assert.ok(n>=20,name+' retained '+n+'/24')
})

test('two distinct notices share a bounded contact sheet',()=>{
  let both=0
  for (const background of ['stripes','scroll','pan','noise']) for (let i=0;i<6;i++) {
    const result=check({background,start:600+i*200,second:3200+i*210})
    if (result.hit && result.other) both++
  }
  assert.ok(both>=20,'both retained in '+both+'/24')
})

test('continuous motion alone keeps a spread of frames without replaying consumed data',()=>{
  for (const background of ['stripes','scroll','pan','noise']) {
    const result=check({background,duration:0})
    assert.equal(result.times.length,4)
    assert.ok(result.times.some(t=>t>=1200 && t<=4800))
    assert.equal(result.times.at(-1),6000)
  }
})

test('short displays down to a single sampled frame',()=>{
  for(const duration of [85,175,250]) {
    let hits=0
    for (const background of ['stripes','scroll','pan','noise']) {
      for(let i=0;i<6;i++) hits+=Number(check({background,duration,start:600+i*720}).hit)
    }
    assert.ok(hits>=20,duration+' ms retained '+hits+'/24')
  }
})

test('low contrast, small strokes, transparency and cuts',t=>{
  const counts={}
  for (const {variant,frames} of stress())
    counts[variant]=(counts[variant]??0)+Number(replay(Keyframes,frames).hit)
  t.diagnostic(JSON.stringify(counts))
  for(const n of Object.values(counts)) assert.ok(n>=10)
})

test('two motion layers, persistent overlay and irregular speed',t=>{
  const counts={opaque:0,translucent:0}
  for (const {variant,frames} of mixedMotion())
    if (replay(Keyframes,frames).hit) counts[variant]++
  t.diagnostic(JSON.stringify(counts))
  assert.deepEqual(counts,{opaque:24,translucent:24})
})

test('a selected alert is not replayed on a later read or after expiry',()=>{
  const frames=scene({background:'pan',start:1000,length:4500})
  const f=new Keyframes()
  for (const {p,at,active} of frames) {
    f.sample(p,at,()=>({active,release(){}}))
    if (at===2250) {
      assert.ok(f.select(at).some(x=>x.image.active))
      f.acknowledge(f.sequence)
    }
  }
  assert.ok(f.select(4500).every(x=>!x.image.active && x.at>2250))
  assert.deepEqual(f.select(19501),[])
  f.clear()
})

test('no motion estimation creates an extra frame after the source stops',()=>{
  const moving=scene({background:'scroll',duration:0,length:2000})
  const f=new Keyframes()
  for(const {p,at} of moving) f.sample(p,at,()=>({release(){}}))
  const still=moving.at(-1).p
  f.sample(still,2400,()=>({release(){}}))
  f.acknowledge(f.sequence)
  for(let at=2500;at<4000;at+=100) f.sample(still,at,()=>assert.fail('unexpected snapshot'))
  assert.deepEqual(f.select(4000),[])
  f.clear()
})

test('fractional pan and a crossing object with a small overlay',t=>{
  const counts={opaque:0,translucent:0}
  for (const {variant,frames} of camera())
    if (replay(Keyframes,frames).hit) counts[variant]++
  t.diagnostic(JSON.stringify(counts))
  assert.deepEqual(counts,{opaque:30,translucent:30})
})

test('fixed validation clips with waves and a foreground cursor',t=>{
  const counts={opaque:0,translucent:0}
  for (const {variant,frames} of independent())
    if (replay(Keyframes,frames).hit) counts[variant]++
  t.diagnostic(JSON.stringify(counts))
  assert.deepEqual(counts,{opaque:40,translucent:40})
})

test('retains short blended text on a moving image, a document and separate layers',t=>{
  const hits={video:0,page:0,layers:0}
  for (const {frames,variant} of notices()) {
    const result=replay(Keyframes,frames)
    assert.ok(frames.some(f=>f.active),'invalid test clip')
    assert.ok(result.times.length<=4)
    if(result.hit) hits[variant]++
  }
  t.diagnostic(JSON.stringify(hits))
  assert.deepEqual(hits,{video:20,page:20,layers:20})
})

test('a notice captured once can survive thinning, an unsampled one cannot appear',()=>{
  const {frames}=notices().next().value
  const visible=frames.filter(f=>f.active)
  assert.equal(visible.length,1)
  assert.ok(replay(Keyframes,frames).times.includes(visible[0].at))
  const options={background:'scroll',start:210,duration:28,fps:8}
  const missed=scene(options)
  assert.equal(missed.some(f=>f.active),false)
  assert.deepEqual(replay(Keyframes,missed),replay(Keyframes,scene({...options,duration:0})))
})

test('clearing an unrelated stream leaves fresh selection and releases every snapshot',()=>{
  const f=new Keyframes()
  let live=0
  function play(frames) {
    for(const {p,at} of frames) {
      f.sample(p,at,()=>{live++;return {release(){live--}}})
      if (!at) f.acknowledge(f.sequence)
      assert.ok(live<=10)
    }
    const result=f.select(frames.at(-1).at).map(item=>item.at)
    f.clear()
    assert.equal(live,0)
    return result
  }
  play(scene({background:'noise'}))
  const {frames}=notices().next().value
  assert.deepEqual(play(frames),replay(Keyframes,frames).times)
})
