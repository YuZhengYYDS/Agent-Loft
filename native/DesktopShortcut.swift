import Foundation

let fm = FileManager.default
let app = URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true).standardizedFileURL
guard let desktop = fm.urls(for:.desktopDirectory,in:.userDomainMask).first,
      fm.fileExists(atPath:app.appendingPathComponent("Contents/MacOS/AgentLoft").path)
else { throw CocoaError(.fileNoSuchFile) }
let alias = desktop.appendingPathComponent("Agent Loft")
if !fm.fileExists(atPath:alias.path) {
    let data = try app.bookmarkData(options:.suitableForBookmarkFile,includingResourceValuesForKeys:nil,relativeTo:nil)
    try URL.writeBookmarkData(data,to:alias)
}
let resolved = try URL(resolvingAliasFileAt:alias,options:[.withoutUI,.withoutMounting])
guard resolved.standardizedFileURL.path == app.path else { throw CocoaError(.fileWriteFileExists) }
print(alias.path, "→", resolved.path)
