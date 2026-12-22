// 只增强模型选择器的滑块页，面板高度交给客户端自己的 ResizeObserver。
function mountRadar(ctx) {
  const row = document.createElement('div')
  row.id = 'pulse-radar'
  row.innerHTML = `<span>CodexRadar</span><strong aria-live="polite"></strong>
    <button type="button" aria-label="重新获取最新评分"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 5v6h-6M4 19v-6h6M5 8a8 8 0 0 1 15 3M4 13a8 8 0 0 0 15 3"/></svg></button>`
  const [label, value, refresh] = row.children
  const more = document.createElement('button')
  more.textContent = '全部模型 ›'
  more.setAttribute('aria-expanded', 'false')
  more.type = 'button'
  const panel = document.createElement('div')
  panel.id = 'pulse-iq-table'
  panel.popover = 'manual'
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-label', '全部模型 IQ 对比')
  panel.innerHTML = `<header><b>全部模型 · IQ</b><time></time><button type="button" aria-label="关闭对比表">×</button></header><div><table></table></div><footer>距本行最高分</footer>`
  row.insertBefore(more, refresh)
  row.append(panel)
  const style = document.createElement('style')
  style.textContent = `
#pulse-radar{display:flex;flex-wrap:nowrap;align-items:center;gap:3px;margin:3px 7px 1px;padding-top:5px;border-top:1px solid color-mix(in srgb,currentColor 11%,transparent);font:12px/1.3 system-ui;font-variant-numeric:tabular-nums;pointer-events:auto;-webkit-app-region:no-drag}
#pulse-radar span{flex:1;opacity:.67;font-size:11px}
#pulse-radar strong{color:light-dark(#5458b5,#b3b5ff);font-weight:600}
#pulse-radar >strong{transition:background-color .12s,color .12s}
#pulse-radar button{display:grid;place-items:center;color:inherit;background:transparent;width:24px;height:24px;border-radius:7px;cursor:pointer;transition:background .16s}
#pulse-radar button:is(:hover,:focus-visible){background:#8883}
#pulse-radar button:disabled{opacity:.55;cursor:progress}
#pulse-radar>button:first-of-type{width:auto;padding:0 5px;font:11px system-ui;color:light-dark(#5458b5,#b3b5ff)}
#pulse-radar>strong{padding:3px 7px;border-radius:7px;margin-right:auto;font-size:11px;white-space:nowrap}
#pulse-radar [hidden]{display:none!important}
#pulse-iq-table footer{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;font-size:11px;padding:8px 4px 2px}
#pulse-iq-table footer span{display:inline-flex;align-items:center;gap:4px;flex:none;opacity:1}
#pulse-iq-table footer i{width:15px;height:11px;border-radius:3px}
#pulse-iq-table td[data-current]{outline:2px solid light-dark(#5352af,#c4c2ff);outline-offset:1px;font-weight:700}
#pulse-iq-table td:not([style]){background:repeating-linear-gradient(135deg,#8881 0 4px,transparent 4px 8px)}
#pulse-iq-table{position:fixed;inset:auto;margin:0;padding:10px;box-sizing:border-box;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);border:1px solid #8884;border-radius:15px;background:light-dark(#fcfcfd,#28282e);color:light-dark(#292930,#ededf1);box-shadow:0 10px 34px #0003;font:12px/1.45 system-ui;font-variant-numeric:tabular-nums;pointer-events:auto}
#pulse-iq-table header{display:flex;align-items:center;gap:12px;padding:0 3px 7px}
#pulse-iq-table time{margin-left:auto;font-size:11px;opacity:.65}
#pulse-iq-table header button{font-size:18px}
#pulse-iq-table>div{overflow:auto;max-height:min(52vh,420px);overscroll-behavior:contain}
#pulse-iq-table table{border-collapse:separate;border-spacing:4px;white-space:nowrap;font:inherit}
#pulse-iq-table :is(th,td){text-align:center;min-width:55px;padding:6px 7px;border-radius:6px}
#pulse-iq-table th{font-weight:550;position:sticky;background:light-dark(#fcfcfd,#28282e);z-index:1}
#pulse-iq-table thead th{top:0;z-index:2}
#pulse-iq-table th:first-child{text-align:left;left:0}
#pulse-iq-table thead th:first-child{z-index:3}
#pulse-iq-table tbody tr:is(:hover,[data-model]){background:#8881}
#pulse-iq-table [data-model] th{color:light-dark(#5458b5,#b3b5ff)}
@media(prefers-reduced-motion:no-preference){
#pulse-iq-table:popover-open{animation:pulseReveal .15s ease-out}
#pulse-radar{animation:pulseReveal .16s ease-out}
#pulse-radar button:disabled svg{animation:pulseSpin .85s linear infinite}
@keyframes pulseSpin{to{transform:rotate(360deg)}}}`
  document.head.append(style)
  let data, busy = false, next = 0, model, effort, dead = false
  const set = (el, text) => { if (el.textContent !== text) el.textContent = text }
  const time = t => new Date(t).toLocaleString('zh-CN', { hour12: false })
  const names = { low:'低', medium:'中', high:'高', xhigh:'超高', max:'Max', ultra:'Ultra', persistent:'持续' }
  const number = n => Number.isFinite(n) ? n.toFixed(2) : '—'
  let previous, previousModel, previousEffort
  function position() {
    if (!panel.matches(':popover-open')) return
    const r = row.closest('[data-model-picker-view]').getBoundingClientRect()
    const w = panel.offsetWidth, h = panel.offsetHeight
    const side = r.left >= w + 16 || innerWidth - r.right >= w + 16
    const x = r.left >= w + 16 ? r.left - w - 8 : side ? r.right + 8 : r.right - w
    const y = side ? r.bottom - h : r.top - h - 8
    panel.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px'
    panel.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px'
  }
  function close() {
    if (panel.matches(':popover-open')) panel.hidePopover()
    more.setAttribute('aria-expanded', 'false')
  }
  function compare() {
    // 只在选择或数据变化时替换内容，避免观察器反复触发和滚动跳动。
    if (previous === data && previousModel === model && previousEffort === effort) return
    previous = data
    previousModel = model
    previousEffort = effort
    const scores = data?.scores || {}
    const available = new Set(Object.values(scores).flatMap(Object.keys))
    const columns = [...new Set([...Object.keys(names), ...available])].filter(k => available.has(k))
    more.disabled = !columns.length
    const table = panel.querySelector('table')
    table.replaceChildren()
    const header = table.createTHead().insertRow()
    for (const text of ['推理档位', ...columns]) {
      const th = document.createElement('th')
      th.textContent = names[text] || text
      th.title = text
      header.append(th)
    }
    const body = table.createTBody()
    for (const [id, values] of Object.entries(scores)) {
      const tr = body.insertRow()
      tr.toggleAttribute('data-model', id === model)
      const th = document.createElement('th')
      th.textContent = id.replace(/^gpt-/, 'GPT-').replace(/-([a-z])/g, (_, c) => ' ' + c.toUpperCase())
      tr.append(th)
      for (const key of columns) {
        const cell = tr.insertCell()
        const best = heat(cell, values[key], values)
        cell.textContent = (best ? '★ ' : '') + number(values[key])
        cell.toggleAttribute('data-current', model === id && effort === key)
      }
    }
    panel.querySelector('time').textContent = [data?.stale ? '历史缓存' : data?.label, '满分 ' + data?.max].join(' · ')
    position()
  }
  ctx.listen(more, 'click', e => {
    e.stopPropagation()
    if (panel.matches(':popover-open')) return close()
    panel.showPopover()
    more.setAttribute('aria-expanded', 'true')
    position()
  })
  ctx.listen(panel.querySelector('button'), 'click', e => { e.stopPropagation(); close() })
  ctx.listen(document, 'pointerdown', e => { if (!row.contains(e.target)) close() }, true)
  ctx.listen(window, 'keydown', e => {
    if (e.key === 'Escape' && panel.matches(':popover-open')) {
      e.preventDefault()
      e.stopPropagation()
      close()
    }
  }, true)
  ctx.listen(window, 'resize', position)
  // 同一行共用最高分基准，颜色仅表示与本模型最佳档位的差距。
  const colors = [
    'light-dark(#e2e6ee,#333748)', 'light-dark(#bfcce3,#475572)',
    'light-dark(#86c9c5,#397875)', 'light-dark(#44a998,#4eb09d)',
    'light-dark(#09624f,#a0ebc4)',
  ]
  const ink = ['#101820', '#101820', '#101820', '#101820', '#fff']
  const darkInk = ['#fff', '#fff', '#fff', '#101820', '#101820']
  for (const [i, text] of ['>10', '5–10', '2–5', '≤2', '★ 最高'].entries()) {
    const tag = document.createElement('span')
    const dot = document.createElement('i')
    dot.style.backgroundColor = colors[i]
    tag.append(dot, text)
    panel.querySelector('footer').append(tag)
  }
  function heat(node, score, values) {
    if (!Number.isFinite(score)) {
      node.removeAttribute('style')
      return false
    }
    // 按百分之一分比较，避免浮点误差改变分档或并列判断。
    const top = Math.max(...Object.values(values).filter(Number.isFinite))
    const gap = Math.round(top * 100) - Math.round(score * 100)
    const i = gap === 0 ? 4 : gap <= 200 ? 3 : gap <= 500 ? 2 : gap <= 1000 ? 1 : 0
    node.style.backgroundColor = colors[i]
    node.style.color = 'light-dark(' + ink[i] + ',' + darkInk[i] + ')'
    return gap === 0
  }
  let hovered, slider, nativeLevels = []
  function preview(key) {
    if (hovered === key) return
    hovered = key
    badge()
  }
  function badge() {
    label.hidden = !!hovered
    value.hidden = !hovered
    if (!hovered) { set(value, ''); return }
    const score = data?.scores?.[model]?.[hovered]
    const best = heat(value, score, data?.scores?.[model])
    const text = Number.isFinite(score) ? (best ? '★ IQ ' : 'IQ ') + number(score) : busy ? '查询中…' : '暂无评分'
    set(value, (names[hovered] || hovered) + ' · ' + text + (data?.stale ? ' *' : ''))
  }
  // 原生组件会阻止冒泡，在捕获阶段读取真实刻度中心，包含分离的单档和 ∞。
  function point(e) {
    if (!slider?.isConnected || e.pointerType === 'touch' || !slider.contains(e.target)) return preview()
    const ticks = [...slider.querySelectorAll('[data-single-tick], [data-in-field]:not([data-single-tick]) span[data-locked][data-selected]')]
      .map(el => el.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0)
      .map(r => r.left + r.width / 2)
    const levels = data?.levels?.[model]
    const order = levels?.length === ticks.length ? levels : nativeLevels
    if (!ticks.length || ticks.length !== order.length) return preview()
    const index = ticks.reduce((best, x, i) =>
      Math.abs(x - e.clientX) <= Math.abs(ticks[best] - e.clientX) ? i : best, 0)
    preview(order[index])
  }
  ctx.listen(document, 'pointermove', point, true)
  ctx.listen(document, 'pointerout', e => {
    if (hovered && !slider?.contains(e.relatedTarget)) preview()
  }, true)
  ctx.listen(window, 'blur', () => preview())
  function paint() {
    compare()
    set(label, data?.stale ? (data.scores ? '历史缓存' : '刷新失败') : 'CodexRadar')
    badge()
    refresh.disabled = busy
    refresh.title = busy ? '正在获取最新评分…' : '刷新 CodexRadar 评分'
    const title = [model, effort].filter(Boolean).join(' · ') +
      (data?.fetched ? '\n测评 ' + (data.label || '—') + ' · 获取 ' + time(data.fetched) : '') +
      (data?.stale ? '\n刷新失败，点击重试' : '\n每 6 小时自动更新')
    if (row.title !== title) row.title = title
  }
  async function fetchScores(force) {
    if (busy || dead) return
    busy = true
    paint()
    try {
      data = await ctx.backend.call('radar', force)
    } catch { data = { ...data, stale: true } }
    busy = false
    if (dead) return
    next = data.stale ? Date.now() + 300000 : data.fetched + 21600000
    paint()
  }
  // 手动刷新不冒泡给原生菜单，不改变模型、不关闭弹窗。
  for (const event of ['pointerdown', 'pointerup', 'mousedown', 'keydown'])
    ctx.listen(row, event, e => {
      if (event !== 'keydown' || ['Enter', ' '].includes(e.key)) e.stopPropagation()
    })
  ctx.listen(refresh, 'click', e => {
    e.preventDefault()
    e.stopPropagation()
    fetchScores(true)
  })
  function scan() {
    if (dead || document.hidden) return
    const menu = document.querySelector('[data-model-picker-view="simple"]')
    const toggle = menu?.querySelector('[data-model-picker-view-toggle]')
    const panel = toggle?.closest('[class*="ViewPanel-"]')
    if (!panel) { slider = null; preview(); close(); row.remove(); return }
    const trigger = document.querySelector('[data-selected-reasoning-effort]:is([data-state="open"],[aria-expanded="true"])')
      || document.querySelector('[data-composer-navigation-target="reasoning"][data-selected-reasoning-effort]')
    const name = toggle.querySelector('[data-model-selection-label]')
      || trigger?.querySelector('[data-model-selection-label]')
    const normalize = s => s?.trim().toLowerCase().replace(/\s+/g, '-')
    const nextSlider = panel.querySelector('[data-model-picker-power-slider]')
    const nextModel = normalize(name?.dataset.modelSelectionLabel || name?.textContent)
    if (slider !== nextSlider || model !== nextModel) preview()
    slider = nextSlider
    model = nextModel
    nativeLevels = [...new Set([...(trigger?.querySelectorAll('[data-reasoning-effort]') || [])]
      .map(el => el.dataset.reasoningEffort))]
    // 拖动时优先按面板显示的本地化档位匹配，松手后使用原生已选值。
    const text = toggle.querySelector('[class*="ViewToggleEffortLabel-"]')?.textContent.trim()
    const option = text && [...(trigger?.querySelectorAll('[data-reasoning-effort]') || [])]
      .find(el => el.textContent.trim() === text)
    effort = option?.dataset.reasoningEffort || trigger?.dataset.selectedReasoningEffort
    if (row.parentNode !== panel) panel.append(row)
    if (Date.now() >= next && !busy) fetchScores(false)
    else paint()
  }
  ctx.effect(() => () => { dead = true; close(); row.remove(); style.remove() })
  ctx.onScan(scan, ['data-selected-reasoning-effort', 'data-model-selection-label', 'data-model-picker-view', 'data-state'])
  ctx.setInterval(scan, 30000)
  scan()
}
