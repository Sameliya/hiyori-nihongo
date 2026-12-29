"""Verify the installed resources inside an APK or zipped simulator app.

Compares the actual signed/debug or unsigned archive with the manifest produced
by the most recent mobile stage. Does not open a simulator or an audio device.
"""
import hashlib
import json
from pathlib import Path
import plistlib
import re
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def check(archive, release):
    target = Path(archive)
    ios = target.name.endswith(".zip")
    with zipfile.ZipFile(target) as f:
        entries = f.namelist()
        if len(entries) != len(set(entries)):
            raise ValueError("Duplicate archive entries")
        if ios:
            name = next(k for k in entries if re.fullmatch(r"[^/]+\.app/Info\.plist", k))
            info = plistlib.loads(f.read(name))
            if info["CFBundleIdentifier"] != release["config"]["appId"]:
                raise ValueError("Mismatched bundle identifier")
            if "iphonesimulator" not in info.get("DTSDKName", ""):
                raise ValueError("Expected an iOS simulator target")
            base = name.rsplit("/", 1)[0] + "/"
            if f.getinfo(base + info["CFBundleExecutable"]).file_size < 1000:
                raise ValueError("Missing executable")
        else:
            if f.getinfo("classes.dex").file_size < 1000:
                raise ValueError("Missing Android code")
            base = "assets/"
        for name in entries:
            if re.search(r"(?:^|/)(?:\.env[^/]*|\.git|[^/]+\.(?:p8|pem|key|sqlite|jks|keystore|mobileprovision))$", name):
                raise ValueError("Unexpected private build input")
        config = json.loads(f.read(base + "capacitor.config.json"))
        if config["appId"] != release["config"]["appId"] or config.get("server", {}).get("url"):
            raise ValueError("Unexpected native configuration")
        prefix = base + "public/"
        allowed = {"cordova.js", "cordova_plugins.js"}
        names = {p[len(prefix):] for p in entries if p.startswith(prefix) and not p.endswith("/")}
        if names - set(release["manifest"]) - allowed:
            raise ValueError("Unexpected web assets in " + target.name)
        total = 0
        for path, digest in release["manifest"].items():
            if not path or path.startswith("/") or ".." in path.split("/"):
                raise ValueError("Invalid resource name")
            raw = f.read(prefix + path)
            if hashlib.sha256(raw).hexdigest() != digest:
                raise ValueError("Mixed or invalid release at " + path)
            total += len(raw)
        if total != release["bytes"] or len(release["manifest"]) != release["files"]:
            raise ValueError("Resource manifest total mismatch")
        return {"name": target.name, "version": release["version"],
                "platform": "ios-simulator" if ios else "android",
                "resources": len(release["manifest"]), "checkedBytes": total,
                "fileBytes": target.stat().st_size}


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("Pass the path of one or more Android APKs or zipped iOS simulator apps")
    metadata = json.loads((ROOT / ".build/release.json").read_text())
    for filename in sys.argv[1:]:
        print(json.dumps(check(filename, metadata)))
