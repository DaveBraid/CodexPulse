import AppKit
import Foundation

// 参数来自用户级启动项，固定为目标程序、Node 和 Pulse 入口。
let args = CommandLine.arguments
guard args.count == 4 else { exit(64) }
let target = args[1]
let workspace = NSWorkspace.shared
let startedAt = Date()
var pending: pid_t?
var pulse: Process?
var restoring = false
var earlyExits = 0

// 只接管没有额外参数的普通启动。调试、更新、测试实例都原样保留。
func plainLaunch(_ pid: pid_t) -> Bool {
    let query = Process()
    query.executableURL = URL(fileURLWithPath: "/bin/ps")
    query.arguments = ["-ww", "-p", String(pid), "-o", "command="]
    let pipe = Pipe()
    query.standardOutput = pipe
    do { try query.run() } catch { return false }
    let data = pipe.fileHandleForReading.readDataToEndOfFile()
    query.waitUntilExit()
    return query.terminationStatus == 0 &&
        String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines) == target
}

// 纯净启动期间忽略自己的启动通知，直到系统返回实例或报告失败。
var cleanPID: pid_t?
func restore() {
    guard !restoring, !workspace.runningApplications.contains(where: { $0.executableURL?.path == target }) else { return }
    restoring = true
    let app = URL(fileURLWithPath: target).deletingLastPathComponent()
        .deletingLastPathComponent().deletingLastPathComponent()
    workspace.openApplication(at: app, configuration: .init()) { instance, _ in
        DispatchQueue.main.async {
            cleanPID = instance?.processIdentifier
            restoring = false
        }
    }
}

func reopen() {
    let child = Process()
    child.executableURL = URL(fileURLWithPath: args[2])
    child.arguments = [args[3], "--managed"]
    child.currentDirectoryURL = FileManager.default.homeDirectoryForCurrentUser
    child.terminationHandler = { finished in
        DispatchQueue.main.async {
            guard pulse === finished else { return }
            pulse = nil
            // 76 表示未挂载就正常退出，尊重退出意图，下一次由用户主动打开。
            if finished.terminationReason == .exit && finished.terminationStatus == 76 {
                earlyExits += 1
                return
            }
            earlyExits = 0
            // 包括两次启动失败、Node 无法加载脚本等异常。
            if finished.terminationReason == .exit && finished.terminationStatus != 0 { restore() }
        }
    }
    do {
        try child.run()
        pulse = child
    } catch { restore() }
}

func appFrom(_ event: Notification) -> NSRunningApplication? {
    event.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication
}

// 仅响应启动以后的事件，避免安装或登录时关闭已经打开的会话。
let center = workspace.notificationCenter
let onStart = center.addObserver(forName: NSWorkspace.didLaunchApplicationNotification,
                                 object: nil, queue: .main) { event in
    guard let app = appFrom(event), app.executableURL?.path == target,
          let date = app.launchDate, date >= startedAt, Date().timeIntervalSince(date) < 12,
          pending == nil, !restoring, app.processIdentifier != cleanPID,
          !NSEvent.modifierFlags.contains(.shift),
          FileManager.default.isExecutableFile(atPath: args[2]),
          FileManager.default.isReadableFile(atPath: args[3]),
          plainLaunch(app.processIdentifier) else { return }
    // 更新重启时旧的 Node 可能还没退出，短暂等待，只核对刚启动的实例。
    takeOver(app, retries: 8)
}
func takeOver(_ app: NSRunningApplication, retries: Int) {
    let pid = app.processIdentifier
    guard !app.isTerminated, !restoring, pid != cleanPID, pending == nil else { return }
    if pulse?.isRunning == true {
        if retries > 0 {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { takeOver(app, retries: retries - 1) }
        }
        return
    }
    if earlyExits >= 2 {
        earlyExits = 0
        cleanPID = pid
        return
    }
    pending = pid
    // 尊重客户端的退出确认，超时后不强制退出，也不延迟重启。
    if !app.terminate() { pending = nil; return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 12) {
        if pending == pid { pending = nil }
    }
}
let onExit = center.addObserver(forName: NSWorkspace.didTerminateApplicationNotification,
                                object: nil, queue: .main) { event in
    guard let pid = appFrom(event)?.processIdentifier else { return }
    if cleanPID == pid { cleanPID = nil }
    guard pending == pid else { return }
    pending = nil
    reopen()
}
RunLoop.main.run()
