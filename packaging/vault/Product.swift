import Foundation
import Security

private func authorizedSession() throws -> LegacySession {
    try autoreleasepool {
        var item: CFTypeRef?
        let status = SecItemCopyMatching(legacyQuery() as CFDictionary,&item)
        return try checkedSession(status,item)
    }
}

// No path, key, ciphertext or plaintext crosses the ABI.
@_cdecl("loft_prepare")
public func prepare() -> Int32 {
    guard Bundle.main.bundleIdentifier == "com.yuzheng.agentloft.studio",
          Bundle.main.object(forInfoDictionaryKey:"CFBundleName") as? String == "Agent Loft",
          let base = FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask).first else { return 0 }
    do {
        let root = base.appendingPathComponent("Agent Loft").path
        try migrate(root, retry:CommandLine.arguments.contains("--retry-loft-credentials"), provider:authorizedSession)
        return 1
    } catch { return 0 }
}
