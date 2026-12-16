import test from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { Pipe } from '../pipe.mjs'
test('私有管道支持多帧与 UTF-8 跨块，并在断开时释放请求', async () => {
  const proc = new EventEmitter()
  proc.stdio = [null, null, null, new PassThrough(), new PassThrough()]
  const pipe = new Pipe(proc)
  const req = pipe.call('test')
  const bytes = Buffer.from(
    JSON.stringify({ id: 1, result: '测试' }) + '\0' + JSON.stringify({ method: 'event' }) + '\0',
  )
  const i = bytes.indexOf('测') + 1
  let got = false
  pipe.on('event', () => (got = true))
  proc.stdio[4].write(bytes.subarray(0, i))
  proc.stdio[4].write(bytes.subarray(i))
  assert.equal(await req, '测试')
  assert.ok(got)
  const waiting = pipe.call('waiting')
  proc.emit('exit')
  await assert.rejects(waiting, /closed/)
})
test('带后缀的会话、缓存、日志增量、分类、压缩和流式计时', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  process.env.CODEX_HOME = root
  const { default: create } = await import('../backend/main.mjs')
  const id = '00000000-0000-4000-a000-000000000001'
  fs.mkdirSync(path.join(root, 'sessions'))
  const file = path.join(root, 'sessions', 'rollout-' + id + '_' + id + '.jsonl')
  const sql = (db, query) => execFileSync('/usr/bin/sqlite3', [path.join(root, db), query])
  sql(
    'state_5.sqlite',
    `create table threads(id text,rollout_path text);insert into threads values('${id}','${file.replaceAll("'", "''")}')`,
  )
  sql(
    'logs_2.sqlite',
    `create table logs(id integer,ts integer,ts_nanos integer,thread_id text,target text,feedback_log_body text);insert into logs values(1,3,0,'${id}','codex_core::stream_events_utils','Output item item_type="message" item_id="m1"')`,
  )
  const push = (type, payload, sec = 1) =>
    fs.appendFileSync(file, JSON.stringify({ timestamp: new Date(sec * 1000), type, payload }) + '\n')
  const item = (p) => push('response_item', p)
  push('event_msg', { type: 'task_started', model_context_window: 10000 })
  item({ type: 'message', role: 'user', content: [{ text: 'Hello world' }] })
  item({ type: 'message', role: 'assistant', id: 'm1', content: [{ text: 'demo' }] })
  const record = {
    usage: { input_tokens: 1000, cached_input_tokens: 800, output_tokens: 100, total_tokens: 1100 },
    response_id: 'a',
  }
  push('token_usage_record', record, 5)
  const api = create()
  assert.equal(api.stats('../escape'), null)
  const data = api.stats(id)
  assert.equal(data.last.cached_input_tokens, 800)
  assert.equal(data.samples[0][0], 50)
  assert.equal(data.mode, '流式区间')
  assert.equal(
    Object.values(data.parts).reduce((a, b) => a + b, 0),
    1000,
  )
  assert.equal(api.details({ id, key: '用户消息' }).rows[0].n, 2)
  assert.equal(api.stats(id).steps, 1)
  push(
    'compacted',
    { replacement_history: [{ type: 'message', role: 'user', content: [{ text: 'summary' }] }] },
    6,
  )
  push('token_usage_record', { ...record, response_id: 'b' }, 7)
  assert.equal(api.stats(id).comp, 1)
  assert.equal(api.stats(id).steps, 2)
  assert.equal(api.details({ id, key: '用户消息' }).length, 1)
})
