import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { prepareLauncher } from '../build.mjs'

test('新进程自行承担权限，双向私有管道和参数保持可用', { skip: process.platform !== 'darwin' }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-check-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const target = path.join(dir, 'Mock App')
  execFileSync('/usr/bin/xcrun', ['clang', '-x', 'c', '-', '-o', target], {
    input: `
      #include <unistd.h>
      #include <string.h>
      #include <stdio.h>
      extern pid_t responsibility_get_pid_responsible_for_pid(pid_t);
      int main(int argc, char **argv) {
        char c;
        if (argc != 3 || strcmp(argv[1], "--remote-debugging-pipe") || strcmp(argv[2], "test")) return 1;
        if (read(3, &c, 1) != 1 || c != 'x') return 2;
        dprintf(4, "%d", responsibility_get_pid_responsible_for_pid(getpid()));
        return 0;
      }`,
  })
  const child = spawn(prepareLauncher(), [target, '--remote-debugging-pipe', 'test'], {
    stdio: ['ignore', 'ignore', 'inherit', 'pipe', 'pipe'],
    timeout: 5000,
  })
  let result = ''
  child.stdio[4].on('data', (chunk) => { result += chunk })
  child.stdio[3].end('x')
  const status = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', resolve)
  })
  assert.equal(status, 0)
  assert.equal(Number(result), child.pid)
})
