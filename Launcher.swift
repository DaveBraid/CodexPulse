import AppKit
import Foundation

// 启动失败时在桌面提示，避免静默退出
func alert(_ message: String) {
    let box = NSAlert()
    box.messageText = "Codex Pulse"
    box.informativeText = message
    NSApplication.shared.activate(ignoringOtherApps: true)
    box.runModal()
}
do {
    let url = Bundle.main.resourceURL!.appendingPathComponent("pulse-launcher")
    let paths = try JSONDecoder().decode([String].self, from: Data(contentsOf: url))
    if paths.count != 2 || !paths.allSatisfy({FileManager.default.fileExists(atPath: $0)}) {
        alert("Node 或项目位置发生变化，请在项目中重新执行 npm run install:mac。")
        exit(1)
    }
    // 保留原有会话，不强制接管其他实例
    if !NSRunningApplication.runningApplications(withBundleIdentifier: "com.openai.codex").isEmpty {
        alert("请先用 ⌘Q 完全退出 Codex 或 ChatGPT，再打开 Codex Pulse。")
        exit(0)
    }
    let process = Process()
    process.executableURL = URL(fileURLWithPath: paths[0])
    process.arguments = [paths[1]]
    process.currentDirectoryURL = FileManager.default.homeDirectoryForCurrentUser
    try process.run()
    process.waitUntilExit()
} catch {
    alert(error.localizedDescription)
    exit(1)
}
