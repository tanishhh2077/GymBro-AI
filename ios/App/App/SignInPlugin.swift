import Capacitor
import Security

/// Keeps the sign-in in the keychain. `src/mobile/signInStorage.ts` decides when it is read, written and removed.
@objc(SignInPlugin)
public class SignInPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SignInPlugin"
    public let jsName = "SignIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]
    /// A sign-in is renewed now and then, which can fall in the seconds after the iPhone locks.
    private let item = KeychainItem(service: "sorma.sign-in", account: "session", readable: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly)

    @objc func read(_ call: CAPPluginCall) {
        do {
            if let session = try item.read() { call.resolve(["session": session]) } else { call.resolve([:]) }
        } catch { call.reject("The sign-in could not be read.", "FAILED") }
    }

    @objc func save(_ call: CAPPluginCall) {
        guard let session = call.getString("session"), !session.isEmpty else {
            call.reject("The sign-in is missing.", "INVALID")
            return
        }
        do { try item.save(session); call.resolve() } catch { call.reject("The sign-in could not be saved.", "FAILED") }
    }

    @objc func remove(_ call: CAPPluginCall) {
        do { try item.remove(); call.resolve() } catch { call.reject("The sign-in could not be removed.", "FAILED") }
    }
}
