import sys
import queue
import threading
from typing import Callable
import pyttsx3
from PySide6.QtWidgets import QApplication, QSystemTrayIcon, QMenu, QAction, QWidget, QVBoxLayout, QTextEdit, QPushButton
from PySide6.QtGui import QIcon
from PySide6.QtCore import Signal, QObject

class Speaker:
    def __init__(self):
        self.engine = pyttsx3.init()
        self.lock = threading.Lock()

    def say(self, text: str):
        def run():
            with self.lock:
                self.engine.say(text)
                self.engine.runAndWait()
        threading.Thread(target=run, daemon=True).start()

class UIEvents(QObject):
    phraseReady = Signal(str)

class MainWindow(QWidget):
    def __init__(self, send_text: Callable[[str], None]):
        super().__init__()
        self.send_text = send_text
        self.setWindowTitle("Jarvis Assistant")
        layout = QVBoxLayout()
        self.console = QTextEdit()
        self.console.setReadOnly(True)
        self.input_btn = QPushButton("Test Ping")
        self.input_btn.clicked.connect(lambda: self.send_text("what time is it"))
        layout.addWidget(self.console)
        layout.addWidget(self.input_btn)
        self.setLayout(layout)

    def log(self, msg: str):
        self.console.append(msg)

class TrayApp:
    def __init__(self, process_text_cb: Callable[[str], None]):
        self.app = QApplication(sys.argv)
        self.events = UIEvents()
        self.window = MainWindow(process_text_cb)
        self.tray = QSystemTrayIcon(QIcon.fromTheme("face-smile"))
        menu = QMenu()
        open_action = QAction("Open Window")
        start_action = QAction("Start Listening")
        stop_action = QAction("Stop Listening")
        quit_action = QAction("Quit")
        open_action.triggered.connect(self.window.show)
        start_action.triggered.connect(lambda: self.events.phraseReady.emit("__start__"))
        stop_action.triggered.connect(lambda: self.events.phraseReady.emit("__stop__"))
        quit_action.triggered.connect(self.app.quit)
        for a in (open_action, start_action, stop_action, quit_action):
            menu.addAction(a)
        self.tray.setContextMenu(menu)
        self.tray.setToolTip("Jarvis Assistant")
        self.tray.show()

    def run(self):
        self.window.show()
        self.app.exec()
