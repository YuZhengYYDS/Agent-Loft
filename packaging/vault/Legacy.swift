import Foundation
import CommonCrypto

let service = "Agent Loft Safe Storage"
let account = "Agent Loft Key"
func matches(_ s: String, _ a: String) -> Bool { s.utf8.elementsEqual(service.utf8) && a.utf8.elementsEqual(account.utf8) }

// Chromium 156 macOS v10. CBC has no authenticator. Reject invalid padding and invalid text.
final class LegacySession {
    private var derived = Data(count:16)
    init(_ password: inout Data) throws {
        defer { password.resetBytes(in:0..<password.count) }
        try check(!password.isEmpty)
        let result = derived.withUnsafeMutableBytes { out in
            password.withUnsafeBytes { input in
                "saltysalt".utf8CString.withUnsafeBytes { salt in
                    CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2),input.bindMemory(to:CChar.self).baseAddress,input.count,
                         salt.bindMemory(to:UInt8.self).baseAddress,9,CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA1),1003,
                         out.bindMemory(to:UInt8.self).baseAddress,16)
                }
            }
        }
        try check(result == kCCSuccess)
    }
    deinit { derived.resetBytes(in:0..<derived.count) }
    func convert(_ data: Data, using local: LocalKey) throws -> Data {
        try check(data.starts(with:old) && data.count > 3 && data.count % 16 == 3)
        var output = Data(count:data.count)
        defer { output.resetBytes(in:0..<output.count) }
        var count = 0
        let code = output.withUnsafeMutableBytes { dest in
            derived.withUnsafeBytes { key in
                data.dropFirst(3).withUnsafeBytes { source in
                    Data(repeating:32,count:16).withUnsafeBytes { iv in
                        CCCrypt(CCOperation(kCCDecrypt),CCAlgorithm(kCCAlgorithmAES),CCOptions(kCCOptionPKCS7Padding),
                            key.baseAddress,16,iv.baseAddress,source.baseAddress,source.count,dest.baseAddress,dest.count,&count)
                    }
                }
            }
        }
        try check(code == kCCSuccess && count > 0 && String(data:output.prefix(count),encoding:.utf8) != nil)
        let sealed = try local.seal(output.prefix(count))
        try check(try local.openValue(sealed) == output.prefix(count))
        return sealed
    }
}
