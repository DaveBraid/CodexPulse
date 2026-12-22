import test from 'node:test'
import assert from 'node:assert/strict'
import { supervise, startupFailed } from '../startup.mjs'

test('启动异常只重试一次，连续失败只恢复一次原版', async () => {
  for (const [failures, running, expected] of [
    [[true, true], false, 'PPC'],
    [[true, false], false, 'PP'],
    [[false], false, 'P'],
    [[true], true, 'P'],
  ]) {
    let events = ''
    await supervise(() => {
      events += 'P'
      return failures.shift()
    }, () => { events += 'C' }, () => {}, () => running)
    assert.equal(events, expected)
  }
})

test('正常退出、系统终止及启动期之后的退出都不自动重开', () => {
  assert.equal(startupFailed(0, null, 1000), false)
  assert.equal(startupFailed(null, 'SIGTERM', 1000), false)
  assert.equal(startupFailed(42, null, 30000), false)
  assert.equal(startupFailed(42, null, 1000), true)
  assert.equal(startupFailed(null, 'SIGABRT', 1000), true)
})
