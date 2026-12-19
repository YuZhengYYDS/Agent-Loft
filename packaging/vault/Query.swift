import Foundation
import Security

func legacyQuery() -> [CFString:Any] {
    [kSecClass:kSecClassGenericPassword,kSecAttrService:service,
     kSecAttrAccount:account,kSecMatchLimit:kSecMatchLimitOne,kSecReturnAttributes:true,kSecReturnData:true]
}

func checkedSession(_ status: OSStatus, _ item: CFTypeRef?) throws -> LegacySession {
    guard status == errSecSuccess,
          let dict = item as? [CFString:Any],
          let s = dict[kSecAttrService] as? String, let a = dict[kSecAttrAccount] as? String,
          matches(s,a), var bytes = dict[kSecValueData] as? Data else { throw VaultError.blocked }
    return try LegacySession(&bytes)
}
