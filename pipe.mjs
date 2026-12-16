import { StringDecoder } from 'node:string_decoder'
import { EventEmitter } from 'node:events'
// Chrome 调试管道按零字节分帧，单个 UTF-8 字符可能跨越多个数据块
export class Pipe extends EventEmitter {
  constructor(proc) {
    super()
    this.input = proc.stdio[3]
    this.seq = 0
    this.pending = new Map()
    const decoder = new StringDecoder()
    let buf = ''
    proc.stdio[4].on('data', (chunk) => {
      buf += decoder.write(chunk)
      let i
      while ((i = buf.indexOf('\0')) !== -1) {
        const frame = buf.slice(0, i)
        buf = buf.slice(i + 1)
        if (!frame) continue
        const m = JSON.parse(frame)
        if (!m.id) {
          this.emit('event', m)
          continue
        }
        const cb = this.pending.get(m.id)
        if (cb) {
          this.pending.delete(m.id)
          cb(m)
        }
      }
    })
    const stop = () => {
      if (this.closed) return
      this.closed = true
      for (const cb of this.pending.values()) cb({ error: { message: 'Pipe closed' } })
      this.pending.clear()
      this.emit('closed')
    }
    this.input.on('error', stop)
    proc.stdio[4].on('error', stop)
    proc.stdio[4].on('close', stop)
    proc.once('exit', stop)
  }
  call(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      if (this.closed) return reject(new Error('Pipe closed'))
      const id = ++this.seq
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(method + ' timeout'))
      }, 10000)
      this.pending.set(id, (m) => {
        clearTimeout(timer)
        if (m.error) reject(new Error(m.error.message))
        else resolve(m.result)
      })
      this.input.write(JSON.stringify({ id, method, params, sessionId }) + '\0')
    })
  }
}
