// 此脚本只运行在官方应用主页面的隔离世界
if (!globalThis.__pulseMounted && !document.getElementById('pulse-rate')) {
  const pending = new Map(),
    dispose = []
  let seq = 0
  globalThis.__pulseReply = (id, ok, value) => {
    const p = pending.get(id)
    if (!p) return
    pending.delete(id)
    clearTimeout(p.timeout)
    if (ok) p.resolve(value)
    else p.reject(new Error('Local stats unavailable'))
  }
  const ctx = {
    backend: {
      call(method, args) {
        return new Promise((resolve, reject) => {
          const id = ++seq
          const timeout = setTimeout(() => globalThis.__pulseReply(id, false), method === 'radar' ? 36000 : 15000)
          pending.set(id, { resolve, reject, timeout })
          globalThis.__pulseRead(JSON.stringify({ id, method, args }))
        })
      },
    },
    effect(fn) {
      dispose.push(fn())
    },
    listen(target, type, fn, options) {
      target.addEventListener(type, fn, options)
      dispose.push(() => target.removeEventListener(type, fn, options))
    },
    setInterval(fn, ms) {
      const timer = setInterval(fn, ms)
      dispose.push(() => clearInterval(timer))
    },
    onScan(fn, fields) {
      // 合并流式文本引发的布局更新，限制扫描频率
      let timer
      const observer = new MutationObserver(() => {
        if (timer || document.hidden) return
        timer = setTimeout(() => {
          timer = null
          fn()
        }, fields ? 50 : 160)
      })
      observer.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: !!fields,
        attributeFilter: fields || ['data-app-action-sidebar-thread-active', 'aria-label'],
      })
      dispose.push(() => {
        observer.disconnect()
        clearTimeout(timer)
      })
      this.listen(document, 'visibilitychange', fn)
    },
  }
  mountPulse(ctx)
  mountRadar(ctx)
  globalThis.__pulseMounted = true
  globalThis.__pulseDispose = () => {
    for (const f of dispose.reverse()) f()
    for (const id of pending.keys()) globalThis.__pulseReply(id, false)
    globalThis.__pulseMounted = false
  }
}
