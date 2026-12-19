import Foundation
import CryptoKit
import CommonCrypto
import SQLite3
import Darwin

func fixture() -> Data { SymmetricKey(size:.bits256).withUnsafeBytes { Data($0) } }
let fm = FileManager.default
let child = CommandLine.arguments.contains("--interrupt")
let temp = URL(fileURLWithPath:ProcessInfo.processInfo.environment["TMPDIR"]!)
let root = temp.appendingPathComponent(child ? "interrupt" : UUID().uuidString).path
func folder(_ path:String) throws { try fm.createDirectory(atPath:path,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700]) }
func denied(_ body:()throws->Void) throws {
    do { try body() } catch { return }
    throw VaultError.blocked
}
func run() throws {
    try folder(root)
    defer { try? fm.removeItem(atPath:root) }
    try check(matches("Agent Loft Safe Storage","Agent Loft Key"))
    try check(!matches(service,"Agent Loft") && !matches(service,"agent loft key") && !matches("Other",account))
    let source = fixture().base64EncodedData()
    let value = fixture().base64EncodedData()
    var calls = 0
    func provider() throws -> LegacySession {
        calls += 1
        var copy = source
        let session = try LegacySession(&copy)
        try check(copy.allSatisfy { $0 == 0 })
        return session
    }
    try migrate(root,retry:false,provider:provider)
    let file = root+"/.loft-vault/key"
    let key = try LocalKey(file,existing:true)
    let a = try key.seal(value), b = try key.seal(value)
    try check(a != b && calls == 0)
    for i in [0,3,5,18,a.count-1] {
        var bad = a; bad[i] ^= 1
        try denied { _ = try key.openValue(bad) }
    }
    let token = root+"/linear-token.enc"
    try create(token,a)
    if !child {
        try create(root+"/proof", Data(hash(value).utf8))
        let interop = Process()
        interop.executableURL = URL(fileURLWithPath:"/usr/bin/env")
        interop.arguments = ["node","--experimental-strip-types","tests/interop.mjs"]
        interop.environment = ProcessInfo.processInfo.environment.merging(["TMPDIR":root]) { _, new in new }
        try interop.run()
        interop.waitUntilExit()
        try check(interop.terminationStatus == 0)
        try check(try key.openValue(readFile(root+"/node-value")).count == 60)
        print("PASS Swift and Node GCM interoperability")
    }
    let originalKey = try readFile(file)
    try check(chmod(file,0o644) == 0)
    try denied { try migrate(root,retry:false,provider:provider) }
    try check(chmod(file,0o600) == 0)
    try check(link(file,file+".link")==0)
    try denied { try migrate(root,retry:false,provider:provider) }
    unlink(file+".link")
    unlink(file)
    try denied { try migrate(root,retry:false,provider:provider) }
    try check(symlink(token,file)==0)
    try denied { try migrate(root,retry:false,provider:provider) }
    unlink(file)
    try create(file,fixture()+fixture())
    try denied { try migrate(root,retry:false,provider:provider) }
    unlink(file)
    try create(file,originalKey)
    try check(calls == 0)
    print("PASS new install, account scope, permissions, links, loss, corruption, nonce and GCM integrity")
    // Construct Chromium's macOS envelope independently, with an ephemeral random fixture.
    var derived = [UInt8](repeating:0,count:16)
    let code = source.withUnsafeBytes { bytes in
        CCKeyDerivationPBKDF(2,bytes.bindMemory(to:CChar.self).baseAddress,bytes.count,Array("saltysalt".utf8),9,1,1003,&derived,16)
    }
    try check(code == 0)
    var output = [UInt8](repeating:0,count:128), n = 0
    let status = value.withUnsafeBytes { buf in
        CCCrypt(0,0,1,derived,16,[UInt8](repeating:32,count:16),buf.baseAddress,buf.count,&output,128,&n)
    }
    try check(status == 0)
    let legacy = Data("v10".utf8) + Data(output.prefix(n))
    let text = legacy.base64EncodedString()
    let profile = root+"/profiles/one"
    try folder(profile)
    try folder(root+"/profiles/two/browser-session-cookies/route-partitions")
    try folder(root+"/plugins-data/example")
    try folder(root+"/google/accounts")
    let raw = root+"/google/accounts/a.enc"
    try create(raw,legacy)
    let json = profile+"/orca-data.json"
    try create(json,JSONSerialization.data(withJSONObject:["settings":["httpProxyUrl":text]]))
    try create(root+"/profiles/two/browser-session-cookies/route-partitions/a.json",JSONSerialization.data(withJSONObject:["cookies":text,"alternates":[text]]))
    try create(root+"/plugins-data/example/secrets.json.enc",JSONSerialization.data(withJSONObject:["ciphertexts":["id":text]]))
    try folder(root+"/profiles/two/browser-passwords")
    try create(root+"/profiles/two/browser-passwords/b.json",JSONSerialization.data(withJSONObject:["index":text,"passwords":["a":text],"notes":["b":text]]))
    try create(root+"/project-secret-bindings.json",JSONSerialization.data(withJSONObject:["sealedBlobs":["a":text]]))
    try create(root+"/minimax-api-key.enc",Data(("orca-minimax-api-key:v1:encrypted:"+text).utf8))
    try folder(root+"/bot-tool-credentials")
    try create(root+"/bot-tool-credentials/a.json",JSONSerialization.data(withJSONObject:["credentials":["one":"sealed:"+text]]))
    let dbFile = profile+"/profile-state.db"
    var db: OpaquePointer?
    try check(sqlite3_open(dbFile,&db) == SQLITE_OK)
    let payload = "{\"opencodeSessionCookie\":\"\(text)\"}"
    let query = "CREATE TABLE profile_state_documents(domain TEXT PRIMARY KEY,payload TEXT,content_hash TEXT); CREATE TABLE profile_state_meta(key TEXT,value TEXT); INSERT INTO profile_state_documents VALUES('settings','\(payload)','\(hash(Data(payload.utf8)))');"
    try check(sqlite3_exec(db,query,nil,nil,nil) == SQLITE_OK)
    sqlite3_close(db)
    let all = try inventory(root).mapValues { _ in Data() }.keys
    let snapshots = try Dictionary(uniqueKeysWithValues:all.map { ($0,try readFile($0)) })
    func intact() throws { for (p,d) in snapshots { try check(try readFile(p)==d) } }
    if child {
        try migrate(root,retry:false,provider:provider) { phase in
            if phase == "published" { _exit(71) }
        }
        throw VaultError.blocked
    }
    let process = Process()
    process.executableURL = URL(fileURLWithPath:CommandLine.arguments[0]).standardizedFileURL
    process.arguments = ["--interrupt"]
    process.environment = ProcessInfo.processInfo.environment.merging(["TMPDIR":root]) { _, new in new }
    try process.run()
    process.waitUntilExit()
    try check(process.terminationStatus == 71)
    let interrupted = root+"/interrupt"
    try denied { try migrate(interrupted,retry:false,provider:provider) }
    try check(calls == 0)
    try check(try meta(interrupted+"/.loft-vault/transaction") == nil)
    let restored = try readFile(interrupted+"/google/accounts/a.enc")
    try check(restored.starts(with:old))
    try check(try readFile(interrupted+"/google/accounts/a.enc.loft-original-"+hash(restored)) == restored)
    print("PASS process interruption, journal recovery and no automatic retry")
    try denied { try migrate(root,retry:false,provider:{ calls += 1; throw VaultError.blocked }) }
    try check(calls == 1)
    try intact()
    try denied { try migrate(root,retry:false,provider:provider) }
    try check(calls == 1)
    try denied { try migrate(root,retry:true,provider:provider) { if $0 == "readback" { throw VaultError.blocked } } }
    try check(calls == 2)
    try intact()
    try denied { try migrate(root,retry:true,provider:provider) { if $0 == "published" { throw VaultError.blocked } } }
    try intact()
    try check(calls == 3)
    print("PASS backup, refusal, retry suppression, readback fault and partial commit rollback")
    try migrate(root,retry:true,provider:provider) { phase in
        if phase == "backed-up" {
            try denied { try migrate(root,retry:true,provider:provider) }
        }
    }
    try check(try key.openValue(readFile(raw)) == value)
    try check(try readFile(raw+".loft-original-"+hash(legacy)) == legacy)
    try migrate(root,retry:false,provider:provider)
    try check(calls == 4)
    for (path,bytes) in snapshots where path != token {
        try check(try readFile(path) != bytes)
        try check(try readFile(path+".loft-original-"+hash(bytes)) == bytes)
    }
    let obsolete = profile+"/orca-data.json.bak.1"
    let malformed = fixture()
    try create(obsolete,malformed)
    try migrate(root,retry:false,provider:provider)
    try check(calls == 4)
    try check(try readFile(obsolete) == malformed)
    print("PASS active profile with corrupt backup preserved")
    try legacy.write(to:URL(fileURLWithPath:raw))
    try denied { try migrate(root,retry:false,provider:provider) }
    try check(calls == 4)
    try migrate(root,retry:true,provider:provider)
    try check(try key.openValue(readFile(raw)) == value)
    try check(calls == 5)
    print("PASS restored backup requires explicit retry")
    var broken = legacy
    broken[broken.count-17] ^= 1
    try broken.write(to:URL(fileURLWithPath:raw))
    try denied { try migrate(root,retry:true,provider:provider) }
    try check(calls == 6)
    try check(try readFile(raw) == broken)
    let original = raw+".loft-original-"+hash(broken)
    try fixture().write(to:URL(fileURLWithPath:original))
    try denied { try migrate(root,retry:true,provider:provider) }
    try check(calls == 6)
    try check(try readFile(raw) == broken)
    print("PASS invalid old padding, corrupt backup refused before query")
    print("PASS v10, profile JSON and SQLite, plugins, sessions, accounts, concurrency, relaunch zero calls")
}
do { try run() } catch { print("FAIL native vault tests", (error as NSError).domain, (error as NSError).code); exit(1) }
