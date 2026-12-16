import { prepareLauncher } from './build.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { executable } from './pulse.mjs'
if (process.platform !== 'darwin') throw Error('macOS only')
const app = path.join(os.homedir(), 'Applications', 'Codex Pulse.app')
const contents = path.join(app, 'Contents')
const bin = path.join(contents, 'MacOS')
const marker = path.join(contents, 'Resources', 'pulse-launcher')
if (fs.existsSync(app) && !fs.existsSync(marker)) throw Error('An unrelated app exists at ' + app)
executable()
prepareLauncher()
fs.mkdirSync(bin, { recursive: true })
fs.mkdirSync(path.dirname(marker), { recursive: true })
// 记录本机 Node 和项目的位置，避免依赖 Finder 的 PATH
fs.writeFileSync(
  marker,
  JSON.stringify([process.execPath, fileURLToPath(new URL('./pulse.mjs', import.meta.url))]),
)
fs.writeFileSync(
  path.join(contents, 'Info.plist'),
  `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>CodexPulse</string>
<key>CFBundleIdentifier</key><string>io.github.davebraid.codexpulse</string>
<key>CFBundleName</key><string>Codex Pulse</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.1.1</string>
<key>LSUIElement</key><true/>
</dict></plist>`,
)
execFileSync(
  '/usr/bin/xcrun',
  ['swiftc', fileURLToPath(new URL('./Launcher.swift', import.meta.url)), '-o', path.join(bin, 'CodexPulse')],
  { stdio: 'inherit' },
)
execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app])
console.log(app)
