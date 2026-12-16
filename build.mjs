import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

// 三种入口共用同一份本机编译的启动程序，源码更新后自动重建。
export function prepareLauncher() {
  const source = fileURLToPath(new URL('./PulseExec.c', import.meta.url))
  const dir = path.join(path.dirname(source), '.build')
  const hash = createHash('sha256').update(fs.readFileSync(source)).digest('hex')
  const binary = path.join(dir, 'PulseExec-' + process.arch + '-' + hash)
  if (!fs.existsSync(binary)) {
    fs.mkdirSync(dir, { recursive: true })
    const tmp = fs.mkdtempSync(path.join(dir, 'compile-'))
    try {
      const out = path.join(tmp, 'PulseExec')
      execFileSync('/usr/bin/xcrun', ['clang', '-O2', '-Wall', source, '-o', out], { stdio: 'inherit' })
      fs.renameSync(out, binary)
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  }
  return binary
}
