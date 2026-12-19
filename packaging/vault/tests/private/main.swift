import Foundation
import Security
import CommonCrypto
import CryptoKit

@_silgen_name("fixtureAdd")
func add(_ kc:SecKeychain, _ svc:UnsafePointer<CChar>,_ acct:UnsafePointer<CChar>,_ data:UnsafeRawPointer,_ length:UInt32) -> OSStatus
func random() -> Data { SymmetricKey(size:.bits256).withUnsafeBytes { Data($0) }.base64EncodedData() }
func success(_ s:OSStatus, _ line:Int = #line) throws {
    if s != errSecSuccess { print("OSStatus",s,"line",line); throw VaultError.blocked }
}
func verifyCase(_ ok:Bool, _ line:Int = #line) throws { if !ok { print("failed check",line); throw VaultError.blocked } }
func test() throws {
    try success(SecKeychainSetUserInteractionAllowed(false))
    var allowed = DarwinBoolean(true)
    try success(SecKeychainGetUserInteractionAllowed(&allowed))
    try verifyCase(!allowed.boolValue)
    let env = ProcessInfo.processInfo.environment
    guard let base = env["TMPDIR"], base.hasPrefix("/private/tmp/loft-private."), base == env["HOME"],
          base == env["CFFIXED_USER_HOME"], !base.contains("/login.keychain"),
          let resolved = realpath(base,nil), String(cString:resolved) == base else { print("unsafe root"); throw VaultError.blocked }
    free(resolved)
    try directory(base,secure:true)
    let name = base+"/"+UUID().uuidString+".keychain"
    try verifyCase(try meta(name) == nil)
    var ref: SecKeychain?
    let password = random()
    try success(password.withUnsafeBytes { SecKeychainCreate(name,UInt32($0.count),$0.baseAddress,false,nil,&ref) })
    guard let kc = ref else { throw VaultError.blocked }
    func validate() throws {
        var path = [CChar](repeating:0,count:4096)
        var size = UInt32(path.count)
        try success(SecKeychainGetPath(kc,&size,&path))
        let actual = String(cString:path)
        try verifyCase(actual == name || actual == name+"-db")
        try success(SecKeychainGetUserInteractionAllowed(&allowed))
        try verifyCase(!allowed.boolValue)
    }
    func insert(_ acct:String, _ bytes:Data) throws {
        try validate()
        try success(bytes.withUnsafeBytes { add(kc,service,acct,$0.baseAddress!,UInt32($0.count)) })
    }
    func query(_ acct:String = account, attributes:Bool = false) throws -> (OSStatus,CFTypeRef?) {
        try validate()
        var q = legacyQuery()
        q[kSecAttrAccount] = acct
        q[kSecMatchSearchList] = [kc]
        q[kSecUseKeychain] = kc
        q[kSecUseDataProtectionKeychain] = false
        q[kSecAttrSynchronizable] = false
        q[kSecUseAuthenticationUI] = kSecUseAuthenticationUIFail
        if attributes { q.removeValue(forKey:kSecReturnData) }
        var out: CFTypeRef?
        let rc = SecItemCopyMatching(q as CFDictionary,&out)
        return (rc,out)
    }
    var calls = 0
    func lookup() throws -> LegacySession {
        calls += 1
        let (rc,out) = try query()
        print("scoped lookup",calls,"status",rc)
        if calls == 3 { try verifyCase(rc == errSecAuthFailed || rc == errSecInteractionNotAllowed) }
        return try checkedSession(rc,out)
    }
    let root = base+"/userData"
    try FileManager.default.createDirectory(atPath:root,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
    let source = random(), value = random(), other = random()
    // Construct Chromium's macOS envelope independently, with an ephemeral random fixture.
    var derived = [UInt8](repeating:0,count:16)
    let code = source.withUnsafeBytes { bytes in
        CCKeyDerivationPBKDF(2,bytes.bindMemory(to:CChar.self).baseAddress,bytes.count,Array("saltysalt".utf8),9,1,1003,&derived,16)
    }
    try verifyCase(code == 0)
    var output = [UInt8](repeating:0,count:128), n = 0
    let status = value.withUnsafeBytes { buf in
        CCCrypt(0,0,1,derived,16,[UInt8](repeating:32,count:16),buf.baseAddress,buf.count,&output,128,&n)
    }
    try verifyCase(status == 0)
    let legacy = Data("v10".utf8) + Data(output.prefix(n))
    let paths = [root+"/linear-token.enc",root+"/bitbucket-credential.enc"]
    for path in paths { try create(path,legacy) }
    func failure(_ retry:Bool, _ expected:Int) throws {
        var failed = false
        do { try migrate(root,retry:retry,provider:lookup) } catch { failed = true }
        try verifyCase(failed && calls == expected)
        for path in paths { try verifyCase(try readFile(path) == legacy) }
    }
    try failure(false,1)
    try verifyCase(try query().0 == errSecItemNotFound)
    try insert("Agent Loft",other)
    try failure(true,2)
    try verifyCase(try query().0 == errSecItemNotFound)
    try verifyCase(try (query("Agent Loft").1 as? NSDictionary)?[kSecValueData] as? Data == other)
    print("PASS missing and wrong account remain absent")
    try insert(account,source)
    let before = try query(account,attributes:true).1 as? NSDictionary
    try verifyCase(before != nil)
    try success(SecKeychainLock(kc))
    try failure(true,3)
    try failure(false,3)
    try success(password.withUnsafeBytes { SecKeychainUnlock(kc,UInt32($0.count),$0.baseAddress,true) })
    try migrate(root,retry:true,provider:lookup)
    try verifyCase(calls == 4)
    try migrate(root,retry:false,provider:lookup)
    try verifyCase(calls == 4)
    let key = try LocalKey(root+"/.loft-vault/key",existing:true)
    for path in paths { try verifyCase(try key.openValue(readFile(path)) == value) }
    try verifyCase(try query(account,attributes:true).1 as? NSDictionary == before)
    try verifyCase(try (query().1 as? NSDictionary)?[kSecValueData] as? Data == source)
    try verifyCase(try (query("Agent Loft").1 as? NSDictionary)?[kSecValueData] as? Data == other)
    try validate()
    try success(SecKeychainLock(kc))
    print("PASS locked, no automatic retry, explicit retry, one query per batch, zero on restart, unchanged attributes and contents")
}
do { try test() } catch { print("FAIL isolated fixture"); exit(1) }
