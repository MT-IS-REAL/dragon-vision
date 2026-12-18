import assert from 'node:assert/strict'
import test from 'node:test'
import {spawn,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

const path=name=>fileURLToPath(new URL('../'+name,import.meta.url))
const version=JSON.parse(readFileSync(path('package.json'))).version
const command=fmt=>spawnSync(process.execPath,[path('examples/config.mjs'),fmt],{windowsHide:true,encoding:'utf8'})
test('absolute, copyable configuration in both formats',()=>{
  const cfg=JSON.parse(command('json').stdout).mcpServers.dragon_vision
  assert.equal(cfg.command,process.execPath)
  assert.deepEqual(cfg.args,[path('src/vision-mcp.mjs')])
  const toml=command('toml').stdout
  assert.ok(toml.includes(JSON.stringify(cfg.args)))
  assert.ok(toml.includes(JSON.stringify(cfg.command)))
  assert.equal(command('bad').status,2)
})

async function host(t) {
  const p=spawn(process.execPath,[path('src/vision-mcp.mjs')],{windowsHide:true,stdio:['pipe','pipe','inherit']})
  const closed=once(p,'exit')
  const lines=createInterface({input:p.stdout})[Symbol.asyncIterator]()
  let next=0
  const write=o=>p.stdin.write(JSON.stringify({jsonrpc:'2.0',...o})+'\n')
  const read=async()=>JSON.parse((await lines.next()).value)
  const request=async(method,params={})=>{
    const id=++next
    write({method,params,id})
    const q=await read()
    assert.equal(q.id,id)
    return q
  }
  const run=async args=>{
    const {result}=await request('tools/call',{name:'dragon_vision',arguments:args})
    return {...JSON.parse(result.content[0].text),error:result.isError}
  }
  const timer=setTimeout(()=>p.kill(),8000)
  t.after(async()=>{p.stdin.end(); await closed; clearTimeout(timer)})
  assert.equal((await request('tools/list')).error.code,-32600)
  const init=await request('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'test',version:'1'}})
  assert.equal(init.result.serverInfo.version,version)
  write({method:'notifications/initialized'})
  assert.deepEqual((await request('tools/list')).result.tools.map(t=>t.name),['dragon_vision'])
  return {p,closed,write,read,request,run}
}

test('idle status, validation, exclusive access and handle rotation',async t=>{
  const {run,request}=await host(t)
  assert.deepEqual(await run({op:'status'}),{kind:'no-session',error:false})
  for (const args of [{op:'open',handle:'a'.repeat(32)},{op:'change',waitMs:12001},
    {op:'now',waitMs:12},{op:'read'},{op:'open',url:'unused'}]) {
    assert.equal((await run(args)).kind,'invalid')
  }
  const {url,handle}=await run({op:'open'})
  assert.equal(new URL(url).hostname,'127.0.0.1')
  assert.equal((await run({op:'open'})).kind,'busy')
  assert.equal((await run({op:'now',handle})).kind,'waiting')
  assert.equal((await run({op:'stop',handle:'0'.repeat(32)})).kind,'no-session')
  assert.equal((await run({op:'stop',handle})).kind,'closed')
  const second=await run({op:'open'})
  assert.notEqual(second.handle,handle)
  assert.equal((await run({op:'status',handle})).kind,'no-session')
  assert.equal((await run({op:'stop',handle:second.handle})).kind,'closed')
  assert.equal((await request('not-a-method')).error.code,-32601)
})

test('MCP cancellation closes the viewer and drops the pending image request',async t=>{
  const {run,read,write}=await host(t)
  const {url,handle}=await run({op:'open'})
  const u=new URL(url)
  const post=path=>fetch(u.origin+path,{method:'POST',headers:{origin:u.origin,'x-vision':u.hash.slice(1)}})
  const reader=(await post('/pipe')).body.pipeThrough(new TextDecoderStream()).getReader()
  assert.match((await reader.read()).value,/"op":"open"/)
  assert.equal((await post('/ready')).status,204)
  write({id:'waiting',method:'tools/call',params:{name:'dragon_vision',arguments:{op:'change',handle}}})
  assert.match((await reader.read()).value,/"op":"change"/)
  write({method:'notifications/cancelled',params:{requestId:'waiting'}})
  write({id:'alive',method:'ping'})
  assert.equal((await read()).id,'alive')
  assert.equal((await run({op:'status'})).kind,'no-session')
  await reader.cancel().catch(()=>{})
})

test('client EOF shuts down a waiting link',async t=>{
  const {run,p,closed}=await host(t)
  const {url}=await run({op:'open'})
  p.stdin.end()
  assert.equal((await closed)[0],0)
  await assert.rejects(fetch(url))
})
