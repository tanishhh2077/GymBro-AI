import Foundation
import Vision
import Darwin

// CI-only check of the empty app shell; never run on workout screenshots.
guard CommandLine.arguments.count == 2 else {
    fputs("Usage: check-simulator-screen <empty-shell.png>\n", stderr)
    exit(64)
}

do {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["en-US"]
    // Hosted runners do not guarantee an available graphics device.
    request.usesCPUOnly = true
    let image = URL(fileURLWithPath: CommandLine.arguments[1])
    try VNImageRequestHandler(url: image, options: [:]).perform([request])
    let words = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    let text = words.joined(separator: " ")
    print("Empty-shell screen text: \(text)")
    let normalized = text.lowercased().filter { $0.isLetter || $0.isNumber }
    // A fresh install opens on Home under the first-run intro. The brand alone
    // is on the splash too, so one interface label must also be visible.
    // scripts/simulator-screen-labels.test.mjs keeps these lists tied to the app.
    let brandLabels = ["narova"]
    let screenLabels = ["logworkouts", "chooseaworkout"]
    guard brandLabels.allSatisfy({ normalized.contains($0) }),
          screenLabels.contains(where: { normalized.contains($0) }) else {
        fputs("Narova startup interface is not visible yet.\n", stderr)
        exit(1)
    }
    print("Narova startup interface is visible.")
} catch {
    fputs("Could not inspect the empty-shell screenshot: \(error)\n", stderr)
    exit(2)
}
