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
var lastAttempt = Date.distantPast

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

// 启动失败时恢复普通客户端，短时间内不再尝试接管。
func reopen() {
    lastAttempt = Date()
    let child = Process()
    child.executableURL = URL(fileURLWithPath: args[2])
    child.arguments = [args[3]]
    child.currentDirectoryURL = FileManager.default.homeDirectoryForCurrentUser
    do {
        try child.run()
        pulse = child
    } catch {
        let app = URL(fileURLWithPath: target).deletingLastPathComponent()
            .deletingLastPathComponent().deletingLastPathComponent()
        workspace.openApplication(at: app, configuration: .init())
    }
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
          pending == nil, pulse?.isRunning != true, Date().timeIntervalSince(lastAttempt) > 5,
          !NSEvent.modifierFlags.contains(.shift),
          FileManager.default.isExecutableFile(atPath: args[2]),
          FileManager.default.isReadableFile(atPath: args[3]),
          plainLaunch(app.processIdentifier) else { return }
    let pid = app.processIdentifier
    pending = pid
    // 尊重客户端的退出确认，超时后不强制退出，也不延迟重启。
    if !app.terminate() { pending = nil; return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 12) {
        if pending == pid { pending = nil }
    }
}
let onExit = center.addObserver(forName: NSWorkspace.didTerminateApplicationNotification,
                                object: nil, queue: .main) { event in
    guard let pid = pending, appFrom(event)?.processIdentifier == pid else { return }
    pending = nil
    reopen()
}
RunLoop.main.run()
