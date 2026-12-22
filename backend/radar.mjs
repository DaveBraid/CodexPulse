import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const source = 'https://codexradar.com/data/intelligence-trends.json'
const ttl = 6 * 3600000
const file = path.join(os.homedir(), 'Library', 'Caches', 'Codex Pulse', 'radar.json')

// 只下载公共榜单，模型、档位和会话信息都留在本机。
async function download(force) {
  const { stdout } = await promisify(execFile)('/usr/bin/curl', [
    '-q', '-fsS', '--compressed', '--max-time', '30',
    ...(force ? ['-H', 'Cache-Control: no-cache'] : []), source,
  ], { maxBuffer: 16 * 1024 * 1024, timeout: 32000 })
  return JSON.parse(stdout)
}

export function parseRadar(data) {
  const batch = data.batches.at(-1)
  const max = batch.score_max ?? data.score_max ?? 150
  if (!Number.isFinite(max) || max <= 0) throw Error('Invalid scale')
  const scores = Object.create(null)
  for (const { model, effort, score } of batch.points) {
    if (![model, effort].every(v => typeof v === 'string' && /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(v))) continue
    if (!Number.isFinite(score) || score < 0 || score > max) continue
    scores[model] ??= Object.create(null)
    scores[model][effort] = Number(score.toFixed(2))
  }
  if (!Object.keys(scores).length) throw Error('No scores')
  return { scores, max, label: String(batch.label ?? '').slice(0, 40), completed: batch.completed_at }
}

// 所有窗口共享请求，断网时保留上次成功的榜单，五分钟后重试。
export function radarCache(load = download, cache = file, now = Date.now) {
  let last, pending, retry = 0
  try {
    const saved = JSON.parse(fs.readFileSync(cache, 'utf8'))
    if (saved?.scores && Number.isFinite(saved.fetched) && saved.fetched <= now()) last = saved
  } catch {}
  return async function radar(force = false) {
    if (pending) return pending
    if (!force && retry > now()) return { ...last, stale: true }
    if (!force && last && now() - last.fetched < ttl) return last
    pending = Promise.resolve().then(async () => {
      try {
        last = { ...parseRadar(await load(force)), fetched: now() }
        retry = 0
        if (cache) {
          const tmp = cache + '.' + process.pid
          try {
            fs.mkdirSync(path.dirname(cache), { recursive: true })
            fs.writeFileSync(tmp, JSON.stringify(last), { mode: 0o600, flag: 'wx' })
            fs.renameSync(tmp, cache)
          } catch { try { fs.unlinkSync(tmp) } catch {} }
        }
        return last
      } catch {
        retry = now() + 300000
        return { ...last, stale: true }
      } finally { pending = null }
    })
    return pending
  }
}
const cached = radarCache()
// 只返回本地模型档位顺序，不将模型列表传给第三方。
export async function radar(force) {
  const data = await cached(force)
  const levels = Object.create(null)
  try {
    const home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
    const { models } = JSON.parse(fs.readFileSync(path.join(home, 'models_cache.json'), 'utf8'))
    for (const m of models) {
      if (Array.isArray(m.supported_reasoning_levels))
        levels[m.slug] = m.supported_reasoning_levels.map(level => level.effort)
    }
  } catch {}
  return { ...data, levels }
}
