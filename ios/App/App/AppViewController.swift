import Capacitor

/// Adds the app's own plugins, which are not npm packages, to Capacitor's.
class AppViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(HealthPlugin())
        bridge?.registerPluginInstance(MitraPlugin())
        bridge?.registerPluginInstance(SignInPlugin())
    }
}
