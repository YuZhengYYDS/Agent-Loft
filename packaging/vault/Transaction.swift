import Foundation
import Darwin

private struct Entry: Codable {
    let path:String
    let before:String
    let after:String
    var backup:String { path + ".loft-original-" + before }
}
private func restore(_ journal:String, allowed:Set<String>) throws {
    let entries = try JSONDecoder().decode([Entry].self,from:readFile(journal,secure:true))
    for e in entries.reversed() {
        try check(allowed.contains(e.path) && e.before.count == 64 && e.before.allSatisfy(\.isHexDigit))
        let current = hash(try readFile(e.path))
        if current == e.before { continue }
        try check(current == e.after)
        let saved = try readFile(e.backup,secure:true)
        try check(hash(saved) == e.before)
        let tmp = try stage(e.path,saved)
        try check(rename(tmp,e.path) == 0)
        try syncParent(e.path)
    }
    try check(unlink(journal) == 0)
    try syncParent(journal)
}

func migrate(_ root:String, retry:Bool, provider:() throws -> LegacySession,
             checkpoint:(String)throws->Void = { _ in }) throws {
    try directory(root)
    let folder = root+"/.loft-vault", path = folder+"/key", pending = folder+"/pending", journal = folder+"/transaction"
    let fresh = mkdir(folder,0o700) == 0
    try directory(folder,secure:true)
    let lock = open(folder,O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC)
    try check(lock >= 0)
    defer { close(lock) }
    try check(flock(lock,LOCK_EX|LOCK_NB) == 0)
    let stores = try inventory(root)
    var allowed = Set(stores.keys)
    for (p,k) in stores where k == .database {
        for suffix in ["-wal","-shm"] { allowed.insert(p+suffix) }
        try check(try meta(p+"-journal") == nil)
    }
    if try meta(journal) != nil { try restore(journal,allowed:allowed) }
    let hadKey = try meta(path) != nil
    var local = hadKey ? try LocalKey(path,existing:true) : nil
    let marker = root+"/.loft-vault-initialized"
    if !hadKey { try check(try meta(marker) == nil) }
    var legacy = Set<String>(), snapshots = [String:Data]()
    func load(_ p:String) throws -> Data {
        if let bytes = snapshots[p] { return bytes }
        let bytes = try readFile(p)
        snapshots[p] = bytes
        return bytes
    }
    for p in stores.keys.sorted() {
        // The legacy backup ring is dormant while the primary store exists.
        // Never rewrite these artifacts or let a stale backup trigger authorization.
        // On restore the next preflight checks the newly active data.
        if p.contains("/orca-data.json.bak.") {
            let parent = (p as NSString).deletingLastPathComponent
            if stores[parent+"/profile-state.db"] != nil { continue }
            if stores[parent+"/orca-data.json"] != nil,
               let bytes = try? load(parent+"/orca-data.json"),
               (try? JSONSerialization.jsonObject(with:bytes)) is Object { continue }
        }
        let layout = stores[p]!
        let bytes = try load(p)
        func inspect(_ data:Data) throws -> Data {
            if data.starts(with:prefix) {
                guard let local else { throw VaultError.blocked }
                _ = try local.openValue(data)
            } else if data.starts(with:old) {
                try check(data.count >= 19 && data.count % 16 == 3)
                legacy.insert(p)
            } else if data.first == prefix.first && data.dropFirst().first == 76 { throw VaultError.blocked }
            return data
        }
        if layout == .database {
            for suffix in ["-wal","-shm"] where try meta(p+suffix) != nil { _ = try load(p+suffix) }
            _ = try database(bytes,snapshots[p+"-wal"],folder,[:],inspect)
        } else { _ = try transform(bytes,layout,inspect) }
    }
    if !hadKey {
        try check(fresh || (try meta(pending)) == nil)
        local = try LocalKey(path,existing:false)
    }
    guard let local else { throw VaultError.blocked }
    if try meta(marker) == nil { try create(marker,Data()) }
    if legacy.isEmpty { return }
    let completed = folder+"/migrated"
    if try meta(completed) != nil { try check(retry) }
    let attempted = try meta(pending) != nil
    try check(!attempted || retry)
    if !attempted { try create(pending,Data()) }
    for p in legacy where p.hasSuffix("/orca-data.json") {
        let db = (p as NSString).deletingLastPathComponent+"/profile-state.db"
        if stores[db] != nil { legacy.insert(db) }
    }
    for p in legacy where stores[p] == .database {
        for suffix in ["-wal","-shm"] where snapshots[p+suffix] != nil { legacy.insert(p+suffix) }
    }
    for p in legacy.sorted() {
        let bytes = snapshots[p]!
        let backup = p+".loft-original-"+hash(bytes)
        if try meta(backup) == nil { try create(backup,bytes) }
        try check(try readFile(backup,secure:true) == bytes)
    }
    try checkpoint("backed-up")
    let session = try provider()
    var replacements = [String:Data]()
    func convert(_ data:Data) throws -> Data {
        try data.starts(with:old) ? session.convert(data,using:local) : data
    }
    for p in legacy.sorted() {
        if let layout = stores[p],layout != .database {
            replacements[p] = try transform(snapshots[p]!,layout,convert)
        }
    }
    for p in legacy where stores[p] == .database {
        var hashes = [String:String]()
        let json = (p as NSString).deletingLastPathComponent+"/orca-data.json"
        if let next = replacements[json] { hashes[hash(snapshots[json]!)] = hash(next) }
        replacements[p] = try database(snapshots[p]!,snapshots[p+"-wal"],folder,hashes,convert)
        for suffix in ["-wal","-shm"] where legacy.contains(p+suffix) { replacements[p+suffix] = Data() }
    }
    var staged = [String:String](), entries = [Entry]()
    defer { for temp in staged.values { unlink(temp) } }
    for p in replacements.keys.sorted() {
        let next = replacements[p]!
        let temp = try stage(p,next)
        staged[p] = temp
        try checkpoint("readback")
        let actual = try readFile(temp,secure:true)
        try check(actual == next)
        func verify(_ data:Data) throws -> Data {
            try check(!data.starts(with:old))
            if data.starts(with:prefix) { _ = try local.openValue(data) }
            return data
        }
        if let layout = stores[p] {
            if layout == .database { _ = try database(actual,nil,folder,[:],verify) }
            else { _ = try transform(actual,layout,verify) }
        }
        entries.append(Entry(path:p,before:hash(snapshots[p]!),after:hash(actual)))
    }
    try create(journal,JSONEncoder().encode(entries))
    do {
        for e in entries {
            try check(try hash(readFile(e.path)) == e.before)
            try check(rename(staged[e.path]!,e.path) == 0)
            try syncParent(e.path)
            try check(try hash(readFile(e.path,secure:true)) == e.after)
            try checkpoint("published")
        }
        try check(unlink(journal) == 0)
        try syncParent(journal)
    } catch {
        if try meta(journal) != nil { try restore(journal,allowed:allowed) }
        throw VaultError.blocked
    }
    if try meta(completed) == nil { try create(completed,Data()) }
    try check(unlink(pending) == 0)
    try syncParent(pending)
}
