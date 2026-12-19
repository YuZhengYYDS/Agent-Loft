import Foundation
import CryptoKit
import Darwin

enum VaultError: Error { case blocked }
func check(_ ok: Bool) throws { if !ok { throw VaultError.blocked } }
func hash(_ data: Data) -> String { SHA256.hash(data: data).map { String(format:"%02x",$0) }.joined() }
func meta(_ path: String) throws -> stat? {
    var s = stat()
    if lstat(path,&s) == 0 { return s }
    try check(errno == ENOENT)
    return nil
}
func directory(_ path: String, secure: Bool = false) throws {
    guard let s = try meta(path) else { throw VaultError.blocked }
    try check(s.st_uid == geteuid() && s.st_mode & S_IFMT == S_IFDIR && s.st_mode & 0o022 == 0)
    if secure { try check(s.st_mode & 0o7777 == 0o700) }
}
func readFile(_ path: String, secure: Bool = false) throws -> Data {
    let fd = open(path,O_RDONLY|O_NOFOLLOW|O_NONBLOCK|O_CLOEXEC)
    try check(fd >= 0)
    defer { close(fd) }
    var s = stat()
    try check(fstat(fd,&s) == 0 && s.st_uid == geteuid() && s.st_nlink == 1 &&
              s.st_mode & S_IFMT == S_IFREG && s.st_size <= 536870912)
    if secure { try check(s.st_mode & 0o7777 == 0o600) }
    let data = try FileHandle(fileDescriptor:fd,closeOnDealloc:false).readToEnd() ?? Data()
    try check(data.count == s.st_size)
    return data
}
func syncParent(_ path: String) throws {
    let fd = open((path as NSString).deletingLastPathComponent,O_RDONLY|O_DIRECTORY|O_NOFOLLOW)
    try check(fd >= 0)
    defer { close(fd) }
    try check(fsync(fd) == 0)
}
func stage(_ path: String, _ bytes: Data) throws -> String {
    let temp = path + ".loft-" + UUID().uuidString
    let fd = open(temp,O_WRONLY|O_NOFOLLOW|O_CREAT|O_EXCL|O_CLOEXEC,0o600)
    try check(fd >= 0)
    defer { close(fd) }
    let file = FileHandle(fileDescriptor:fd,closeOnDealloc:false)
    try file.write(contentsOf:bytes)
    try file.synchronize()
    try check(try readFile(temp,secure:true) == bytes)
    return temp
}
func create(_ path: String, _ bytes: Data) throws {
    let temp = try stage(path,bytes)
    defer { unlink(temp) }
    try check(renamex_np(temp,path,UInt32(RENAME_EXCL)) == 0)
    try syncParent(path)
    try check(try readFile(path,secure:true) == bytes)
}
let prefix = Data([0x41,0x4c,0x46,0x01])
let old = Data("v10".utf8)
struct LocalKey {
    let key: SymmetricKey
    init(_ path: String, existing: Bool) throws {
        if !existing {
            let fresh = SymmetricKey(size:.bits256)
            let bytes = fresh.withUnsafeBytes { Data($0) }
            try create(path,bytes + Data(SHA256.hash(data:bytes)))
        }
        let file = try readFile(path,secure:true)
        try check(file.count == 64 && Data(SHA256.hash(data:file.prefix(32))) == file.suffix(32))
        key = SymmetricKey(data:file.prefix(32))
    }
    func seal(_ data: Data) throws -> Data {
        guard let combined = try AES.GCM.seal(data,using:key,authenticating:prefix).combined else { throw VaultError.blocked }
        return prefix + combined
    }
    func openValue(_ data: Data) throws -> Data {
        try check(data.starts(with:prefix))
        return try AES.GCM.open(AES.GCM.SealedBox(combined:data.dropFirst(prefix.count)),using:key,authenticating:prefix)
    }
}
