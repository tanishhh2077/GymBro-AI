import Foundation
import Capacitor
import Security
#if canImport(FoundationModels)
import FoundationModels
#endif

/// The two things Mitra needs from the iPhone: Apple's on-device AI, and the keychain for a key the person pasted.
/// It decides nothing. `src/core/mitraMind.ts` writes what the AI is told and checks what comes back.
@objc(MitraPlugin)
public class MitraPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MitraPlugin"
    public let jsName = "Mitra"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "state", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "removeKey", returnType: CAPPluginReturnPromise)
    ]

    @objc func state(_ call: CAPPluginCall) {
        call.resolve(["ai": Self.ai()])
    }

    /// The names are `PhoneAI` in `src/mobile/mitraDevice.ts`.
    private static func ai() -> String {
        #if canImport(FoundationModels)
        guard #available(iOS 26.0, *) else { return "old-ios" }
        switch SystemLanguageModel.default.availability {
        case .available: return "ready"
        case .unavailable(.deviceNotEligible): return "old-phone"
        case .unavailable(.appleIntelligenceNotEnabled): return "off"
        case .unavailable(.modelNotReady): return "loading"
        case .unavailable: return "none"
        }
        #else
        return "none"
        #endif
    }

    @objc func ask(_ call: CAPPluginCall) {
        guard let instructions = call.getString("instructions"), let prompt = call.getString("prompt") else {
            call.reject("The question is missing.", "INVALID")
            return
        }
        #if canImport(FoundationModels)
        guard #available(iOS 26.0, *), Self.ai() == "ready" else {
            call.reject("The iPhone's AI is not available.", "UNAVAILABLE")
            return
        }
        Task {
            do {
                // A new session each time, so nothing said earlier is carried along.
                let session = LanguageModelSession(instructions: instructions)
                let answer = try await session.respond(to: prompt, generating: MitraAnswer.self).content
                call.resolve(["reply": answer.reply, "action": answer.action, "subject": answer.subject, "day": answer.day])
            } catch {
                call.reject("The iPhone's AI did not answer.", "FAILED")
            }
        }
        #else
        call.reject("The iPhone's AI is not available.", "UNAVAILABLE")
        #endif
    }

    // MARK: Key

    /// Readable only while the iPhone is unlocked, never copied to another device or an iCloud backup.
    private func item(_ call: CAPPluginCall) -> [String: Any]? {
        guard let scope = call.getString("scope"), !scope.isEmpty else {
            call.reject("The account is missing.", "INVALID")
            return nil
        }
        return [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "sorma.mitra.key", kSecAttrAccount as String: scope]
    }

    @objc func readKey(_ call: CAPPluginCall) {
        guard var query = item(call) else { return }
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var found: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &found)
        if status == errSecItemNotFound {
            call.resolve([:])
        } else if status == errSecSuccess, let data = found as? Data, let key = String(data: data, encoding: .utf8) {
            call.resolve(["key": key])
        } else {
            call.reject("The key could not be read.", "FAILED")
        }
    }

    @objc func saveKey(_ call: CAPPluginCall) {
        guard let query = item(call) else { return }
        guard let key = call.getString("key"), !key.isEmpty else {
            call.reject("The key is missing.", "INVALID")
            return
        }
        let values: [String: Any] = [kSecValueData as String: Data(key.utf8), kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        var status = SecItemUpdate(query as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(query.merging(values) { $1 } as CFDictionary, nil)
        }
        if status == errSecSuccess { call.resolve() } else { call.reject("The key could not be saved.", "FAILED") }
    }

    @objc func removeKey(_ call: CAPPluginCall) {
        guard let query = item(call) else { return }
        let status = SecItemDelete(query as CFDictionary)
        if status == errSecSuccess || status == errSecItemNotFound { call.resolve() } else { call.reject("The key could not be removed.", "FAILED") }
    }
}

#if canImport(FoundationModels)
/// The fields of `ANSWER_SCHEMA` in `src/core/mitraMind.ts`.
@available(iOS 26.0, *)
@Generable
struct MitraAnswer {
    @Guide(description: "The answer, at most 60 words. Empty when an action is chosen.")
    var reply: String
    @Guide(description: "The change the person asked for, or none.", .anyOf(["none", "remember", "move_workout", "keep_day_free", "lighter_today", "shorter_today", "leave_out_exercise", "go_easy_on_area"]))
    var action: String
    @Guide(description: "The workout, exercise, body area or fact the action is about. Empty for none.")
    var subject: String
    @Guide(description: "A weekday name, today or tomorrow, for move_workout and keep_day_free. Empty otherwise.")
    var day: String
}
#endif
