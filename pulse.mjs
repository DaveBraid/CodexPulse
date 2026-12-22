import { radar } from './backend/radar.mjs'
import { prepareLauncher } from './build.mjs'
import fs from 'node:fs'
import { spawn, spawnSync, execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import createStats from './backend/main.mjs'
import { setTimeout as sleep } from 'node:timers/promises'
import { supervise, startupFailed } from './startup.mjs'
import { Pipe } from './pipe.mjs'
const source = ['renderer.js', 'radar.js', 'bridge.js']
  .map((f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8'))
  .join('\n')
const world = 'CodexPulse'
export function executable() {
  for (const app of [
    '/Applications/ChatGPT.app/Contents/MacOS/ChatGPT',
    '/Applications/Codex.app/Contents/MacOS/Codex',
  ]) {
    if (fs.existsSync(app)) return app
  }
  throw new Error('Install the Codex desktop app under /Applications first.')
}
export function launch(args = []) {
  const app = spawn(prepareLauncher(), [executable(), '--remote-debugging-pipe', ...args], {
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
  })
  const pipe = new Pipe(app)
  return { app, pipe }
}
// 仅挂载 Codex 主页面。新建窗口、刷新及登录后跳转均重新核对来源
export async function connect(pipe, ready = () => {}) {
  const pages = new Map()
  const isApp = (url) => /^app:\/\/-\/index\.html(?:[?#]|$)/.test(url)
  async function inject(p) {
    const { frameTree } = await p.call('Page.getFrameTree')
    if (!isApp(frameTree.frame.url)) return
    const { executionContextId: contextId } = await p.call('Page.createIsolatedWorld', {
      frameId: frameTree.frame.id,
      worldName: world,
    })
    if (p.context !== contextId)
      await p.call('Runtime.addBinding', { name: '__pulseRead', executionContextId: contextId })
    p.context = contextId
    const result = await p.call('Runtime.evaluate', { contextId, expression: '(()=>{' + source + '\n})()' })
    if (result.exceptionDetails) throw new Error('Pulse renderer failed')
    ready(p)
  }
  async function attach(t) {
    if (t.type !== 'page' || !isApp(t.url) || pages.has(t.targetId)) return
    const p = { stats: createStats() }
    pages.set(t.targetId, p)
    try {
      const { sessionId } = await pipe.call('Target.attachToTarget', { targetId: t.targetId, flatten: true })
      p.sid = sessionId
      p.call = (method, params) => pipe.call(method, params, sessionId)
      await p.call('Runtime.enable')
      await p.call('Page.enable')
      await inject(p)
    } catch (e) {
      pages.delete(t.targetId)
      throw e
    }
  }
  async function event({ method, params, sessionId }) {
    if (method === 'Target.targetDestroyed') {
      pages.delete(params.targetId)
      return
    }
    if (method === 'Target.targetCreated' || method === 'Target.targetInfoChanged')
      return attach(params.targetInfo)
    const p = [...pages.values()].find((x) => x.sid && x.sid === sessionId)
    if (!p) return
    if (method === 'Page.frameNavigated' && !params.frame.parentId) p.context = null
    if (method === 'Page.loadEventFired') return inject(p)
    if (
      method !== 'Runtime.bindingCalled' ||
      params.name !== '__pulseRead' ||
      params.executionContextId !== p.context
    )
      return
    const { id, method: op, args } = JSON.parse(params.payload)
    if (!Number.isSafeInteger(id) || !['stats', 'details', 'radar'].includes(op)) return
    let value = null,
      ok = true
    try {
      value = op === 'radar' ? await radar(args === true) : p.stats[op](args)
    } catch {
      ok = false
    }
    await p.call('Runtime.evaluate', {
      contextId: p.context,
      expression: 'globalThis.__pulseReply?.(' + id + ',' + ok + ',' + JSON.stringify(value) + ')',
    })
  }
  pipe.on('event', (m) =>
    event(m).catch((e) => {
      if (!pipe.closed) console.warn('Pulse:', e.message)
    }),
  )
  await pipe.call('Target.setDiscoverTargets', { discover: true })
  return pages
}
// 客户端退出后再确认一次，避免与更新程序自行重启的实例竞争。
function running() {
  const target = executable()
  const result = spawnSync('/bin/ps', ['-axo', 'comm='], { encoding: 'utf8' })
  return result.status !== 0 || result.stdout.split('\n').some(line => line.trim() === target)
}

function attempt() {
  const started = performance.now()
  let session
  try {
    session = launch()
  } catch (error) {
    console.error(error.message)
    return true
  }
  const { app, pipe } = session
  let ready = false
  return new Promise(resolve => {
    app.once('error', () => resolve(true))
    app.once('exit', (code, signal) => {
      const elapsed = performance.now() - started
      // 未挂载就正常退出时不主动重开，由监听器累计连续次数。
      if (code === 0 && !ready && elapsed < 30000 && process.argv[2] === '--managed')
        process.exitCode = 76
      resolve(startupFailed(code, signal, elapsed))
    })
    connect(pipe, () => {
      ready = true
      console.log('Codex Pulse connected')
    }).catch(error => {
      if (!pipe.closed) console.error(error.message)
    })
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await supervise(attempt, () => {
    // 自动模式由监听器负责纯净启动，避免两个入口重复打开应用。
    if (process.argv[2] === '--managed') process.exitCode = 75
    else execFileSync('/usr/bin/open', [executable().split('/Contents/')[0], '--args', '--codex-pulse-skip-once'])
  }, () => sleep(800), running)
}
