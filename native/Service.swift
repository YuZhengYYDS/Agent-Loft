import Foundation

struct LocalService {
    let url: URL

    struct Failure: LocalizedError {
        let errorDescription: String?
        init(_ message: String) { errorDescription = message }
    }

    init(address: String, port: String) throws {
        guard let number = Int(port), (1...65535).contains(number),
              address == "http://127.0.0.1:\(number)/", let url = URL(string: address) else {
            throw Failure("启动器没有返回本机地址。请检查 RELAY_PORT 和 launch.py。")
        }
        self.url = url
    }

    static func start(in directory: URL) throws -> LocalService {
        let script = directory.appendingPathComponent("launch.py")
        guard FileManager.default.isReadableFile(atPath: script.path) else {
            throw Failure("未找到本机服务，请重新构建应用。")
        }

        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        process.arguments = ["-B", "-E", "-s", script.path, "--no-open"]
        process.currentDirectoryURL = directory
        process.standardInput = FileHandle.nullDevice
        let output = Pipe()
        process.standardOutput = output
        process.standardError = output
        try process.run()
        let bytes = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        let text = String(decoding: bytes, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
        guard process.terminationStatus == 0 else {
            throw Failure(text.isEmpty ? "无法启动本机服务。请检查 Python 3 是否可用。" : String(text.suffix(320)))
        }
        return try LocalService(address: text, port: ProcessInfo.processInfo.environment["RELAY_PORT"] ?? "47831")
    }

    func isPage(_ candidate: URL?) -> Bool {
        guard let candidate else { return false }
        return candidate.scheme == "http" && candidate.host == "127.0.0.1" && candidate.port == url.port
            && candidate.user == nil && candidate.password == nil && ["/", "/index.html"].contains(candidate.path)
    }

    func isExport(_ candidate: URL?) -> Bool {
        candidate?.absoluteString.hasPrefix("blob:" + url.absoluteString) == true
    }

    static func exportName(_ proposed: String) -> String {
        if proposed.range(of: #"\AAgent-Loft-[a-zA-Z0-9_-]{1,64}\.md\z"#, options: .regularExpression) != nil {
            return proposed
        }
        return "Agent-Loft.md"
    }
}
