import test from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {join,dirname,basename} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const current=JSON.parse(fs.readFileSync(join(root,'package.json'),'utf8')).version
const read=p=>fs.readFileSync(p,'utf8')
const write=fs.writeFileSync

function example(t,initial) {
  const parent=fs.realpathSync(tmpdir())
  const dir=fs.mkdtempSync(join(parent,'dv-试用 & test! '))
  const project=join(dir,'工作区 & sample!')
  const local=join(dir,'个人文件')
  for (const path of [project,local]) fs.mkdirSync(path)
  const config=join(project,'.codex','config.toml')
  if (initial!==undefined) {
    fs.mkdirSync(dirname(config))
    write(config,initial)
  }
  const env={...process.env,LOCALAPPDATA:local,HOME:local,USERPROFILE:local}
  function run(action,{fail=false,pkg=root,target=project,cmd=false}={}) {
    const options={env,encoding:'utf8',windowsHide:true,timeout:15000}
    const r=cmd ? spawnSync(join(process.env.SystemRoot,'System32','cmd.exe'),
      ['/d','/v:off','/c',action+'.cmd','"%DV_TEST_PROJECT%"'],
      {...options,windowsVerbatimArguments:true,cwd:pkg,input:'\n',env:{...env,DV_TEST_PROJECT:target}}) :
      spawnSync(process.execPath,[join(pkg,'setup','cli.mjs'),action,target],options)
    assert.equal(r.status,fail?1:0,String(r.error??'')+r.stdout+r.stderr)
    return r.stdout+r.stderr
  }
  const installed=()=>JSON.parse(read(config).match(/^args = (.+)$/m)[1])[0]
  function copy() {
    const pkg=join(dir,'解压 & installer!')
    fs.mkdirSync(pkg)
    for (const name of ['package.json','src','setup','Install.cmd','Check.cmd','Uninstall.cmd','Update.cmd'])
      fs.cpSync(join(root,name),join(pkg,name),{recursive:true})
    return pkg
  }
  t.after(()=>{
    // Only the private tree this specific test just created.
    if (dirname(dir)===parent && basename(dir).startsWith('dv-试用 & test! ') && !fs.lstatSync(dir).isSymbolicLink())
      fs.rmSync(dir,{recursive:true,maxRetries:2})
  })
  return {run,project,local,config,installed,copy}
}

test('new project, repeat install, check, update and uninstall twice',t=>{
  const {run,config,installed}=example(t)
  assert.match(run('status'),/No managed/)
  assert.match(run('update',{fail:true}),/Install first/)
  assert.match(run('install'),/Installed/)
  const original=read(config),file=installed()
  const notice=read(join(root,'LICENSE')).replaceAll('\r\n','\n').trim()
  assert.ok(read(file).replaceAll('\r\n','\n').includes(notice),'Installed entry point should retain the MIT grant')
  assert.equal(spawnSync(process.execPath,[file,'--version'],{encoding:'utf8',windowsHide:true}).stdout.trim(),current)
  assert.match(run('status'),/Installed/)
  assert.match(run('install'),/Already current/)
  assert.match(run('update'),/Already current/)
  assert.equal(read(config),original)
  assert.match(run('uninstall'),/Uninstalled/)
  assert.ok(!fs.existsSync(config) && !fs.existsSync(file))
  assert.match(run('uninstall'),/No managed/)
})

test('preserves BOM, UTF-8, line endings, empty files and missing final newline',t=>{
  const {run,config}=example(t,'')
  for(const initial of ['','\uFEFF','\uFEFF# 保留\r\n[features]\r\nsample = true\r\n','[mcp_servers.other]\ncommand = "other"']) {
    write(config,initial)
    run('install')
    assert.ok(read(config).startsWith(initial))
    run('uninstall')
    assert.equal(read(config),initial)
  }
})

test('updating a different package switches verified copies, protects newer versions and preserves added sections',t=>{
  const initial='# unchanged\n'
  const {run,config,installed,copy}=example(t,initial)
  const pkg=copy()
  for(const name of ['package.json','src/vision-mcp.mjs']) {
    const path=join(pkg,name)
    write(path,read(path).replace(current,'0.0.1-preview.1'))
  }
  run('install',{pkg})
  const old=installed()
  const suffix='[features]\nkeep = true\n'
  fs.appendFileSync(config,suffix)
  assert.match(run('install',{fail:true}),/Use Update/)
  assert.match(run('update'),/Updated/)
  assert.ok(!fs.existsSync(old))
  assert.ok(fs.existsSync(installed()))
  assert.match(run('update',{pkg,fail:true}),/Newer version/)
  run('uninstall')
  assert.equal(read(config),initial+suffix)
})

test('preview to beta to stable upgrades preserve config and prevent downgrades',t=>{
  const initial='# original\r\n'
  const {run,config,copy}=example(t,initial)
  const pkg=copy()
  const files=['package.json','src/vision-mcp.mjs'].map(name=>join(pkg,name))
  const originals=files.map(read)
  const setVersion=v=>files.forEach((path,i)=>write(path,originals[i].replace(current,v)))
  const versions=['0.1.0-preview.19','0.1.0-beta.1','0.1.0-beta.11','0.1.0','0.1.1-preview.1']
  setVersion(versions[0])
  run('install',{pkg})
  for(let i=1;i<versions.length;i++){
    setVersion(versions[i])
    assert.match(run('update',{pkg}),/Updated/)
    assert.match(run('status',{pkg}),/Installed/)
    const saved=read(config)
    setVersion(versions[i-1])
    assert.match(run('update',{pkg,fail:true}),/Newer version/)
    assert.equal(read(config),saved)
  }
  run('uninstall',{pkg})
  assert.equal(read(config),initial)
})

test('invalid package version is rejected before a first install',t=>{
  const {run,config,copy}=example(t)
  const pkg=copy(),path=join(pkg,'package.json'),template=read(path)
  for (const bad of ['0.1.0-dev.2','0.1.0-beta','0.1.0-beta.01','0.1.0-beta.9007199254740992']){
    write(path,template.replace(current,bad))
    assert.match(run('install',{pkg,fail:true}),/Unknown version/)
    assert.ok(!fs.existsSync(config))
  }
})

test('manual service, ambiguous TOML, binary config, edits and lock do not get overwritten',t=>{
  const {run,config}=example(t,'')
  for (const original of ['[mcp_servers.dragon_vision]\ncommand="custom"\n',
    '["mcp_servers"."dragon_vision"]','mcp_servers = {}','prompt = """example"""','a\0b']) {
    write(config,original)
    run('install',{fail:true})
    assert.equal(read(config),original)
  }
  write(config,'# user\n')
  run('install')
  const lock=join(dirname(config),'.dragon-vision.lock')
  write(lock,'busy')
  assert.match(run('update',{fail:true}),/Busy/)
  fs.unlinkSync(lock)
  const saved=read(config)
  for(const edited of [saved.replace('command = ','command =  '),saved+'enabled = false\n',saved+saved]) {
    write(config,edited)
    run('uninstall',{fail:true})
    assert.equal(read(config),edited)
  }
})

test('failed startup leaves original config and working installation intact',t=>{
  const {run,config,installed,copy}=example(t,'# private\n')
  run('install')
  const saved=read(config),pkg=copy()
  write(join(pkg,'src','vision-mcp.mjs'),'process.exit(1)')
  assert.match(run('update',{pkg,fail:true}),/Startup check failed/)
  assert.equal(read(config),saved)
  assert.ok(fs.existsSync(installed()))
  assert.match(run('status'),/Installed/)
})

test('keep modified files on uninstall, refuse a linked configuration directory',t=>{
  const {run,installed,project,local}=example(t)
  run('install')
  const path=installed()
  fs.appendFileSync(path,'\n// modified')
  assert.match(run('uninstall'),/left in place/)
  assert.ok(fs.existsSync(path))
  const sub=join(project,'another')
  fs.mkdirSync(sub)
  fs.symlinkSync(local,join(sub,'.codex'),process.platform==='win32'?'junction':'dir')
  assert.match(run('install',{target:sub,fail:true}),/Unsafe directory/)
  assert.ok(!fs.existsSync(join(local,'config.toml')))
  fs.unlinkSync(join(sub,'.codex'))
})

test('Windows launchers work with spaces, Unicode, ampersands and exclamation marks',
  {skip:process.platform!=='win32'},t=>{
    const {run,config,copy}=example(t,'# local\n')
    const pkg=copy(), opts={pkg,cmd:true}
    assert.match(run('Install',opts),/Installed/)
    assert.match(run('Check',opts),/Installed/)
    assert.match(run('Update',opts),/Already current/)
    assert.match(run('Uninstall',opts),/Uninstalled/)
    assert.equal(read(config),'# local\n')
  })
