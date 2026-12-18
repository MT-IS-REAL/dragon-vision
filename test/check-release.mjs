// Read-only preflight for a repository checkout or a freshly extracted archive.
import { readFileSync, lstatSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, relative, resolve, isAbsolute } from 'node:path'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'

const root=fileURLToPath(new URL('../',import.meta.url))
const read=name=>readFileSync(join(root,name),'utf8')
const pkg=JSON.parse(read('package.json'))
const version=spawnSync(process.execPath,[join(root,'src/vision-mcp.mjs'),'--version'],
  {encoding:'utf8',timeout:10000,windowsHide:true})
assert.equal(version.status,0)
assert.equal(version.stdout.trim(),pkg.version)
const docs=['README.md','README.en.md','CHANGELOG.md','CONTRIBUTING.md','SECURITY.md',
  'PRIVACY.md','CREDITS.md','docs/setup.md','docs/testing.md']
for (const name of docs) {
  const body=read(name)
  if (['README.md','README.en.md','docs/testing.md','CHANGELOG.md'].includes(name))
    assert.ok(body.includes(pkg.version),'Version missing in '+name)
  if (['README.md','README.en.md','CREDITS.md'].includes(name))
    assert.ok(body.includes(pkg.contributors.join(' · ')),'Credits missing in '+name)
  for (const [,link] of body.matchAll(/\]\(([^)]+)\)/g)){
    if (/^https:\/\//.test(link) || link.startsWith('#')) continue
    const target=resolve(root,dirname(name),link.split('#')[0])
    const rel=relative(root,target)
    assert.ok(!isAbsolute(rel) && !rel.startsWith('..') && lstatSync(target).isFile(),'Broken local link in '+name)
  }
}
const runtime=['vision-frame.mjs','vision-mcp.mjs','vision-page.mjs','vision-share.mjs','vision.css','vision.html']
assert.deepEqual(readdirSync(join(root,'src')).sort(),runtime)
for(const name of [...runtime.map(name=>'src/'+name),'Install.cmd','Check.cmd','Update.cmd','Uninstall.cmd',
  'setup/cli.mjs','setup/manage.mjs','examples/demo.html','examples/config.mjs','test/soak.mjs']){
  const stat=lstatSync(join(root,name))
  assert.ok(stat.isFile() && stat.size>0,'Expected a regular file at '+name)
}
assert.equal(pkg.private,true,'The release channel is GitHub Releases. Keep npm publishing disabled.')
assert.equal(pkg.license,'MIT')
assert.ok(lstatSync(join(root,'LICENSE')).isFile())
const license=read('LICENSE').replaceAll('\r\n','\n').trim()
assert.match(license,/^MIT License\n\nCopyright \(c\) 2026 Dragon Vision contributors\n/)
assert.ok(license.endsWith('SOFTWARE.'))
// The installer copies only the runtime. Its entry point must keep the full grant.
assert.ok(read('src/vision-mcp.mjs').replaceAll('\r\n','\n').includes('/*!\n'+license+'\n*/'))
for(const name of ['README.md','README.en.md','CREDITS.md'])
  assert.ok(read(name).includes('](LICENSE)'),'License link missing in '+name)
console.log('Checked version, MIT license, credits, local links and runtime layout for',pkg.version)
