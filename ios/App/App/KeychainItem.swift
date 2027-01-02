import Foundation
import Security

/// One text in this iPhone's keychain. `readable` is one of the "ThisDeviceOnly" values, which iOS never copies to
/// another device or to iCloud Keychain.
struct KeychainItem {
    let service: String
    let account: String
    let readable: CFString

    struct Failure: Error { let status: OSStatus }

    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
    }

    /// Nil when nothing is kept. An error means it could not be looked up, for example while the iPhone is locked.
    func read() throws -> String? {
        var query = self.query
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var found: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &found)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = found as? Data, let text = String(data: data, encoding: .utf8) else { throw Failure(status: status) }
        return text
    }

    func save(_ text: String) throws {
        let values: [String: Any] = [kSecValueData as String: Data(text.utf8), kSecAttrAccessible as String: readable]
        var status = SecItemUpdate(query as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(query.merging(values) { $1 } as CFDictionary, nil)
        }
        if status != errSecSuccess { throw Failure(status: status) }
    }

    func remove() throws {
        let status = SecItemDelete(query as CFDictionary)
        if status != errSecSuccess && status != errSecItemNotFound { throw Failure(status: status) }
    }
}
