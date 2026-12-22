import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRadar, radarCache } from '../backend/radar.mjs'

const sample = { batches: [
  { points: [{ model: 'demo', effort: 'low', score: 11 }] },
  { score_max: 150, points: [
    { model: 'demo', effort: 'high', score: 122.124 },
    { model: 'demo', effort: 'low', score: null },
  ] },
] }

test('评分只取最新批次，缺失档位不混用旧分数', () => {
  const { scores } = parseRadar(sample)
  assert.equal(scores.demo.high, 122.12)
  assert.equal(scores.demo.low, undefined)
  assert.throws(() => parseRadar({ batches: [] }))
})

test('自动缓存、并发去重、强制刷新、过期和离线回退', async () => {
  let time = 1000, calls = 0, offline = false
  const radar = radarCache(() => {
    calls++
    if (offline) throw Error('offline')
    return sample
  }, null, () => time)
  await Promise.all([radar(), radar()])
  await radar()
  assert.equal(calls, 1)
  await radar(true)
  assert.equal(calls, 2)
  time += 21600000
  offline = true
  assert.equal((await radar()).stale, true)
  assert.equal((await radar()).scores.demo.high, 122.12)
  assert.equal(calls, 3)
  offline = false
  assert.equal((await radar(true)).stale, undefined)
  assert.equal(calls, 4)
})
