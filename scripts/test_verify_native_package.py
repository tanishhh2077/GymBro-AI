"""Compiled-package checks using synthetic ZIPs/directories, never native compilation."""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

SCRIPT = Path(__file__).resolve().with_name("verify-native-package.py")
PARENT = SCRIPT.parent.parent / "build" / "native-package-test-fixtures"
ASSETS = {
    "index.html": b"synthetic shell",
    "assets/app.js": b"synthetic app",
    "assets/app.css": b"synthetic styles",
    "models/pose_landmarker_full.task": b"synthetic model",
    "wasm/runtime.wasm": b"synthetic runtime",
    "sw.js": b"synthetic web worker",
}


class NativePackageTests(unittest.TestCase):
    def setUp(self):
        PARENT.mkdir(parents=True, exist_ok=True)
        self.temp = tempfile.TemporaryDirectory(prefix="fixture-", dir=PARENT)
        self.root = Path(self.temp.name).resolve()
        self.assertEqual(self.root.parent, PARENT.resolve())
        self.assertTrue(self.root.name.startswith("fixture-"))
        self.counter = 0

    def tearDown(self):
        self.assertEqual(self.root.parent, PARENT.resolve())
        self.assertTrue(self.root.name.startswith("fixture-"))
        self.temp.cleanup()

    def run_check(self, platform, native=None, built=None):
        self.assertTrue(SCRIPT.is_file(), "Shared compiled-package verifier is missing")
        self.counter += 1
        root = self.root / str(self.counter)
        dist = root / "dist"
        dist.mkdir(parents=True)
        built = ASSETS if built is None else built
        native = {k: v for k, v in ASSETS.items() if k != "sw.js"} if native is None else native
        for name, content in built.items():
            path = dist / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
        if platform == "apk":
            target = root / "synthetic.apk"
            with ZipFile(target, "w") as package:
                package.writestr("AndroidManifest.xml", "synthetic manifest")
                for name, content in native.items():
                    package.writestr("assets/public/" + name, content)
        else:
            target = root / "App.app" / "public"
            target.mkdir(parents=True)
            for name, content in native.items():
                path = target / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(content)
        return subprocess.run(
            [sys.executable, str(SCRIPT), "--dist", str(dist), "--" + platform, str(target)],
            capture_output=True, text=True, timeout=30,
        )

    def test_accepts_only_the_intentional_missing_root_worker(self):
        for platform in ["apk", "ios-public"]:
            with self.subTest(platform=platform):
                result = self.run_check(platform)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn("5 native web files", result.stdout)

    def test_rejects_a_packaged_web_worker_even_when_bytes_match(self):
        for platform in ["apk", "ios-public"]:
            with self.subTest(platform=platform):
                result = self.run_check(platform, native=ASSETS)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("sw.js", result.stderr)

    def test_rejects_missing_app_model_and_runtime(self):
        for platform in ["apk", "ios-public"]:
            for missing in ["assets/app.js", "models/pose_landmarker_full.task", "wasm/runtime.wasm"]:
                with self.subTest(platform=platform, missing=missing):
                    native = {k: v for k, v in ASSETS.items() if k not in ["sw.js", missing]}
                    result = self.run_check(platform, native=native)
                    self.assertNotEqual(result.returncode, 0)
                    self.assertIn(missing, result.stderr)

    def test_rejects_corrupt_app_model_and_runtime(self):
        for platform in ["apk", "ios-public"]:
            for changed in ["assets/app.js", "models/pose_landmarker_full.task", "wasm/runtime.wasm"]:
                with self.subTest(platform=platform, changed=changed):
                    native = {k: v for k, v in ASSETS.items() if k != "sw.js"}
                    native[changed] = b"wrong bytes"
                    result = self.run_check(platform, native=native)
                    self.assertNotEqual(result.returncode, 0)
                    self.assertIn(changed, result.stderr)

    def test_does_not_exclude_a_nested_file_named_sw(self):
        for platform in ["apk", "ios-public"]:
            with self.subTest(platform=platform):
                result = self.run_check(platform, built={**ASSETS, "assets/sw.js": b"app module"})
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("assets/sw.js", result.stderr)

    def test_rejects_missing_built_index(self):
        for platform in ["apk", "ios-public"]:
            with self.subTest(platform=platform):
                result = self.run_check(platform, built={k: v for k, v in ASSETS.items() if k != "index.html"})
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("index.html", result.stderr)

    def test_rejects_an_empty_build_instead_of_passing_zero_comparisons(self):
        for platform in ["apk", "ios-public"]:
            with self.subTest(platform=platform):
                result = self.run_check(platform, built={})
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("index.html", result.stderr)


if __name__ == "__main__":
    unittest.main()
