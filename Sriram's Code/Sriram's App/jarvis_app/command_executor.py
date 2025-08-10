import os
import subprocess
import datetime
from pathlib import Path
from typing import Dict, Any
from PySide6.QtWidgets import QMessageBox
from PySide6.QtGui import QGuiApplication
from PySide6.QtCore import QTimer

SAFE_APPS = {
    "Safari": "/Applications/Safari.app",
    "Google Chrome": "/Applications/Google Chrome.app",
    "Calculator": "/System/Applications/Calculator.app"
}

HOME = Path.home().resolve()

class CommandExecutor:
    def __init__(self, speak_callback):
        self.speak = speak_callback

    def execute(self, plan: Dict[str, Any]):
        cmd = plan.get("command")
        args = plan.get("arguments", {})
        spoken = plan.get("spoken_response", "Done.")

        try:
            if cmd == "OPEN_APP":
                self._open_app(args.get("app"))
            elif cmd == "OPEN_FOLDER":
                self._open_folder(args.get("folder"))
            elif cmd == "SCREENSHOT":
                self._screenshot()
            elif cmd == "SHOW_NOTIFICATION":
                self._show_notification(args.get("title", "Jarvis"), args.get("message", ""))
            elif cmd == "SHOW_ALERT":
                self._show_alert(args.get("title", "Jarvis"), args.get("message", ""))
            elif cmd == "CHAT":
                # Just reply
                pass
            else:
                spoken = "I cannot perform that command."        
        except Exception as e:
            spoken = f"Error: {e}"[:120]
        self.speak(spoken)

    def _open_app(self, app_name: str | None):
        if not app_name or app_name not in SAFE_APPS:
            raise ValueError("Unsupported app")
        subprocess.Popen(["open", SAFE_APPS[app_name]])

    def _open_folder(self, folder: str | None):
        if not folder:
            raise ValueError("Folder required")
        p = Path(folder).expanduser()
        if not p.is_absolute():
            p = HOME / p
        p = p.resolve()
        # Ensure within home
        if HOME not in p.parents and p != HOME:
            raise ValueError("Folder outside home not allowed")
        subprocess.Popen(["open", str(p)])

    def _screenshot(self):
        ts = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
        out_path = HOME / "Desktop" / f"jarvis-shot-{ts}.png"
        subprocess.run(["screencapture", "-x", str(out_path)], check=True)

    def _show_notification(self, title: str, message: str):
        # Use AppleScript for notification
        script = f'display notification {message!r} with title {title!r}'
        subprocess.Popen(["osascript", "-e", script])

    def _show_alert(self, title: str, message: str):
        # Show a Qt message box (must be on main thread). Use QTimer singleShot.
        def show():
            box = QMessageBox()
            box.setWindowTitle(title)
            box.setText(message)
            box.exec()
        QTimer.singleShot(0, show)
