import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
import {manage,version} from './manage.mjs'

const actions={
  install:'安装 / Install',update:'更新 / Update',
  uninstall:'卸载 / Uninstall',status:'检查 / Check'
}
const labels={
  installed:'已安装 / Installed',current:'已是当前版本 / Already current',
  updated:'已更新 / Updated',removed:'已卸载 / Uninstalled',
  absent:'此项目未通过安装器安装 / No managed installation',
  damaged:'运行文件或 Node 路径异常 / Check installation and Node path',
  repaired:'已恢复运行副本 / Restored runtime'
}
function choose(action) {
  if (process.platform!=='win32') throw Error('请指定项目路径 / Supply a project path')
  // Static picker script. Paths travel over stdout, never as executable text.
  const picker=String.raw`
    $ErrorActionPreference='Stop'
    [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
    Add-Type -AssemblyName System.Windows.Forms
    [Windows.Forms.Application]::EnableVisualStyles()
    $d=[Windows.Forms.FolderBrowserDialog]::new()
    $d.Description=$env:DV_PICKER_TITLE
    $d.ShowNewFolderButton=$false
    try {
      if ($d.ShowDialog() -eq [Windows.Forms.DialogResult]::OK) {
        [Console]::Write($d.SelectedPath)
      }
    } finally { $d.Dispose() }
  `
  const result=spawnSync(join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoProfile','-STA','-Command',picker],{encoding:'utf8',windowsHide:false,
      env:{...process.env,DV_PICKER_TITLE:'Dragon Vision · '+actions[action]+' · 选择 Codex 项目根目录 / Choose project root'}})
  if (result.status!==0) throw Error('无法选目录。可将项目文件夹拖到入口上 / Drag the project folder onto the launcher')
  return result.stdout
}

const [action,target,...rest]=process.argv.slice(2)
try {
  if (!Object.hasOwn(actions,action) || rest.length)
    throw Error('Usage: node setup/cli.mjs install|update|uninstall|status "PROJECT"')
  console.log('Dragon Vision '+version+'    '+actions[action])
  console.log('仅针对所选项目 / Only the selected Codex project')
  const [major,minor]=process.versions.node.split('.').map(Number)
  if (major<22 || major===22 && minor<13) throw Error('需要 Node.js 22.13+ / Requires Node.js 22.13+')
  const project=target || choose(action)
  if (!project) {
    console.log('已取消 / Canceled')
  } else {
    const result=manage(action,project)
    console.log(labels[result.state],result.version??'')
    if (result.retained) console.warn('旧副本有改动或正在使用，已保留残留文件 / Some old files were left in place')
    if (result.state==='damaged') process.exitCode=1
    if (action!=='status' && ['installed','repaired','updated','removed'].includes(result.state))
      console.log('请在方便时重新加载 Codex / Reload Codex when ready')
  }
} catch (error) {
  console.error('未完成 / Failed · '+(error.code??error.message))
  if (error.code) console.error('请检查路径、文件占用和写入权限 / Check path, file locks and permissions')
  process.exitCode=1
}
