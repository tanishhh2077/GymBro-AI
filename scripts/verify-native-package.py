"""Verify compiled native web assets using the same exclusions as mobile:verify."""
import argparse
import json
import subprocess
import sys
from pathlib import Path
from zipfile import BadZipFile, ZipFile


def native_exclusions():
    module = Path(__file__).resolve().with_name("verify-mobile.mjs").as_uri()
    code = "const { NATIVE_EXCLUDED } = await import(process.argv[1]); process.stdout.write(JSON.stringify(NATIVE_EXCLUDED));"
    result = subprocess.run(
        ["node", "--input-type=module", "-e", code, module],
        capture_output=True, text=True, check=True, timeout=30,
    )
    excluded = json.loads(result.stdout)
    if not isinstance(excluded, list) or any(not isinstance(path, str) for path in excluded):
        raise ValueError("Unreadable native asset exclusions from verify-mobile.mjs")
    return set(excluded)


def verify(dist, read, contains):
    if not (dist / "index.html").is_file():
        raise ValueError("Missing built index.html")
    excluded = native_exclusions()
    for path in excluded:
        if contains(path):
            raise ValueError(f"Native package must not contain the web-only {path}")
    files = sorted(path for path in dist.rglob("*") if path.is_file())
    checked = 0
    for path in files:
        relative = path.relative_to(dist).as_posix()
        if relative in excluded:
            continue
        if not contains(relative):
            raise ValueError(f"Missing compiled native asset: {relative}")
        if read(relative) != path.read_bytes():
            raise ValueError(f"Compiled native asset mismatch: {relative}")
        checked += 1
    return checked


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=Path("dist"))
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument("--apk", type=Path)
    target.add_argument("--ios-public", type=Path)
    args = parser.parse_args()
    try:
        if args.apk:
            with ZipFile(args.apk) as package:
                names = set(package.namelist())
                prefix = "assets/public/"
                count = verify(args.dist, lambda name: package.read(prefix + name), lambda name: prefix + name in names)
        else:
            count = verify(args.dist, lambda name: (args.ios_public / name).read_bytes(), lambda name: (args.ios_public / name).exists())
    except (OSError, ValueError, KeyError, BadZipFile, subprocess.SubprocessError) as error:
        print(f"Native package verification failed: {error}", file=sys.stderr)
        return 1
    print(f"Compiled package contains all {count} native web files byte-for-byte; web-only assets are absent.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
