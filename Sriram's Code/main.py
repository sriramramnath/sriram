import os
import subprocess
import google.generativeai as genai
import pyfiglet
from termcolor import colored
import webbrowser
import json
import shutil
import datetime
import pyperclip
from tabulate import tabulate

genai.configure(api_key="AIzaSyBZwm4AOpDTnmF0LHzYpKz_4fON8fvqWpo")

clipboard_history = []

def save_clipboard():
    try:
        text = pyperclip.paste()
        clipboard_history.append(text)
        print(colored("📋 Clipboard saved.", "yellow"))
    except Exception as e:
        print(colored(f"❌ Clipboard error: {e}", "red"))

def show_clipboard():
    print(colored("📋 Clipboard History:", "yellow"))
    for i, item in enumerate(clipboard_history[-10:][::-1]):
        print(colored(f"{i+1}: {item}", "cyan"))

def window_control(action):
    try:
        if action == "center":
            subprocess.run(['osascript', '-e',
                'tell application "System Events" to tell process "Finder" to set position of front window to {100, 100}'])
            print(colored("🪟 Window centered.", "green"))
        elif action == "fullscreen":
            subprocess.run(['osascript', '-e',
                'tell application "System Events" to keystroke "f" using {control down, command down}'])
            print(colored("🖥️ Fullscreen toggle triggered.", "green"))
        else:
            print(colored("⚠️ Unsupported window action.", "red"))
    except Exception as e:
        print(colored(f"❌ Window control error: {e}", "red"))

def manage_snippet(action, text=None):
    if action == "save":
        with open("snippets.json", "a") as f:
            f.write(json.dumps({"snippet": text}) + "\n")
        print(colored("💾 Snippet saved.", "green"))
    elif action == "show":
        if os.path.exists("snippets.json"):
            with open("snippets.json", "r") as f:
                for line in f:
                    snippet = json.loads(line)
                    print(colored(f"📌 {snippet['snippet']}", "blue"))

def show_calendar():
    today = datetime.datetime.now().strftime("%Y-%m-%d")
    print(colored(f"📅 Showing calendar for {today} (stub)", "yellow"))

def system_control(action):
    action = action.strip().lower()
    if action == "volume up":
        subprocess.run(["osascript", "-e", "set volume output volume ((output volume of (get volume settings)) + 10)"])
        print(colored("🔊 Volume increased.", "green"))
    elif action.startswith("volume"):
        try:
            parts = action.split()
            if len(parts) > 1:
                volume_level = int(parts[1])
                if 0 <= volume_level <= 100:
                    subprocess.run(["osascript", "-e", f"set volume output volume {volume_level}"])
                    print(colored(f"🔉 Volume set to {volume_level}", "green"))
                else:
                    print(colored("❌ Volume must be between 0 and 100.", "red"))
            else:
                print(colored("❌ Invalid volume command.", "red"))
        except (ValueError, IndexError):
            print(colored("❌ Invalid volume command.", "red"))

def manage_tasks(action, task=None):
    if action == "add":
        with open("tasks.txt", "a") as f:
            f.write(task + "\n")
        print(colored("📝 Task added.", "green"))
    elif action == "show":
        if os.path.exists("tasks.txt"):
            with open("tasks.txt", "r") as f:
                print(colored("📋 Tasks:", "yellow"))
                print(f.read())

def open_app(app_name):
    try:
        subprocess.run(["open", "-a", app_name])
        print(colored(f"✅ Opened {app_name}", "green"))
    except Exception as e:
        print(colored(f"❌ Error: {e}", "red"))

def search_file(filename, directory="/Users"):
    for root, dirs, files in os.walk(directory):
        if filename in files:
            path = os.path.join(root, filename)
            subprocess.run(["open", path])
            print(colored(f"📂 Opened {filename}", "green"))
            return
    print(colored("❌ File not found.", "red"))

def web_search(query):
    url = f"https://www.google.com/search?q={query.replace(' ', '+')}"
    webbrowser.open(url)
    print(colored(f"🔍 Searching web for '{query}'", "blue"))

def run_script(command):
    try:
        result = subprocess.run(command, shell=True, capture_output=True, text=True)
        print(colored(f"💻 Output:\n{result.stdout}", "green"))
        if result.stderr:
            print(colored(f"⚠️ Error:\n{result.stderr}", "red"))
    except Exception as e:
        print(colored(f"❌ Script Error: {e}", "red"))

def process_with_gemini(command):
    model = genai.GenerativeModel("gemini-2.5-flash-lite")
    prompt = (
        f"You are the backend of a CLI tool. The user will input natural language.\n"
        f"Your job is to recognize what the user wants to do and output the exact CLI command that should be run. so if the user asks stuff like date, time or something use calendar show or if the suer asks for something elase see the commands below and do that if not then answer like a firend and roast them\n"
        f"Use only one of the following supported commands as output:\n"
        f"- open [app name] → to launch apps\n"
        f"- search [file name] → to find files\n"
        f"- search web [query] → to search the internet\n"
        f"- run [shell command] → to run terminal commands\n"
        f"- clipboard save → to save current clipboard\n"
        f"- clipboard show → to show clipboard history\n"
        f"- window center → to move a window\n"
        f"- window fullscreen → to fullscreen a window\n"
        f"- snippet save [text] → to save a code/text snippet\n"
        f"- snippet show → to show saved snippets\n"
        f"- calendar show → to show today’s date\n"
        f"- system volume up → to increase system volume\n"
        f"- system volume [0-100] → to set volume\n"
        f"- task add [text] → to create a task\n"
        f"- task show → to list all tasks\n"
        f"\n"
        f"If the user types a natural phrase like 'what’s the date', map it to 'calendar show'.\n"
        f"Do not explain. Only return the command to execute.\n"
        f"\n"
        f"User: {command}"
    )
    response = model.generate_content(prompt)
    parsed_command = response.text.strip()
    # If the response starts with a supported prefix, process as command
    if any(parsed_command.lower().startswith(prefix) for prefix in [
        "open ", "search ", "search web ", "run ",
        "clipboard", "window", "snippet", "calendar",
        "system volume", "task"
    ]):
        return parsed_command.lower()
    else:
        print(colored(f"🤖 {parsed_command}", "cyan"))
        return ""

def display_banner():
    os.system("clear")  # or "cls" on Windows
    banner = pyfiglet.figlet_format("Sriram CLI", font="ansi_shadow")
    print(colored(banner, "red"))

    suggestions = [
        ["Example", "Action"],
        ["open chrome", "Launch an app"],
        ["search notes.txt", "Find a file"],
        ["search web python tips", "Google something"],
        ["run ls -la", "Run shell command"],
        ["clipboard show", "See clipboard history"],
        ["task add homework", "Add a to-do"],
        ["calendar show", "Show today’s date"]
    ]

    print(colored("╔══════════════════════════════════════════════════════════╗", "red"))
    print(colored("║                 ⚡ Type a command below                  ║", "red"))
    print(colored("╚══════════════════════════════════════════════════════════╝", "red"))
    print(colored(tabulate(suggestions, headers="firstrow", tablefmt="fancy_grid"), "yellow"))

def main():
    display_banner()

    while True:
        try:
            typing_box = colored("╭─────────────────────────────────────────────╮", "magenta") + "\n"
            typing_box += colored("│ Type your command below: ", "magenta")
            command = input(typing_box)
            command = command.strip().lower()
            os.system("clear")
            display_banner()
            if command == "exit":
                print(colored("👋 Exiting Sriram CLI. Goodbye!", "cyan"))
                break
            ai_command = process_with_gemini(command)

            if ai_command.startswith("search web "):
                web_search(ai_command[11:])
            elif ai_command.startswith("open "):
                open_app(ai_command[5:])
            elif ai_command.startswith("search "):
                search_file(ai_command[7:])
            elif ai_command.startswith("run "):
                run_script(ai_command[4:])
            elif ai_command.startswith("clipboard save"):
                save_clipboard()
            elif ai_command.startswith("clipboard show"):
                show_clipboard()
            elif ai_command.startswith("window center"):
                window_control("center")
            elif ai_command.startswith("window fullscreen"):
                window_control("fullscreen")
            elif ai_command.startswith("snippet save "):
                manage_snippet("save", ai_command[13:])
            elif ai_command.startswith("snippet show"):
                manage_snippet("show")
            elif ai_command.startswith("calendar show"):
                show_calendar()
            elif ai_command.startswith("system volume up"):
                system_control("volume up")
            elif ai_command.startswith("system volume"):
                system_control(ai_command[7:])
            elif ai_command.startswith("task add "):
                manage_tasks("add", ai_command[9:])
            elif ai_command.startswith("task show"):
                manage_tasks("show")
            elif ai_command != "":
                print(colored("🤖 Gemini couldn't understand or perform the command.", "red"))
        except KeyboardInterrupt:
            print(colored("\n👋 Exiting Sriram CLI. Goodbye!", "cyan"))
            break
if __name__ == "__main__":
    main()