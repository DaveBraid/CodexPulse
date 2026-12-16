import { count } from './tok.mjs'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
const home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
// 仅解析会话索引中的本机日志，不接受页面提供路径
function locate(id) {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) return
  for (const db of ['state_5.sqlite', 'sqlite/state_5.sqlite']) {
    try {
      const file = fs.realpathSync(
        execFileSync(
          '/usr/bin/sqlite3',
          [
            '-readonly',
            path.join(home, db),
            "SELECT rollout_path FROM threads WHERE id='" + id + "' LIMIT 1",
          ],
          { encoding: 'utf8', timeout: 1500, stdio: ['ignore', 'pipe', 'ignore'] },
        ).trim(),
      )
      if (
        file.startsWith(fs.realpathSync(path.join(home, 'sessions')) + path.sep) &&
        new RegExp('-' + id + '(?:_[0-9a-f-]{36})?[.]jsonl$', 'i').test(path.basename(file))
      )
        return file
    } catch {}
  }
}
// 同一输出项可能出现两条日志，取最早的输出开始事件
function timings(s) {
  const map = new Map()
  try {
    const sql =
      "SELECT id,ts*1000+ts_nanos/1000000,substr(feedback_log_body,-180) FROM logs WHERE thread_id='" +
      s.id +
      "' AND id>" +
      s.cursor +
      " AND target='codex_core::stream_events_utils' AND feedback_log_body LIKE '%Output item item_type=%' AND feedback_log_body NOT LIKE '%handle_output_item_done:%' ORDER BY id"
    const rows = execFileSync('/usr/bin/sqlite3', ['-readonly', path.join(home, 'logs_2.sqlite'), sql], {
      encoding: 'utf8',
      timeout: 1800,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    for (const row of rows.split('\n')) {
      const m = row.match(/^(\d+)\|(\d+)\|.*item_id="([\w-]+)"/)
      if (m) {
        s.cursor = +m[1]
        if (!map.has(m[3])) map.set(m[3], +m[2])
      }
    }
  } catch {} // 日志轮转或不可用时退回整次请求计时
  return map
}
// 只保存短标签和计数。调用与结果用 call_id 配对，不把工具正文传到页面
function record(s, key, label, n, group = '') {
  if (!n) return
  s.parts[key] = (s.parts[key] || 0) + n
  s.lines.push({ key, label, group, n })
}
function classify(s, p) {
  const add = (k, label, text, g = '') => {
    if (text) record(s, k, label, count(text), g)
  }
  const turn = '第' + s.turns + '轮 · '
  if (p.type === 'additional_tools') {
    s.defs = []
    for (const tool of p.tools || []) {
      const list = tool.tools || [tool],
        ns = tool.tools ? tool.name + '.' : ''
      for (const item of list)
        s.defs.push({ label: ns + (item.name || '工具'), n: count(JSON.stringify(item)) })
    }
    return
  }
  if (p.type === 'message') {
    const list = p.content || []
    // 单条开发者消息会打包多种上下文，逐段拆出技能目录
    if (list.length > 1 && ['developer', 'system'].includes(p.role)) {
      for (const c of list) classify(s, { ...p, content: [c] })
      return
    }
    s.images += list.filter((c) => c.type === 'input_image').length
    const t = list
      .map((c) => c.text || '')
      .filter((x) => x && !/^<\/?image(?: |>)/.test(x))
      .join('\n')
      .trim()
    if (!t) return
    const tag = t.match(/^<([\w-]+)/)?.[1]
    if (p.role === 'developer' || p.role === 'system') {
      if (tag === 'skills_instructions') {
        const rest = t.replace(/^- (.+?): \(file: .*?SKILL\.md\).*$/gm, (m, name) => {
          add('技能目录', turn + name, m, name)
          return ''
        })
        add('技能目录', '目录说明与路径', rest, '目录说明与路径')
        return
      }
      const names = {
        tools: '延迟加载工具目录',
        permissions: '权限与沙箱',
        'app-context': '桌面环境',
        multi_agent_role: '多智能体角色',
        multi_agent_mode: '多智能体模式',
        command_sessions: '命令状态',
        codex_apps_client_time_context: '客户端时间',
        model_catalog_change: '模型目录变更',
      }
      add(
        '系统与开发者',
        turn + (names[tag] || (/^## Memory/.test(t) ? '记忆摘要' : '开发者指令')) + ' · #' + ++s.dev,
        t,
      )
      return
    }
    if (p.role === 'user' && /^<skill[ >]/i.test(t)) {
      const name =
        t
          .match(/<name>([^<]+)|<path>[^<]*\/([^/]+)\/SKILL.md|^name:\s*(.+)$/im)
          ?.slice(1)
          .find(Boolean) || '技能正文'
      add('技能正文', turn + name, t, name)
      return
    }
    if (p.role === 'user' && /^(<environment_context>|# AGENTS\.md|<INSTRUCTIONS>)/i.test(t)) {
      add('规则与环境', turn + (tag === 'environment_context' ? '运行环境' : 'AGENTS.md'), t)
      return
    }
    const preview = t
      .split('# My request:')
      .at(-1)
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/(?:sk-|Bearer\s+)[\w.-]{10,}/gi, '•••')
      .slice(0, 62)
    add(p.role === 'assistant' ? '助手消息' : '用户消息', turn + preview, t)
  }
  if (/_call_output$/.test(p.type)) {
    const item = s.calls.get(p.call_id) || { label: turn + '未匹配调用', name: '未匹配工具' }
    const t =
      typeof p.output === 'string'
        ? p.output
        : Array.isArray(p.output)
          ? p.output.map((c) => c.text || '').join('\n')
          : p.output?.text
    if (item.skill && t && /SKILL\.md|^---\s*\n(?:name|description):/m.test(t))
      add('技能正文', item.label, t, item.skill)
    else add('工具结果', item.label, t, item.name)
    s.calls.delete(p.call_id)
  } else if (/_call$/.test(p.type)) {
    const t = String(p.arguments || p.input || '')
    const nested = [
      ...new Set(
        Array.from(t.matchAll(/\btools\.([\w$]+)\s*\(/g), (m) => m[1].replace(/^mcp__[^ ]+?__/, '')),
      ),
    ]
    const name = p.name === 'exec' && nested.length === 1 ? 'exec · ' + nested[0] : p.name || p.type
    const label = turn + '#' + ++s.no + ' ' + name
    const skill =
      t.length < 1000 &&
      t.match(/(?:cat|read_file)\s+[^;\n|]*\/([\w.-]+)\/SKILL\.md\s*["'\x60]?\s*[})]*\s*$/)?.[1]
    s.calls.set(p.call_id, { name, label, skill })
    add('工具调用', label, t, name)
  }
}
// 以请求开始为边界，排除刚生成的输出和随后到达的工具结果
function snapshot(s) {
  return { parts: { ...s.parts }, size: s.lines.length, lines: s.lines, defs: s.defs, images: s.images }
}
function allocate(items, total) {
  const sum = items.reduce((a, x) => a + x.n, 0)
  if (!sum) return []
  const list = items.map((x) => ({ ...x, n: (x.n * total) / sum }))
  let extra = total - list.reduce((a, x) => a + Math.floor(x.n), 0)
  for (const x of list.sort((a, b) => (b.n % 1) - (a.n % 1))) x.n = Math.floor(x.n) + (extra-- > 0 ? 1 : 0)
  return list.filter((x) => x.n).sort((a, b) => b.n - a.n)
}
// 工具声明只从剩余差额中分配，图片不按字节数硬算
function breakdown(s) {
  const snap = s.snapshot || snapshot(s),
    total = s.last?.input_tokens || 0
  const rows = Object.entries(snap.parts).map(([key, n]) => ({ key, n }))
  const gap = total - rows.reduce((a, x) => a + x.n, 0)
  const defs = Math.min(
    gap,
    snap.defs.reduce((a, x) => a + x.n, 0),
  )
  if (defs > 0) rows.push({ key: '工具定义', n: defs })
  if (gap > Math.max(0, defs)) rows.push({ key: '未归类', n: gap - Math.max(0, defs) })
  return Object.fromEntries(allocate(rows, total).map((x) => [x.key, x.n]))
}
function details(s, { id, key, group = '', page = 0 }) {
  if (!s || s.id !== id) return null
  const snap = s.snapshot || snapshot(s),
    total = breakdown(s)[key]
  if (!Number.isFinite(total)) return null
  let rows =
    key === '工具定义'
      ? snap.defs
      : key === '未归类'
        ? [{ label: '无法单独计量的输入', n: total }]
        : snap.lines.slice(0, snap.size).filter((x) => x.key === key)
  rows = allocate(rows, total)
  const groups = new Map()
  for (const x of rows)
    if (x.group) {
      if (!groups.has(x.group)) groups.set(x.group, { label: x.group, n: 0, num: 0 })
      const g = groups.get(x.group)
      g.n += x.n
      g.num++
    }
  if (group) rows = rows.filter((x) => x.group === group)
  else if (groups.size)
    rows = Array.from(groups.values(), (g) => ({ ...g, go: g.num > 1 || key.startsWith('工具') })).sort(
      (a, b) => b.n - a.n,
    )
  const pages = Math.max(1, Math.ceil(rows.length / 6))
  page = Math.max(0, Math.min(pages - 1, Math.floor(page) || 0))
  return {
    page,
    pages,
    images: snap.images,
    rows: rows.slice(page * 6, page * 6 + 6),
    total,
    length: rows.length,
  }
}
function collect(s, a) {
  const p = a.payload || {},
    t = Date.parse(a.timestamp),
    k = p.type
  if (a.type === 'session_meta' && p.base_instructions?.text)
    record(s, '系统与开发者', '基础指令', (s.base = count(p.base_instructions.text)))
  if (a.type === 'compacted') {
    s.parts = {}
    s.lines = []
    s.images = 0
    s.calls.clear()
    record(s, '系统与开发者', '基础指令', s.base)
    s.comp++
    for (const item of p.replacement_history || []) classify(s, item)
    s.start = 0
    s.before = null
    s.ids = []
  }
  if (a.type === 'response_item') {
    if (k === 'reasoning' || p.role === 'assistant' || /_call$/.test(k)) {
      s.before ??= snapshot(s)
      if (p.id) s.ids.push(p.id)
    }
    classify(s, p)
    if (/_call_output$/.test(k)) s.start = t
  }
  if (a.type === 'turn_context') s.model = p.model
  if (k === 'task_started') {
    s.turns++
    s.start = t
    s.cap = p.model_context_window || s.cap
    s.turn = null
    s.before = null
    s.ids = []
  }
  if (k === 'task_complete' && p.time_to_first_token_ms != null) s.ttft = p.time_to_first_token_ms
  if (k === 'token_count' && p.info) {
    s.cap = p.info.model_context_window || s.cap
    if (!s.steps) {
      s.sum = p.info.total_token_usage
      s.last = p.info.last_token_usage
    }
  }
  if (a.type !== 'token_usage_record' || !p.usage || (p.response_id && p.response_id === s.rid)) return
  s.rid = p.response_id
  s.model = p.model || s.model
  s.steps++
  const u = (s.last = p.usage)
  s.sum = p.thread_token_usage
  s.turn = p.turn_token_usage
  s.snapshot = s.before || snapshot(s)
  s.before = null
  s.pending.push({ start: s.start, t, ids: s.ids, u })
  s.ids = []
  s.start = t
}
function measure(s) {
  if (!s.pending.length) return
  const times = timings(s)
  for (const [k, v] of s.saved || []) times.set(k, v)
  s.saved = s.ids.filter((k) => times.has(k)).map((k) => [k, times.get(k)])
  for (const { start, t, ids, u } of s.pending) {
    const begin = times.get(ids[0]),
      whole = start && t - start > 0 && t - start < 1800000 ? t - start : null
    const ms = t - begin,
      out = u.output_tokens
    // 过滤超短输出、集中刷出及跨请求的时间戳
    const stream =
      whole && ms >= 500 && ms <= whole && out >= 20 && !(ms < 1500 && ms / whole < 0.06 && out >= 500)
    const dt = stream ? ms : whole >= 150 ? whole : null
    const rate = dt && out ? (1000 * out) / dt : null
    s.mode = rate ? (stream ? '流式区间' : '整次请求') : '无计时'
    s.ms = dt
    s.wait = stream ? whole - ms : null
    if (rate) {
      const group = stream ? s.stream : s.full
      group.ms += dt
      group.out += out
      group.peak = Math.max(group.peak, rate)
      group.n++
    }
    s.samples.push([rate, u.input_tokens ? u.cached_input_tokens / u.input_tokens : null, !!stream])
    if (s.samples.length > 14) s.samples.shift()
  }
  s.pending = []
}
export default () => {
  let state
  return {
    details(args) {
      return details(state, args)
    },
    stats(id) {
      // 再次打开同一线程可能切换至带会话后缀的新日志
      if (state?.id !== id || Date.now() - state.checked > 12000) {
        const file = locate(id)
        if (!file) return null
        if (file !== state?.file) state = { id, file, pos: 0 }
        state.checked = Date.now()
      }
      const s = state,
        st = fs.statSync(s.file)
      if (!s.pos || st.size < s.pos || s.ino !== st.ino) {
        state = {
          id,
          file: s.file,
          checked: s.checked,
          ino: st.ino,
          pos: 0,
          lines: [],
          defs: [],
          images: 0,
          calls: new Map(),
          no: 0,
          dev: 0,
          parts: {},
          comp: 0,
          steps: 0,
          turns: 0,
          samples: [],
          ids: [],
          cursor: 0,
          pending: [],
          stream: { n: 0, out: 0, ms: 0, peak: 0 },
          full: { n: 0, out: 0, ms: 0, peak: 0 },
        }
      }
      // 增量读取，半行等下次写完后再解析
      const d = state
      if (d.pos < st.size) {
        const fd = fs.openSync(d.file, 'r')
        try {
          const buf = Buffer.allocUnsafe(Math.min(4 * 1024 * 1024, st.size - d.pos))
          let line = '',
            committed = d.pos
          while (d.pos < st.size) {
            const n = fs.readSync(fd, buf, 0, Math.min(buf.length, st.size - d.pos), d.pos)
            if (!n) break
            let start = 0,
              end
            while ((end = buf.subarray(0, n).indexOf(10, start)) >= 0) {
              if (line.length < 16000000)
                try {
                  collect(d, JSON.parse(line + buf.toString('utf8', start, end)))
                } catch {}
              line = ''
              start = end + 1
              committed = d.pos + start
            }
            d.pos += n
            if (start < n) {
              if (d.pos === st.size) {
                d.pos = committed
                break
              }
              line += buf.toString('utf8', start, n)
            }
          }
        } finally {
          fs.closeSync(fd)
        }
      }
      measure(d)
      const {
        file,
        checked,
        ino,
        rid,
        pos,
        start,
        parts,
        snapshot: latest,
        lines,
        defs,
        calls,
        images,
        ids,
        before,
        cursor,
        pending,
        saved,
        ...result
      } = d
      result.parts = breakdown(d)
      return result
    },
  }
}
