from setuptools import setup

APP = ['main.py']
APP_NAME = 'JarvisAssistant'
DATA_FILES = []
OPTIONS = {
    'argv_emulation': False,
    'plist': {
        'LSUIElement': True,  # menu bar app (no dock icon)
        'CFBundleName': APP_NAME,
        'CFBundleDisplayName': APP_NAME,
        'CFBundleIdentifier': 'com.example.jarvisassistant',
        'CFBundleVersion': '0.1.0',
        'NSMicrophoneUsageDescription': 'This app uses the microphone to listen for the wake word Hey Jarvis.',
        'NSSpeechRecognitionUsageDescription': 'Speech recognition is required to interpret voice commands.',
        'NSCameraUsageDescription': 'Screenshot capability may require screen access.',
        'NSAppleEventsUsageDescription': 'Needed to automate opening applications.'
    },
    'packages': [],
    'includes': [
        'speech_recognition', 'pyttsx3', 'google', 'google.genai'
    ],
    'excludes': ['tkinter'],
}

setup(
    app=APP,
    name=APP_NAME,
    data_files=DATA_FILES,
    options={'py2app': OPTIONS},
    setup_requires=['py2app'],
)
