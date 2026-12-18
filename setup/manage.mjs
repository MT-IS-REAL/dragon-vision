// Offline, project-scoped Codex installer. Never run commands read from a project.
import * as fs from 'node:fs'
import {join, resolve, isAbsolute, basename} from 'node:path'
import {homedir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {createHash, randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'

const src=fileURLToPath(new URL('../src/',import.meta.url))
const files=['vision-mcp.mjs','vision-share.mjs','vision-frame.mjs','vision-page.mjs','vision.html','vision.css']
// Only the release channels we ship. Keep old preview installations readable.
const versionPattern=/^(\d+)\.(\d+)\.(\d+)(?:-(preview|beta)\.(\d+))?$/
export const version=JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url),'utf8')).version
const digest=data=>createHash('sha256').update(data).digest('hex')
const fail=message=>{throw new Error(message)}
const entry=dir=>join(dir,files[0])
const stat=path=>fs.lstatSync(path,{throwIfNoEntry:false})

function directory(path,create=false) {
  if (!stat(path) && create) fs.mkdirSync(path,{mode:0o700})
  const s=stat(path)
  if (s && (!s.isDirectory() || s.isSymbolicLink())) fail('目录类型异常或存在链接 / Unsafe directory or link')
  return !!s
}

function file(path) {
  const s=stat(path)
  if (!s) return null
  if (!s.isFile() || s.isSymbolicLink() || s.nlink!==1 || s.size>4194304)
    fail('文件过大或存在链接 / Oversized or linked file')
  return fs.readFileSync(path)
}

function bundle(dir) {
  const payload=files.map(name=>file(join(dir,name)))
  if (payload.some(data=>!data?.length)) fail('运行文件缺失，请重新解压 / Missing files')
  return {payload,hash:digest(payload.map(digest).join(''))}
}

function versionKey(v) {
  const m=typeof v==='string' && versionPattern.exec(v)
  if (!m) return null
  const [,major,minor,patch,channel,serial='0']=m
  const rank=channel==='preview'?0:channel==='beta'?1:2
  const parts=[major,minor,patch,serial]
  if (!parts.every(x=>Number.isSafeInteger(Number(x)) && String(Number(x))===x)) return null
  return [+major,+minor,+patch,rank,+serial]
}

function older(a,b) {
  const left=versionKey(a),right=versionKey(b)
  if (!left || !right) fail('版本格式异常 / Unknown version')
  for (let i=0;i<left.length;i++) if (left[i]!==right[i]) return left[i]<right[i]
  return false
}

// Keep the original bytes outside the block, including BOM and final newline.
// The checksum detects local edits. It is not an authenticity signature.
const start='# Dragon Vision managed '
const end='# End Dragon Vision managed'
function block(v,hash,folder,mode,eol,command=process.execPath) {
  const lines=['[mcp_servers.dragon_vision]','command = '+JSON.stringify(command),
    'args = '+JSON.stringify([entry(join(folder,hash))])]
  const body=[v,hash,mode,...lines].join('\n')
  return [start+[v,hash,mode,digest(body)].join(' '),...lines,end,''].join(eol)
}

function parse(data,folder) {
  const text=data?.toString('utf8')??''
  if (text.includes('\0') || (data && !data.equals(Buffer.from(text))))
    fail('项目配置需要 UTF-8 / Expected UTF-8 config')
  const eol=text.includes('\r\n')?'\r\n':'\n'
  const offset=text.indexOf(start)
  const conflict='同名服务或配置已被修改，已保留原文件 / Conflicting or edited configuration'
  let before=text,after='',old
  if (offset>=0) {
    const parts=text.slice(offset).split('\n',5).map(line=>line.replace(/\r$/,''))
    const [v,hash,mode]=parts[0].slice(start.length).split(' ')
    if (!versionKey(v) || !/^[a-f0-9]{64}$/.test(hash) ||
        !['new','pad','keep'].includes(mode) || !parts[2]?.startsWith('command = ')) fail(conflict)
    let command
    try { command=JSON.parse(parts[2].slice(10)) } catch { fail(conflict) }
    if (typeof command!=='string' || !isAbsolute(command)) fail(conflict)
    const nl=text.slice(offset).split('\n',1)[0].endsWith('\r')?'\r\n':'\n'
    const expected=block(v,hash,folder,mode,nl,command)
    if (!text.startsWith(expected,offset)) fail(conflict)
    before=text.slice(0,offset)
    after=text.slice(offset+expected.length)
    if (before && before!=='\uFEFF' && !before.endsWith('\n')) fail(conflict)
    // An appended key without a section heading could belong to this server.
    const next=after.split(/\r?\n/).map(x=>x.trim()).find(x=>x && !x.startsWith('#'))
    if (next && !next.startsWith('[')) fail(conflict)
    old={v,hash,mode,command,nl}
  }
  const other=before+after
  if (other.includes(start) || other.includes(end)) fail(conflict)
  // Refuse ambiguous layouts rather than guessing how to rewrite TOML.
  for (const raw of other.split(/\r?\n/)) {
    const line=raw.trim()
    if (!line || line.startsWith('#')) continue
    if (/"""|'''|\\[uU][0-9a-fA-F]{4}/.test(line) ||
        /\bdragon_vision\b/.test(line) || /^["']?mcp_servers["']?\s*=/.test(line)) fail(conflict)
  }
  return {before,after,old,eol}
}

function replace(path,initial,next) {
  const tmp=path+'.dragon-'+randomUUID()+'.tmp'
  const mode=stat(path)?.mode & 0o777
  let owns=false
  try {
    if (next!==null) {
      const fd=fs.openSync(tmp,'wx',mode||0o600)
      owns=true
      try { fs.writeFileSync(fd,next); fs.fsyncSync(fd) } finally {fs.closeSync(fd)}
    }
    const current=file(path)
    if (initial===null ? current!==null : !current?.equals(initial))
      fail('配置已变化，请重试 / Config changed, retry')
    if (next===null) fs.unlinkSync(path)
    else if (initial===null) fs.copyFileSync(tmp,path,fs.constants.COPYFILE_EXCL)
    else {fs.renameSync(tmp,path); owns=false}
  } finally {
    if (owns) {
      try { fs.unlinkSync(tmp) } catch { console.warn('请检查安装临时文件 / Check installation temporary files') }
    }
  }
}

function removeBundle(path,hash) {
  try {
    if (!directory(path)) return true
    if (bundle(path).hash!==hash) return false
    for (const name of files) fs.unlinkSync(join(path,name))
    fs.rmdirSync(path)
    return true
  } catch {return false}
}

function stage(folder,content) {
  const dest=join(folder,content.hash)
  if (!directory(dest)) {
    const tmp=fs.mkdtempSync(join(folder,'staging-'))
    const written=[]
    try {
      files.forEach((name,i)=>{
        fs.writeFileSync(join(tmp,name),content.payload[i],{flag:'wx',mode:0o600})
        written.push(name)
      })
      if (bundle(tmp).hash!==content.hash) fail('写入校验失败 / Copy verification failed')
      fs.renameSync(tmp,dest)
    } catch (e) {
      for (const name of written) fs.unlinkSync(join(tmp,name))
      fs.rmdirSync(tmp)
      throw e
    }
    return true
  }
  if (bundle(dest).hash!==content.hash) fail('运行副本已被修改 / Installed copy changed')
  return false
}

export function manage(action,target) {
  if (!['install','update','uninstall','status'].includes(action) || !target?.trim())
    fail('用法 / Usage: node setup/cli.mjs install|update|uninstall|status "PROJECT"')
  if (['install','update'].includes(action) && !versionKey(version)) fail('版本格式异常 / Unknown version')
  const project=fs.realpathSync.native(resolve(target))
  if (!directory(project) || basename(project).toLowerCase()==='.codex')
    fail('请选择项目根目录 / Select a project root')
  const configDir=join(project,'.codex'), config=join(configDir,'config.toml')
  const base=process.platform==='win32'?process.env.LOCALAPPDATA:homedir()
  if (!base || !isAbsolute(base)) fail('无法定位个人目录 / Missing user data folder')
  const root=join(base,process.platform==='win32'?'DragonVision':'.dragon-vision')
  const folder=join(root,digest(project).slice(0,32))
  if (!directory(configDir,action==='install')) {
    if (action==='update') fail('尚未安装，请先安装 / Install first')
    return {state:'absent'}
  }
  const lock=join(configDir,'.dragon-vision.lock')
  let fd
  if (action!=='status') {
    try { fd=fs.openSync(lock,'wx',0o600) }
    catch (e) {
      if (e.code==='EEXIST') fail('安装器正忙，请检查锁文件 / Busy, check .dragon-vision.lock')
      throw e
    }
  }
  try {
    const initial=file(config)
    const {before,after,old,eol}=parse(initial,folder)
    if (!old && action==='update') fail('尚未安装，请先安装 / Install first')
    if (!old && ['status','uninstall'].includes(action)) return {state:'absent'}
    const writing=action==='install'||action==='update'
    const local=directory(root,writing) && directory(folder,writing)
    if (action==='status') {
      const dest=join(folder,old.hash)
      const ok=local && directory(dest) && bundle(dest).hash===old.hash && old.command===process.execPath
      return {state:ok?'installed':'damaged',version:old.v}
    }
    if (action==='uninstall') {
      const restored=old.mode==='pad' && !after && before.endsWith(old.nl)
        ? before.slice(0,-old.nl.length) : before+after
      replace(config,initial,old.mode==='new' && !restored ? null : restored)
      const retained=local && !removeBundle(join(folder,old.hash),old.hash)
      if (local && !retained) {try {fs.rmdirSync(folder)} catch { /* unrelated files stay */ }}
      return {state:'removed',retained}
    }
    const content=bundle(src)
    if (old && older(version,old.v)) fail('已安装更新版本，拒绝降级 / Newer version installed')
    if (old && old.hash!==content.hash && action==='install')
      fail('已有其他版本，请运行更新 / Use Update')
    const created=stage(folder,content)
    try {
      const probe=spawnSync(process.execPath,[entry(join(folder,content.hash)),'--version'],
        {encoding:'utf8',windowsHide:true,timeout:6000})
      if (probe.status!==0 || probe.stdout.trim()!==version) fail('启动自检失败 / Startup check failed')
      const mode=old?.mode??(initial===null?'new':before && before!=='\uFEFF' && !before.endsWith('\n')?'pad':'keep')
      const next=before+(!old && mode==='pad'?eol:'')+block(version,content.hash,folder,mode,old?.nl??eol)+after
      if (initial?.equals(Buffer.from(next))) return {state:created?'repaired':'current',version}
      replace(config,initial,next)
    } catch (e) {
      if (created && old?.hash!==content.hash) removeBundle(join(folder,content.hash),content.hash)
      throw e
    }
    const retained=!!old && old.hash!==content.hash && !removeBundle(join(folder,old.hash),old.hash)
    return {state:old?'updated':'installed',version,retained}
  } finally {
    if (fd!==undefined) {fs.closeSync(fd);fs.unlinkSync(lock)}
  }
}
