import Foundation

/// Bundle ids of the apps whose computer-use sidecar may drive this helper.
public enum TrustedOrcaApplication {
    /// Agent Loft's release and trial bundle ids. Exact matches only: a prefix would also admit
    /// the helpers' own ids and any app that borrows the Agent Loft namespace.
    public static let trustedBundleIds: Set<String> = [
        "com.yuzheng.agentloft.studio",
        "com.yuzheng.agentloft.studio.trial"
    ]

    public static func isTrusted(bundleId: String) -> Bool {
        trustedBundleIds.contains(bundleId)
    }

    /// The `.app` that ships this helper in `Contents/Resources`, or nil when the helper is not nested.
    public static func enclosingApplicationPath(helperBundlePath: String) -> String? {
        let helper = canonicalPath(helperBundlePath)
        let resources = (helper as NSString).deletingLastPathComponent
        let contents = (resources as NSString).deletingLastPathComponent
        let app = (contents as NSString).deletingLastPathComponent
        guard helper.hasSuffix(".app"),
              (resources as NSString).lastPathComponent == "Resources",
              (contents as NSString).lastPathComponent == "Contents",
              app.hasSuffix(".app"),
              app != "/"
        else {
            return nil
        }
        return app
    }

    /// Why: Agent Loft and this helper are signed ad hoc, so there is no Team ID to pin. A bundle id
    /// alone is self-declared by any app; the peer must also be the very app that contains this
    /// helper, whose seal covers the helper and its TCC identity.
    public static func isTrustedPeer(
        bundleId: String?,
        peerBundlePath: String?,
        helperBundlePath: String
    ) -> Bool {
        guard let bundleId,
              isTrusted(bundleId: bundleId),
              let peerBundlePath,
              let enclosing = enclosingApplicationPath(helperBundlePath: helperBundlePath)
        else {
            return false
        }
        return canonicalPath(peerBundlePath) == enclosing
    }

    /// Status probes and the long-running agent share the setup app's identity.
    public static func isSetupWindow(
        hostID: String, host: String, helperID: String?, bundle: String?,
        executable: String?, arguments: [String]
    ) -> Bool {
        let expected = host + "/Contents/Resources/Agent Loft Computer Use.app"
        guard isTrusted(bundleId: hostID), helperID == hostID + ".computer-use",
              bundle == expected, executable == expected + "/Contents/MacOS/agent-loft-computer-use",
              arguments.count >= 2, arguments.first == executable
        else { return false }
        return arguments[1] == "--permission" || arguments[1] == "--permissions"
    }

    private static func canonicalPath(_ path: String) -> String {
        var canonical = URL(fileURLWithPath: path).resolvingSymlinksInPath().standardizedFileURL.path
        while canonical.count > 1 && canonical.hasSuffix("/") {
            canonical.removeLast()
        }
        return canonical
    }
}

/// Decides when the helper demands that its socket peer is signed by the helper's own team.
public enum AgentPeerSigningPolicy {
    /// The Team ID a peer must carry, or nil when the helper falls back to bundle-id matching.
    public static func requiredPeerTeamIdentifier(
        helperTeamIdentifier: String?,
        helperHasHardenedRuntime: Bool
    ) -> String? {
        // Why hardened runtime and not the Team ID alone: `pnpm dev` signs the helper with any
        // local Apple Development or Developer ID identity while its Electron peer stays ad-hoc,
        // so a Team ID alone would lock every dev build out. Only release signing adds the runtime.
        guard helperHasHardenedRuntime,
              let helperTeamIdentifier,
              !helperTeamIdentifier.isEmpty
        else {
            return nil
        }
        return helperTeamIdentifier
    }
}
