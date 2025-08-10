import os
import queue
import threading
import time
from gemini_client import GeminiClient
from wake_listener import WakeListener
from command_executor import CommandExecutor
from ui import TrayApp, Speaker

# Text pipeline: WakeListener -> phrase_queue -> process -> Gemini -> CommandExecutor

phrase_queue: queue.Queue[str] = queue.Queue()
stop_event = threading.Event()
listener: WakeListener | None = None

speaker = Speaker()
executor = CommandExecutor(speak_callback=speaker.say)

MODEL_NAME = os.getenv("GEMINI_MODEL", "gemini-1.5-flash")

def start_listener():
    global listener
    if listener and listener.is_alive():
        return
    listener = WakeListener(phrase_queue, stop_event)
    listener.start()

def stop_listener():
    global listener
    stop_event.set()
    listener = None

client = None

def ensure_client():
    global client
    if client is None:
        client = GeminiClient(model=MODEL_NAME)
    return client

def process_text(text: str):
    if text == "__start__":
        start_listener()
        speaker.say("Listening")
        return
    if text == "__stop__":
        stop_listener()
        speaker.say("Stopped")
        return

    ui.window.log(f"You: {text}")
    plan = ensure_client().plan(text)
    ui.window.log(f"Plan: {plan}")
    executor.execute(plan)

ui = TrayApp(process_text_cb=process_text)

def queue_watcher():
    while True:
        try:
            phrase = phrase_queue.get(timeout=1)
        except queue.Empty:
            continue
        process_text(phrase)

threading.Thread(target=queue_watcher, daemon=True).start()

if __name__ == "__main__":
    ui.run()
