# Jarvis-like macOS Assistant (Gemini + Voice)

This project is a macOS desktop (menu bar) assistant using Google Gemini API, speech recognition wake word "Hey Jarvis", and voice output. It demonstrates a safe, whitelisted local command executor.

## Features
- Wake word detection: "Hey Jarvis" (simple keyword spotting after transcription)
- Continuous microphone listening (non-blocking thread)
- Transcription via `SpeechRecognition` + macOS `pyaudio` microphone
- LLM via `google-genai` (Gemini) constrained to return only whitelisted command JSON
- Voice responses via `pyttsx3`
- Native macOS UI using PySide6 (status bar / menu bar icon + small window)
- Local safe commands:
  - OPEN_APP (Safari, Chrome, Calculator)
  - OPEN_FOLDER (any path under user's home, resolved safely)
  - SCREENSHOT (saved to Desktop with timestamp)
  - SHOW_NOTIFICATION (macOS notification)
  - SHOW_ALERT (modal alert window)
  - CHAT (non-action informational response)
- Secure command whitelist & schema validation
- Packaging via `py2app` (instructions below)

## Security Notes
- Only interprets commands if Gemini output validates against allowed schema.
- Paths for OPEN_FOLDER are restricted to inside the user's HOME directory.
- No arbitrary shell execution.

## Directory Structure
```
jarvis_app/
  main.py
  gemini_client.py
  command_executor.py
  wake_listener.py
  ui.py
  requirements.txt
  build_app.sh
  setup.py
  README.md
```

## Installation (Development)
1. Python 3.11+ recommended (ensure Xcode CLT installed):
   ```bash
   xcode-select --install || true
   ```
2. Create & activate virtual environment:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   ```
3. Upgrade pip & install requirements:
   ```bash
   pip install --upgrade pip wheel
   pip install -r requirements.txt
   ```
4. Export Gemini API key (do NOT hardcode in code for production):
   ```bash
   export GEMINI_API_KEY="YOUR_KEY_HERE"
   ```

## Running
```bash
python main.py
```
A menu bar icon (🤖) appears. Use "Start Listening". Say "Hey Jarvis" followed by your command.

## Whitelisted Command JSON Format
The Gemini system prompt forces replies in JSON only:
```json
{
  "command": "OPEN_APP" | "OPEN_FOLDER" | "SCREENSHOT" | "SHOW_NOTIFICATION" | "SHOW_ALERT" | "CHAT",
  "arguments": { ... },
  "spoken_response": "string the assistant will say back"
}
```
Arguments per command:
- OPEN_APP: {"app": "Safari" | "Google Chrome" | "Calculator"}
- OPEN_FOLDER: {"folder": "Documents/Projects"} (relative to HOME or absolute inside HOME)
- SCREENSHOT: {} (no args)
- SHOW_NOTIFICATION: {"title": "...", "message": "..."}
- SHOW_ALERT: {"title": "...", "message": "..."}
- CHAT: {"message": "..."}

## Packaging with py2app
1. Ensure you are on macOS (ARM64 or x86_64). Activate venv.
2. Install py2app (already in requirements):
   ```bash
   pip install py2app
   ```
3. Build the app:
   ```bash
   python setup.py py2app
   ```
4. Resulting app appears in `dist/JarvisAssistant.app`.
5. First launch may be blocked. Right-click > Open.

## Microphone & Accessibility Permissions
- On first microphone access macOS prompts for permission. If not:
  System Settings > Privacy & Security > Microphone > enable for "JarvisAssistant".
- For controlling UI (open apps, notifications) also ensure:
  - Automation / Accessibility: System Settings > Privacy & Security > Accessibility > add the built app.
  - Screen Recording (for screenshots using `screencapture`): add permission if prompted.

## Distribution
Zip the contents of the `dist` folder.

## Troubleshooting
- If PyAudio fails: `brew install portaudio` then reinstall pyaudio.
- If menu bar icon missing, ensure emoji support; otherwise replace with template icon.

## Disclaimer
API key should be stored in macOS Keychain or environment variable; never commit it.

