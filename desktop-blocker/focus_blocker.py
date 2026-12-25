#!/usr/bin/env python3
"""
Focus Garden — Optional Windows Desktop App Blocker
Zero external dependencies · Localhost only (127.0.0.1:47821) · No admin rights required.

While Focus Garden's Work timer is running AND Focus Lock is enabled, this helper
gently minimizes (default, safe — no unsaved work lost) or gracefully closes
your chosen Windows apps. It automatically unlocks when:
  - Focus timer pauses, resets, finishes, or enters a break
  - Focus Lock is toggled off
  - No heartbeat arrives for 15 seconds (fail-safe)
  - You press Ctrl+C in this window (emergency unlock)
"""

from __future__ import annotations

import ctypes
import ctypes.wintypes as wt
import json
import os
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
PORT = 47821
HEARTBEAT_TIMEOUT_SEC = 15.0
CHECK_INTERVAL_SEC = 0.75

# Safe process names that must NEVER be blocked
PROTECTED_APPS = {
    "explorer",
    "dwm",
    "csrss",
    "wininit",
    "winlogon",
    "services",
    "lsass",
    "svchost",
    "system",
    "taskmgr",
    "cmd",
    "powershell",
    "pwsh",
    "python",
    "pythonw",
    "windowsterminal",
    "conhost",
    "chrome",
    "msedge",
    "firefox",
    "brave",
}

PROCESS_NAME_RE = re.compile(r"^[a-z0-9 ._()-]{1,64}$")

state_lock = threading.Lock()
lock_state = {
    "active": False,
    "endsAt": None,
    "blockedApps": [],
    "action": "minimize",  # "minimize" (safe default) or "close" (graceful WM_CLOSE)
    "lastHeartbeat": 0.0,
    "handledCount": 0,
}
stop_event = threading.Event()


def normalize_app_name(raw: str) -> str:
    if not isinstance(raw, str):
        return ""
    name = raw.strip().lower()
    if name.endswith(".exe"):
        name = name[:-4]
    if not PROCESS_NAME_RE.match(name):
        return ""
    if name in PROTECTED_APPS:
        return ""
    return name


def enforce_windows_lock() -> int:
    """Minimize or gracefully close matching top-level visible windows (Win32 ctypes)."""
    if sys.platform != "win32":
        return 0

    with state_lock:
        active = lock_state["active"]
        ends_at = lock_state["endsAt"]
        apps = set(lock_state["blockedApps"])
        action = lock_state["action"]
        last_hb = lock_state["lastHeartbeat"]

    now_ms = time.time() * 1000.0
    if not active or not apps:
        return 0
    if ends_at and ends_at <= now_ms:
        unlock_all("timer expired")
        return 0
    if last_hb and (time.time() - last_hb) > HEARTBEAT_TIMEOUT_SEC:
        unlock_all("heartbeat timeout (fail-safe)")
        return 0

    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
    SW_MINIMIZE = 6
    WM_CLOSE = 0x0010

    handled = 0
    WNDENUMPROC = ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)

    def _window_matches(exe_name: str, title: str) -> bool:
        if exe_name in PROTECTED_APPS:
            return False
        title_l = title.lower()
        for target in apps:
            # Match exact process name ("discord" == "discord")
            # OR dotted variant ("whatsapp" matches "whatsapp.root.exe" on Windows 11)
            # OR UWP/Store window title ("ApplicationFrameHost" hosting "WhatsApp")
            if exe_name == target or exe_name.startswith(target + ".") or exe_name.startswith(target + "-"):
                return True
            if exe_name == "applicationframehost" and target in title_l:
                return True
            if len(target) >= 4 and target in exe_name:
                return True
        return False

    def enum_cb(hwnd: int, _lparam: int) -> bool:
        nonlocal handled
        if not user32.IsWindowVisible(hwnd):
            return True
        if action == "minimize" and user32.IsIconic(hwnd):
            return True

        pid = wt.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if not pid.value or pid.value == os.getpid():
            return True

        # Read window title safely
        tlen = user32.GetWindowTextLengthW(hwnd)
        title = ""
        if tlen > 0:
            tbuf = ctypes.create_unicode_buffer(tlen + 1)
            user32.GetWindowTextW(hwnd, tbuf, tlen + 1)
            title = tbuf.value

        handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid.value)
        if not handle:
            return True
        try:
            buf = ctypes.create_unicode_buffer(512)
            size = wt.DWORD(len(buf))
            if kernel32.QueryFullProcessImageNameW(handle, 0, buf, ctypes.byref(size)):
                exe_name = os.path.splitext(os.path.basename(buf.value))[0].lower()
                if _window_matches(exe_name, title):
                    if action == "close":
                        user32.PostMessageW(hwnd, WM_CLOSE, 0, 0)
                        user32.ShowWindow(hwnd, SW_MINIMIZE)
                    else:
                        user32.ShowWindow(hwnd, SW_MINIMIZE)
                    print(f"[Focus Garden] {action.title()}d: {exe_name} ({title or 'window'})", flush=True)
                    handled += 1
        finally:
            kernel32.CloseHandle(handle)
        return True

    user32.EnumWindows(WNDENUMPROC(enum_cb), 0)
    if handled:
        with state_lock:
            lock_state["handledCount"] += handled
    return handled


def unlock_all(reason: str) -> None:
    with state_lock:
        was_active = lock_state["active"]
        lock_state["active"] = False
        lock_state["endsAt"] = None
    if was_active:
        print(f"[Focus Garden] Unlocked ({reason}).", flush=True)


def watcher_loop() -> None:
    while not stop_event.is_set():
        try:
            enforce_windows_lock()
        except Exception as exc:
            print(f"[Focus Garden] Watcher warning: {exc}", flush=True)
        stop_event.wait(CHECK_INTERVAL_SEC)


class BlockerHandler(BaseHTTPRequestHandler):
    def log_message(self, _format: str, *_args) -> None:
        return  # Keep console clean

    def _set_cors(self) -> None:
        origin = self.headers.get("Origin", "")
        if not origin or origin == "null" or origin.startswith("http://127.0.0.1") or origin.startswith("http://localhost") or origin.endswith(".vercel.app"):
            self.send_header("Access-Control-Allow-Origin", origin or "*")
        else:
            self.send_header("Access-Control-Allow-Origin", "null")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Vary", "Origin")

    def _send_json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self._set_cors()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._set_cors()
        self.end_headers()

    def do_GET(self) -> None:
        if self.path == "/health":
            with state_lock:
                self._send_json(200, {
                    "ok": True,
                    "platform": sys.platform,
                    "active": lock_state["active"],
                    "blockedApps": lock_state["blockedApps"],
                    "action": lock_state["action"],
                    "handledCount": lock_state["handledCount"],
                })
            return
        self._send_json(404, {"ok": False, "error": "Not found"})

    def do_POST(self) -> None:
        if self.path == "/unlock":
            unlock_all("manual unlock")
            self._send_json(200, {"ok": True, "active": False})
            return

        if self.path != "/state":
            self._send_json(404, {"ok": False, "error": "Not found"})
            return

        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0 or length > 16384:
            self._send_json(400, {"ok": False, "error": "Invalid payload size"})
            return

        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            self._send_json(400, {"ok": False, "error": "Invalid JSON"})
            return

        active = bool(data.get("active", False))
        ends_at = data.get("endsAt")
        if not isinstance(ends_at, (int, float)):
            ends_at = None
        raw_apps = data.get("blockedApps", [])
        if not isinstance(raw_apps, list):
            raw_apps = []
        apps = sorted({normalize_app_name(a) for a in raw_apps if normalize_app_name(a)})
        action = "close" if data.get("action") == "close" else "minimize"

        with state_lock:
            prev_active = lock_state["active"]
            lock_state["active"] = active and bool(apps)
            lock_state["endsAt"] = ends_at
            lock_state["blockedApps"] = apps
            lock_state["action"] = action
            lock_state["lastHeartbeat"] = time.time()

        if active and apps and not prev_active:
            print(f"[Focus Garden] Locked ({action}): {', '.join(apps)}", flush=True)
        elif not active and prev_active:
            print("[Focus Garden] Unlocked (focus paused/ended).", flush=True)

        self._send_json(200, {"ok": True, "active": active and bool(apps), "blockedApps": apps, "action": action})


def main() -> None:
    if sys.platform != "win32":
        print("Note: Desktop app minimization only runs on Windows.", flush=True)

    server = ThreadingHTTPServer((HOST, PORT), BlockerHandler)
    watcher = threading.Thread(target=watcher_loop, daemon=True)
    watcher.start()

    print("=" * 56)
    print("  Focus Garden — Desktop App Blocker (Optional)")
    print(f"  Listening locally on http://{HOST}:{PORT}")
    print("  Safe mode: minimizes apps (no unsaved work lost)")
    print("  Press Ctrl+C anytime for emergency unlock & exit.")
    print("=" * 56, flush=True)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[Focus Garden] Emergency unlock triggered. Exiting...", flush=True)
    finally:
        stop_event.set()
        unlock_all("shutdown")
        server.server_close()


if __name__ == "__main__":
    main()
