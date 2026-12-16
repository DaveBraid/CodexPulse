function mountPulse(ctx) {
  const active = () =>
    document
      .querySelector('[data-app-action-sidebar-thread-active="true"]')
      ?.getAttribute('data-sidebar-archive-thread-id')
  const ring = () =>
    [
      ...document.querySelectorAll(
        'span[role="img"]:is([aria-label^="上下文用量"],[aria-label^="Context usage" i])',
      ),
    ].find((e) => e.getBoundingClientRect().width > 0)

  const el = (tag, cls = '') => {
    const n = document.createElement(tag)
    n.className = cls
    return n
  }
  const rate = el('button'),
    hit = el('button'),
    pop = el('div')
  rate.id = 'pulse-rate'
  hit.id = 'pulse-context'
  pop.id = 'pulse-pop'
  for (const [b, label] of [
    [rate, '输出速率与缓存统计'],
    [hit, '上下文用量明细'],
  ]) {
    b.type = 'button'
    b.setAttribute('aria-label', label)
    b.setAttribute('aria-expanded', 'false')
    b.style.cssText =
      'cursor:pointer;border:0;background:transparent;padding:0;flex:none;-webkit-app-region:no-drag'
  }
  rate.style.cssText +=
    ';display:inline-flex;align-items:center;gap:5px;color:light-dark(#317844,#9bca90);font:500 12px system-ui;font-variant-numeric:tabular-nums;white-space:nowrap;height:24px;margin-right:4px;padding:0 6px'
  rate.innerHTML =
    '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="8" cy="8" r="6.3"/><path d="M4 9a4 4 0 0 1 7-3M8 8l3 2"/><circle cx="8" cy="8" r=".6"/></svg><span>— tok/s</span>'
  hit.style.cssText +=
    ';position:absolute;left:0;top:50%;margin-top:-12px;height:24px;padding:0 6px 0 24px;white-space:nowrap;font:500 12px system-ui;font-variant-numeric:tabular-nums;color:var(--pulse-tint)'
  const css = el('style')
  css.textContent = `
span:has(> #pulse-context){width:68px!important;justify-content:flex-start!important;padding-left:5px}
span:has(> #pulse-context)>span[role=img]{color:var(--pulse-tint)!important;transition:color .25s}
#pulse-context,#pulse-rate{border-radius:9px;transition:background-color .16s,transform .15s,color .3s,box-shadow .2s}
:is(#pulse-context,#pulse-rate):is(:hover,:focus-visible,[aria-expanded=true]){background:color-mix(in srgb,currentColor 13%,transparent)!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,currentColor 18%,transparent)}
:is(#pulse-context,#pulse-rate):active{transform:scale(.95)}
#pulse-pop button:not(:disabled):hover,#pulse-pop button[aria-expanded=true]{background:#8882}
#pulse-pop button:disabled{opacity:.48}
#pulse-pop button[data-pulse-key]{transition:background .15s}
#pulse-details[data-open]{animation:pulseReveal .14s ease-out}
#pulse-pop{transform-origin:85% bottom;animation:pulseReveal .18s ease-out}
@keyframes pulseReveal{from{opacity:0;transform:translateY(6px) scale(.975)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){#pulse-details,#pulse-rate,#pulse-context,#pulse-pop{transition:none;animation:none}}
`
  ctx.effect(() => {
    document.head.append(css)
    return () => css.remove()
  })
  function change(node, label) {
    if (node.textContent === label) return
    node.textContent = label
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      node.animate([{ opacity: 0.52 }, { opacity: 1 }], { duration: 290 })
  }
  function percent() {
    const u = stats?.last,
      cap = stats?.cap
    const native = ring()?.ariaLabel?.match(/[\d.]+%/)?.[0]
    const v = (u?.total_tokens / cap) * 100
    return Number.isFinite(v) && (!native || Math.abs(parseFloat(native) - v) < 1)
      ? v.toFixed(1) + '%'
      : native || '—'
  }
  function tint() {
    if (!host) return
    const label = percent(),
      v = parseFloat(label)
    if (hit.textContent === label && host.style.getPropertyValue('--pulse-tint')) return
    host.style.setProperty(
      '--pulse-tint',
      v >= 90
        ? 'light-dark(#bc3535,#ff8585)'
        : v >= 70
          ? 'light-dark(#976100,#efbb67)'
          : 'light-dark(#3166ac,#8dbbf6)',
    )
    change(hit, label)
    hit.setAttribute('aria-label', '上下文用量明细 ' + label)
  }
  pop.setAttribute('role', 'dialog')
  pop.setAttribute('aria-label', '本地会话统计')
  pop.style.cssText =
    'position:fixed;z-index:2147483645;overflow:auto;overscroll-behavior:contain;width:min(320px,94vw);border:1px solid #8884;border-radius:15px;box-shadow:0 12px 38px #0003;background:light-dark(#fff,#29292e);color:light-dark(#282830,#eeeef2);padding:14px 16px;font:13px/1.55 system-ui;font-variant-numeric:tabular-nums;-webkit-app-region:no-drag'
  const fmt = (n) =>
    n == null
      ? '—'
      : n >= 1e6
        ? (n / 1e6).toFixed(2) + 'M'
        : n >= 1e3
          ? (n / 1e3).toFixed(1) + 'k'
          : String(n)
  const pct = (a, b) => (a != null && b ? ((100 * a) / b).toFixed(1) + '%' : '—')
  const speed = (n) => (n ? n.toFixed(1) + ' tok/s' : '—')
  const cache = (u) => pct(u?.cached_input_tokens, u?.input_tokens)
  const colors = [
    '#5788ed',
    '#e79356',
    '#49ad9c',
    '#a881e4',
    '#e2bb52',
    '#7e83f0',
    '#99a7b9',
    '#ce80a9',
    '#93b970',
  ]
  let stats,
    id,
    anchor,
    host,
    old,
    loading = false,
    dead = false,
    unavailable = false
  function place() {
    if (!anchor) return
    const r = anchor.getBoundingClientRect()
    pop.style.left =
      Math.max(6, Math.min(innerWidth - pop.offsetWidth - 6, r.right - pop.offsetWidth + 24)) + 'px'
    pop.style.bottom = innerHeight - r.top + 6 + 'px'
    pop.style.maxHeight = Math.max(92, r.top - 16) + 'px'
  }
  // 相邻样本用水平切线的三次贝塞尔曲线连接，缺测处断开
  function curve(samples, j, max) {
    let d = '',
      prev
    samples.forEach((a, i) => {
      if (a[j] == null) {
        prev = null
        return
      }
      const x = 2 + (256 * i) / (samples.length - 1),
        y = 58 - (54 * a[j]) / (j ? 1 : max)
      if (prev) {
        const mid = (prev.x + x) / 2
        d += ' C' + mid + ' ' + prev.y + ' ' + mid + ' ' + y + ' ' + x + ' ' + y
      } else d += ' M' + x + ' ' + y
      prev = { x, y }
    })
    return d
  }
  let selected = '',
    group = '',
    page = 0,
    outerPage = 0,
    reveal = false,
    revision = 0
  function wipe(node, ms) {
    if (reveal && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      node.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }], {
        duration: ms,
        easing: 'cubic-bezier(.22,.65,.35,1)',
        fill: 'backwards',
      })
  }
  function btn(label, fn) {
    const b = el('button')
    b.type = 'button'
    b.textContent = label
    b.onclick = fn
    b.style.cssText =
      'font:inherit;color:inherit;cursor:pointer;border-radius:6px;min-height:23px;padding:0 4px;text-align:left'
    return b
  }
  // 明细只在展开时取一页，不在前端常驻完整的会话文本
  async function expand(box, focus = false) {
    const v = ++revision
    try {
      const d = await ctx.backend.call('details', { id, key: selected, group, page })
      if (v !== revision || !box.isConnected) return
      if (!d) {
        box.textContent = '等待下一条用量记录'
        return
      }
      page = d.page
      const head = el('div')
      head.style.cssText = 'display:flex;gap:4px;align-items:center;opacity:.85;font-size:11px'
      const title = btn(group ? '‹ ' + group : '共 ' + d.length + ' 项 · 估算 Token', () => {
        if (group) {
          group = ''
          page = outerPage
          expand(box, true)
        }
      })
      title.title = group
      title.style.cssText += ';flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis'
      if (!group) {
        title.disabled = true
        title.style.cursor = 'default'
      }
      head.append(title)
      if (d.pages > 1) {
        const prev = btn('‹', () => {
            page--
            expand(box, true)
          }),
          next = btn('›', () => {
            page++
            expand(box, true)
          })
        prev.disabled = !page
        next.disabled = page === d.pages - 1
        prev.ariaLabel = '上一页'
        next.ariaLabel = '下一页'
        head.append(prev, page + 1 + ' / ' + d.pages, next)
      }
      const nodes = [head]
      for (const item of d.rows) {
        const r = item.go
          ? btn('', () => {
              outerPage = page
              page = 0
              group = item.label
              expand(box, true)
            })
          : el('div')
        r.style.cssText +=
          ';display:flex;align-items:baseline;width:100%;padding:4px;gap:6px;border-top:1px solid #8882'
        const name = el('span'),
          val = el('span')
        name.style.cssText = 'flex:1;min-width:0;overflow-wrap:anywhere;opacity:.82;line-height:1.4'
        name.textContent = item.label + (item.num > 1 ? ' ×' + item.num : '') + (item.go ? ' ›' : '')
        val.textContent = item.n.toLocaleString('en-US')
        val.style.cssText = 'font-weight:550;white-space:nowrap'
        r.append(name, val)
        nodes.push(r)
      }
      const hints = {
        未归类:
          '本段含 ' + d.images + ' 张图片。图像编码、消息封装、隐藏输入及分词误差无法逐项核实，合并保留。',
        技能目录: '仅计可用技能的说明和路径，不能据此判断技能已运行。',
        技能正文: '已识别的正文或单独读取的 SKILL.md，未重复计入工具结果。',
        工具定义: '按可见工具声明分词，最多计入尚未归属的输入差额。',
      }
      if (hints[selected]) {
        const p = el('div')
        p.style.cssText = 'font-size:11px;opacity:.7;padding:4px'
        p.textContent = hints[selected]
        nodes.push(p)
      }
      box.replaceChildren(...nodes)
      place()
      if (focus) {
        const rect = box.getBoundingClientRect(),
          parent = pop.getBoundingClientRect()
        if (rect.bottom > parent.bottom - 10) pop.scrollTop += rect.bottom - parent.bottom + 12
        if (box.previousElementSibling.getBoundingClientRect().top < parent.top)
          pop.scrollTop += box.previousElementSibling.getBoundingClientRect().top - parent.top - 10
      }
    } catch {
      if (v === revision) box.textContent = '明细暂不可用，请重新展开'
    }
  }
  function draw(focus = false) {
    if (!anchor) return
    const scroll = pop.scrollTop
    const s = stats || {},
      u = s.last,
      c = s.cap,
      n = u?.total_tokens
    const body = el('div')
    const row = (key, val = '', color = '', strong = false) => {
      const r = el('div')
      r.style.cssText = 'display:flex;gap:8px;align-items:center;min-height:26px'
      if (color) {
        const dot = el('i')
        dot.style.cssText = 'background:' + color + ';width:9px;height:9px;border-radius:3px'
        r.append(dot)
      }
      const label = el('span')
      label.style.cssText = 'flex:1;opacity:' + (strong ? '1;font-weight:600' : '.7')
      label.textContent = key
      const v = el('span')
      v.textContent = val
      v.style.fontWeight = '550'
      r.append(label, v)
      body.append(r)
      return r
    }
    const note = (t) => {
      const p = el('div')
      p.style.cssText = 'opacity:.63;font-size:11px;line-height:1.55;margin-top:7px'
      p.textContent = t
      body.append(p)
    }
    const sep = () => {
      const l = el('div')
      l.style.cssText = 'border-top:1px solid #8884;margin:10px 0'
      body.append(l)
    }
    const bar = (items, total) => {
      const line = el('div')
      line.style.cssText =
        'display:flex;height:7px;border-radius:5px;overflow:hidden;background:#8883;margin:7px 0'
      // 底轨始终完整显示，裁剪动画仅作用于彩色占用区
      const fill = el('div', 'pulse-fill')
      const used = items.reduce((sum, [a]) => sum + (Number(a) || 0), 0)
      fill.style.cssText =
        'display:flex;height:100%;width:' + Math.min(100, total > 0 ? (100 * used) / total : 0) + '%'
      for (const [a, col] of items) {
        const b = el('i')
        b.style.cssText = 'background:' + col + ';flex:' + Math.max(0, Number(a) || 0) + ' 1 0px'
        fill.append(b)
      }
      line.append(fill)
      body.append(line)
      wipe(fill, 670)
    }
    if (anchor === hit) {
      row('上下文窗口', percent(), '', true)
      if (n && c) {
        bar(
          [
            [u.cached_input_tokens, '#ac91ed'],
            [u.input_tokens - u.cached_input_tokens, '#edb952'],
            [u.output_tokens, '#5795ee'],
          ],
          c,
        )
        row('最近请求含输出', fmt(n) + ' / ' + fmt(c))
        row('缓存输入', fmt(u.cached_input_tokens), '#ac91ed')
        row('新增输入', fmt(u.input_tokens - u.cached_input_tokens), '#edb952')
        row('本次输出', fmt(u.output_tokens), '#5795ee')
        row('剩余空间', fmt(Math.max(0, c - n)), '#92929b')
        row('输入缓存命中', cache(u))
        row('历史压缩', s.comp + ' 次')
        sep()
        const tone = (k) =>
          ({ 工具定义: '#7fc1ce', 技能目录: '#e497c4', 技能正文: '#c79d6e' })[k] ||
          colors[
            [
              '工具结果',
              '工具调用',
              '系统与开发者',
              '助手消息',
              '规则与环境',
              '用户消息',
              '未归类',
              '技能',
            ].indexOf(k)
          ] ||
          '#93b970'
        const parts = Object.entries(s.parts).sort((a, b) => b[1] - a[1]),
          total = parts.reduce((t, x) => t + x[1], 0)
        row('输入分项估算', 'Token · 占窗口', '', true)
        bar(
          parts.map(([k, v]) => [v, tone(k)]),
          c,
        )
        parts.forEach(([k, v]) => {
          const r = row(k, fmt(v) + '  ·  ' + pct(v, c), tone(k))
          const b = btn('', () => {
            selected = selected === k ? '' : k
            group = ''
            page = 0
            revision++
            draw(true)
          })
          b.dataset.pulseKey = k
          b.setAttribute('aria-expanded', String(selected === k))
          b.style.cssText += ';display:block;width:100%;padding:1px 5px'
          r.children[1].textContent = k + (selected === k ? '  ⌄' : '  ›')
          b.append(r)
          body.append(b)
          if (selected === k) {
            const box = el('div')
            box.id = 'pulse-details'
            if (focus) box.dataset.open = ''
            box.style.cssText =
              'font-size:12px;padding:5px 6px;margin:2px 0 5px;border-radius:8px;background:#8881;border-left:2px solid ' +
              tone(k)
            body.append(box)
            expand(box, focus)
          }
        })
        note('用 o200k_base 分词，按上次请求输入总量校准。点击分类查看明细。灰色余量为非输入部分。')
      }
    } else {
      row('会话统计', s.model || '', '', true)
      if (u) {
        row('轮数 / 模型请求', s.turns + ' / ' + (s.steps || '—'))
        row('累计 Token', fmt(s.sum?.total_tokens))
        row('累计输出 / 含推理', fmt(s.sum?.output_tokens) + ' / ' + fmt(s.sum?.reasoning_output_tokens))
        sep()
        row('最近速率 · ' + (s.mode || '暂无'), speed(s.samples.at(-1)?.[0]))
        const g = s.stream.n ? s.stream : s.full
        row(
          (s.stream.n ? '流式' : '整次') + '平均 / 峰值',
          g.ms ? ((1000 * g.out) / g.ms).toFixed(1) + ' / ' + speed(g.peak) : '—',
        )
        if (s.ms) row('输出 / 计时', fmt(u.output_tokens) + '  ·  ' + (s.ms / 1000).toFixed(2) + ' 秒')
        row('流式 / 整次样本', s.stream.n + ' / ' + s.full.n)
        if (s.samples.length > 1) {
          const svg = el('div'),
            max = Math.max(1, ...s.samples.map((a) => a[0] || 0))
          svg.style.cssText =
            'padding:9px 10px 6px;background:#8881;border:1px solid #8883;border-radius:10px;margin:7px 0'
          svg.innerHTML =
            '<svg width="100%" height="62" viewBox="0 0 260 62"><path d="M0 31H260" stroke="#8886" stroke-dasharray="3 4"/>' +
            ['#b395ef', '#8cbd7b']
              .map(
                (color, j) =>
                  '<path fill="none" stroke="' +
                  color +
                  '" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="' +
                  curve(s.samples, j, max) +
                  '"/>',
              )
              .join('') +
            '</svg><div style="display:flex;justify-content:space-between;font-size:11px"><span style="color:#b395ef">● 速率 0–' +
            Math.ceil(max) +
            '</span><span style="color:#8cbd7b">● 缓存 0–100%</span></div>'
          body.append(svg)
          wipe(svg.querySelector('svg'), 940)
        }
        row('最近 / 本轮缓存命中', cache(u) + ' / ' + cache(s.turn))
        row('会话缓存命中', cache(s.sum))
        row('上轮首 Token 延迟', s.ttft == null ? '—' : (s.ttft / 1000).toFixed(1) + ' 秒')
        note(
          '近 ' +
            s.samples.length +
            ' 次请求。按首个输出项至响应结束估算，缺失或过短时用整次耗时。平均与峰值优先只取流式样本。',
        )
      }
    }
    if (!u) note(unavailable ? '当前会话暂无可读取的本机用量记录。' : '正在读取本机会话…')
    reveal = reveal && !u
    pop.replaceChildren(body)
    place()
    pop.scrollTop = scroll
  }
  function close() {
    selected = ''
    group = ''
    revision++
    anchor?.setAttribute('aria-expanded', 'false')
    anchor = null
    pop.remove()
  }
  function open(b) {
    if (anchor === b) return close()
    close()
    anchor = b
    reveal = true
    b.setAttribute('aria-expanded', 'true')
    document.body.append(pop)
    draw()
    refresh()
  }
  for (const b of [rate, hit]) {
    ctx.listen(b, 'click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      open(b)
    })
  }
  ctx.listen(
    document,
    'pointerdown',
    (e) => {
      if (anchor && !pop.contains(e.target) && !anchor.contains(e.target)) close()
    },
    true,
  )
  ctx.listen(
    document,
    'keydown',
    (e) => {
      if (anchor && e.key === 'Escape') close()
    },
    true,
  )
  ctx.listen(window, 'resize', () => {
    scan()
    place()
  })
  function paint() {
    const v = stats?.samples?.at(-1)?.[0],
      str = v ? '≈' + speed(v) : '— tok/s'
    change(rate.lastChild, str)
    tint()
    draw()
  }
  async function refresh() {
    if (loading || !id || !host || document.hidden) return
    const key = id
    loading = true
    try {
      const r = await ctx.backend.call('stats', key)
      if (!dead && key === id) {
        if (JSON.stringify(stats) !== JSON.stringify(r) || !r) {
          unavailable = !r?.last
          stats = r
          paint()
        }
      }
    } catch (e) {
      if (!dead && key === id) {
        stats = null
        unavailable = true
        paint()
      }
    } finally {
      loading = false
    }
  }
  function detach() {
    close()
    rate.remove()
    hit.remove()
    if (host) {
      host.style.position = old
      host.style.removeProperty('--pulse-tint')
    }
    host = null
  }
  function scan() {
    const next = active(),
      h = ring()?.parentElement
    if (next !== id) {
      close()
      id = next
      stats = null
      unavailable = !id
      paint()
    }
    if (!h) {
      if (host) detach()
      return
    }
    if (host === h && rate.isConnected && hit.isConnected) {
      tint()
      return
    }
    detach()
    host = h
    old = h.style.position
    h.style.position = 'relative'
    h.before(rate)
    h.append(hit)
    hit.textContent = ''
    tint()
    refresh()
  }
  ctx.effect(() => () => {
    dead = true
    detach()
  })
  ctx.onScan(scan)
  scan()
  ctx.setInterval(() => {
    scan()
    refresh()
  }, 3000)
}
