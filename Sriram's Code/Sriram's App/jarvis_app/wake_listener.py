import threading
import time
import queue
import speech_recognition as sr

WAKE_WORD = "hey jarvis"

class WakeListener(threading.Thread):
    def __init__(self, phrase_queue: queue.Queue, stop_event: threading.Event):
        super().__init__(daemon=True)
        self.phrase_queue = phrase_queue
        self.stop_event = stop_event
        self.recognizer = sr.Recognizer()
        self.mic = sr.Microphone()

    def run(self):
        with self.mic as source:
            self.recognizer.adjust_for_ambient_noise(source, duration=0.8)
        while not self.stop_event.is_set():
            try:
                with self.mic as source:
                    audio = self.recognizer.listen(source, phrase_time_limit=6)
                text = ""
                try:
                    text = self.recognizer.recognize_google(audio)
                except Exception:
                    continue
                if not text:
                    continue
                lower = text.lower().strip()
                if lower.startswith(WAKE_WORD):
                    command_text = lower[len(WAKE_WORD):].strip()
                    if not command_text:
                        command_text = ""  # ask follow-up
                    self.phrase_queue.put(command_text)
            except Exception:
                time.sleep(1)
