import Foundation
import SQLite3

enum Layout { case raw, base64, envelope, profile, vault, cookies, plugins, project, bots, cloud, speech, database }
typealias Convert = (Data) throws -> Data
typealias Object = [String:Any]

func inventory(_ root:String) throws -> [String:Layout] {
    var result = [String:Layout]()
    func add(_ path:String,_ layout:Layout) throws {
        if try meta(path) != nil { result[path] = layout }
    }
    func children(_ path:String) throws -> [String] {
        if try meta(path) == nil { return [] }
        try directory(path)
        return try FileManager.default.contentsOfDirectory(atPath:path).sorted().map { path + "/" + $0 }
    }
    for folder in [root] + (try children(root+"/profiles")).filter({ !(($0 as NSString).lastPathComponent.hasPrefix(".")) }) {
        try directory(folder)
        try add(folder+"/orca-data.json",.profile)
        for i in 0...5 { try add(folder+"/orca-data.json.bak.\(i)",.profile) }
        try add(folder+"/profile-state.db",.database)
        try add(folder+"/account-session.json.enc",.cloud)
        for (sub,layout) in [("browser-passwords",Layout.vault),("browser-session-cookies",.cookies),
                             ("browser-session-cookies/route-partitions",.cookies)] {
            for path in try children(folder+"/"+sub) where path.hasSuffix(".json") { result[path] = layout }
        }
    }
    for name in ["linear-token.enc","bitbucket-credential.enc","mcp-server-set-key.sealed"] {
        try add(root+"/"+name,.raw)
    }
    try add(root+"/openai-speech-token.enc",.speech)
    try add(root+"/project-secret-bindings.json",.project)
    for name in ["deepseek-api-key","openai-compatible-speech-provider","opencode-go-api-key",
                 "zcode-plan-api-key","minimax-session-cookie","minimax-api-key","composio-api-key"] {
        try add(root+"/"+name+".enc",.envelope)
    }
    for sub in ["linear-tokens","jira-tokens","google","google/accounts","telegram","lark",
                "antigravity-chat","antigravity-accounts","plugins-data","bot-tool-credentials"] {
        for path in try children(root+"/"+sub) {
            let name = (path as NSString).lastPathComponent
            if name.hasPrefix(".") { continue }
            switch sub {
            case "plugins-data":
                if let st = try meta(path) {
                    try check(st.st_mode & S_IFMT != S_IFLNK)
                    if st.st_mode & S_IFMT != S_IFDIR { continue }
                    try directory(path)
                    try add(path+"/secrets.json.enc",.plugins)
                }
            case "bot-tool-credentials": if name.hasSuffix(".json") { result[path] = .bots }
            case "antigravity-accounts":
                if name == "vault" { result[path] = .raw }
                if name.hasPrefix("wsl-") { try directory(path); try add(path+"/vault",.raw) }
            case "antigravity-chat": if name == "gemini-api-key.enc" { result[path] = .base64 }
            case "google": if ["client.enc","default-account.enc"].contains(name) { result[path] = .raw }
            case "lark": if name == "apps.enc" { result[path] = .raw }
            case "telegram": if name == "bots.enc" { result[path] = .raw }
            default: if name.hasSuffix(".enc") { result[path] = .raw }
            }
        }
    }
    return result
}

func transform(_ input:Data,_ layout:Layout,_ convert:Convert) throws -> Data {
    if input.isEmpty { return input }
    if layout == .raw || (layout == .speech && input.first != 123) ||
        (layout == .envelope && (input.starts(with:old) || input.starts(with:prefix))) { return try convert(input) }
    func encoded(_ value:String) throws -> String {
        guard let data = Data(base64Encoded:value), data.starts(with:old) || data.starts(with:prefix) else {
            if value.hasPrefix("djEw") || value.hasPrefix("QUxG") { throw VaultError.blocked }
            return value
        }
        return try convert(data).base64EncodedString()
    }
    if layout == .base64 || layout == .envelope {
        guard let text = String(data:input,encoding:.utf8) else { throw VaultError.blocked }
        if layout == .base64 { return Data(try encoded(text).utf8) }
        guard text.hasPrefix("orca-"), let separator = text.range(of:":v1:encrypted:") else { return input }
        return Data((text[..<separator.upperBound] + (try encoded(String(text[separator.upperBound...])))).utf8)
    }
    guard var doc = try JSONSerialization.jsonObject(with:input) as? Object else { throw VaultError.blocked }
    var changed = false
    func change(_ v:String) throws -> String {
        let next = try encoded(v)
        if next != v { changed = true }
        return next
    }
    func fields(_ d:inout Object,_ keys:[String]) throws {
        for k in keys { if let s = d[k] as? String { d[k] = try change(s) } }
    }
    func map(_ name:String) throws {
        if var items = doc[name] as? Object {
            for (k,v) in items {
                guard let value = v as? String else { continue }
                if layout == .bots {
                    if value.hasPrefix("sealed:") { items[k] = "sealed:" + (try change(String(value.dropFirst(7)))) }
                } else { items[k] = try change(value) }
            }
            doc[name] = items
        }
    }
    switch layout {
    case .profile:
        for (domain,keys) in [("settings",["opencodeSessionCookie","httpProxyUrl","opencodeGoApiKey"]),("ui",["browserKagiSessionLink"])] {
            if var d = doc[domain] as? Object { try fields(&d,keys); doc[domain] = d }
        }
        if var rows = doc["sshPtyConsumerRecoveries"] as? [Object] {
            for i in rows.indices { try fields(&rows[i],["ownerLease"]) }
            doc["sshPtyConsumerRecoveries"] = rows
        }
    case .vault: try fields(&doc,["index"]); try map("passwords"); try map("notes")
    case .cookies:
        try fields(&doc,["cookies"])
        if let rows = doc["alternates"] as? [String] { doc["alternates"] = try rows.map(change) }
    case .plugins: try map("ciphertexts")
    case .project: try map("sealedBlobs")
    case .bots: try map("credentials")
    case .cloud: try fields(&doc,["ciphertext"])
    case .speech: try fields(&doc,["encryptedKeyBase64"])
    default: throw VaultError.blocked
    }
    return changed ? try JSONSerialization.data(withJSONObject:doc,options:[.withoutEscapingSlashes,.sortedKeys]) : input
}

// Open only a private copy. Never checkpoint, upgrade or write the user's database during discovery.
func database(_ input:Data, _ wal:Data?, _ scratch:String, _ jsonHashes:[String:String], _ convert:Convert) throws -> Data {
    let path = try stage(scratch+"/db",input)
    defer { for suffix in ["","-wal","-shm","-journal"] { unlink(path+suffix) } }
    if let wal { try create(path+"-wal",wal) }
    var db: OpaquePointer?
    defer { if let db { sqlite3_close(db) } }
    try check(sqlite3_open_v2(path,&db,SQLITE_OPEN_READWRITE|SQLITE_OPEN_NOFOLLOW,nil) == SQLITE_OK)
    func sql(_ query:String) throws { try check(sqlite3_exec(db,query,nil,nil,nil) == SQLITE_OK) }
    try sql("PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; BEGIN IMMEDIATE")
    var stmt: OpaquePointer?
    let domains = "('settings','ui','sshPtyConsumerRecoveries')"
    try check(sqlite3_prepare_v2(db,"SELECT domain,payload,content_hash FROM profile_state_documents WHERE domain IN "+domains,-1,&stmt,nil) == SQLITE_OK)
    defer { if let stmt { sqlite3_finalize(stmt) } }
    var changed = false
    while true {
        let rc = sqlite3_step(stmt)
        if rc == SQLITE_DONE { break }
        try check(rc == SQLITE_ROW)
        func column(_ i:Int32) throws -> String {
            guard let ptr = sqlite3_column_text(stmt,i) else { throw VaultError.blocked }
            return String(cString:ptr)
        }
        let domain = try column(0), payload = try column(1)
        try check(try hash(Data(payload.utf8)) == column(2))
        let wrapped = Data("{\"\(domain)\":\(payload)}".utf8)
        let next = try transform(wrapped,.profile,convert)
        if next != wrapped {
            let value = String(decoding:next.dropFirst(domain.utf8.count+4).dropLast(),as:UTF8.self)
            let escaped = value.replacingOccurrences(of:"'",with:"''")
            try sql("UPDATE profile_state_documents SET payload='\(escaped)',content_hash='\(hash(Data(value.utf8)))' WHERE domain='\(domain)'")
            changed = true
        }
    }
    sqlite3_finalize(stmt); stmt = nil
    for (before,after) in jsonHashes {
        try sql("UPDATE profile_state_meta SET value=replace(value,'\(before)','\(after)') WHERE key='legacy_json_acceptance' AND instr(value,'\(before)')>0")
        if sqlite3_changes(db)>0 { changed = true }
    }
    try sql("COMMIT; PRAGMA wal_checkpoint(TRUNCATE)")
    try check(sqlite3_close(db) == SQLITE_OK)
    db = nil
    return changed ? try readFile(path) : input
}
