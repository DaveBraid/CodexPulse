import { prepareLauncher } from './build.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync, spawnSync } from 'node:child_process'
import { executable } from './pulse.mjs'

if (process.platform !== 'darwin') throw Error('macOS only')
const label = 'io.github.davebraid.codexpulse.autostart'
const domain = 'gui/' + process.getuid()
const service = domain + '/' + label
const root = path.join(os.homedir(), 'Library')
const plist = path.join(root, 'LaunchAgents', label + '.plist')
const dir = path.join(root, 'Application Support', 'Codex Pulse')
const legacy = path.join(dir, 'AutoStart')
const binary = path.join(dir, 'CodexPulseAutoStart')
const source = name => fileURLToPath(new URL(name,import.meta.url))
const loaded = () => spawnSync('/bin/launchctl',['print',service],{stdio:'ignore'}).status === 0
const stop = () => {
  if (loaded()) execFileSync('/bin/launchctl',['bootout',service])
}

switch (process.argv[2]) {
  case 'enable': {
    const target = executable()
    prepareLauncher()
    fs.mkdirSync(dir,{recursive:true})
    fs.mkdirSync(path.dirname(plist),{recursive:true})
    // 编译完成后再替换旧版，用户登录时通过 launchd 启动。
    const tmp = fs.mkdtempSync(path.join(dir,'build-'))
    try {
      const out = path.join(tmp,'CodexPulseAutoStart')
      execFileSync('/usr/bin/xcrun',['swiftc','-O',source('./CodexPulseAutoStart.swift'),'-o',out],{stdio:'inherit'})
      const job = { Label:label, ProgramArguments:[binary,target,process.execPath,source('./pulse.mjs')],
        RunAtLoad:true,AbandonProcessGroup:true,KeepAlive:{SuccessfulExit:false},ThrottleInterval:10,LimitLoadToSessionType:'Aqua' }
      const file = path.join(tmp,'agent.plist')
      execFileSync('/usr/bin/plutil',['-convert','xml1','-o',file,'-'],{input:JSON.stringify(job)})
      stop()
      fs.renameSync(out,binary)
      fs.renameSync(file,plist)
      // 旧服务异步卸载，launchd 可能短暂返回 EIO。只对这个错误有限重试。
      for (let attempt = 0; ; attempt++) {
        const result = spawnSync('/bin/launchctl',['bootstrap',domain,plist],{encoding:'utf8'})
        if (result.status === 0) break
        if (result.status !== 5 || attempt === 5) throw result.error || Error(result.stderr)
        await new Promise(resolve => setTimeout(resolve, 300))
      }
      // 新启动项加载成功后清理旧版程序
      fs.rmSync(legacy,{force:true})
    } finally {fs.rmSync(tmp,{recursive:true,force:true})}
    break
  }
  case 'disable':
    stop()
    for(const f of [binary,legacy,plist])fs.rmSync(f,{force:true})
    break
  case 'status': break
  default: throw Error('Use enable, disable or status')
}
console.log('Codex Pulse auto-start:',loaded()?'enabled':'disabled')
