// 仅重试启动阶段的异常退出。正常退出和已运行的客户端都交还用户。
export async function supervise(attempt, restore, pause, running) {
  for (let i = 0; i < 2; i++) {
    const failed = await attempt()
    if (!failed) return
    await pause()
    if (running()) return
  }
  await restore()
}

export function startupFailed(code, signal, elapsed) {
  return elapsed < 30000 && (code !== 0 || !!signal) &&
    !['SIGTERM', 'SIGINT', 'SIGHUP'].includes(signal)
}
