"""Only the installed, offline debug APK; no second browser or mocked device clock."""
import json
import os
from pathlib import Path
import re
import subprocess
import time

PKG = "cn.cwnu.campus.loginverify"
ENTRY = "https://appassets.androidplatform.net/assets/web/index.html"


def adb(*args):
    return subprocess.check_output(["adb", *args], timeout=30).decode().strip()


def main():
    evidence = Path(os.environ["EVIDENCE_DIR"]).resolve()
    evidence.mkdir(exist_ok=True, parents=True)
    if adb("shell", "getprop", "sys.boot_completed") != "1":
        raise RuntimeError("Android has not completed boot")
    actual = adb("shell", "date '+%F %u %z'")
    if actual != "2026-12-18 5 +0800":
        raise RuntimeError("Device calendar fixture not established: " + actual)
    if not adb("shell", "pm", "path", PKG).startswith("package:"):
        raise RuntimeError("The official candidate app is not installed")
    start = adb("shell", "am", "start", "-W", "-n", PKG + "/.MainActivity")
    (evidence / "activity-start.txt").write_text(start + "\n" + actual + "\n")
    deadline = time.monotonic() + 55
    while time.monotonic() < deadline:
        pid = subprocess.run(["adb", "shell", "pidof", "-s", PKG], capture_output=True, text=True, timeout=10).stdout.strip()
        if pid.isdecimal():
            socket = "webview_devtools_remote_" + pid
            unix = adb("shell", "cat", "/proc/net/unix")
            if re.search(r"@" + socket + r"$", unix, re.M):
                break
        time.sleep(1)
    else:
        raise RuntimeError("No debug endpoint exposed by the installed candidate WebView")
    port = adb("forward", "tcp:0", "localabstract:" + socket)
    if not port.isdecimal():
        raise RuntimeError("No app WebView forwarding port")
    try:
        subprocess.run(["node", str(Path(__file__).with_name("verify.cjs"))], check=True, timeout=150,
                       env={**os.environ, "CAL14_PORT":port, "CAL14_ENTRY":ENTRY, "CAL14_EVIDENCE":str(evidence)})
    finally:
        subprocess.run(["adb", "forward", "--remove", "tcp:" + port], check=False, timeout=10)
    if adb("shell", "date '+%F %u %z'") != actual:
        raise RuntimeError("Device date changed during UI checks")
    print("Real APK / Android WebView calendar assertions passed", flush=True)


if __name__ == "__main__":
    main()
