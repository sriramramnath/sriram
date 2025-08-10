import os
import json
from typing import Dict, Any
# Updated to official google-generativeai library
import google.generativeai as genai

SYSTEM_PROMPT = """
You are a command planner for a local macOS voice assistant named Jarvis.
You MUST output ONLY strict JSON, NO markdown, NO commentary.
Schema:
{
  "command": "OPEN_APP" | "OPEN_FOLDER" | "SCREENSHOT" | "SHOW_NOTIFICATION" | "SHOW_ALERT" | "CHAT",
  "arguments": {OBJECT with needed fields},
  "spoken_response": "What Jarvis should say concisely"
}
Rules:
- If user wants to open Safari/Chrome/Calculator -> OPEN_APP with {"app": exact name}
- If user asks to open a folder (Documents, Desktop, etc.) -> OPEN_FOLDER with {"folder": path relative to user's home or safe subpath}
- If user wants a screenshot -> SCREENSHOT (no args)
- If user wants a notification -> SHOW_NOTIFICATION with title and message (short)
- If user wants an alert dialog -> SHOW_ALERT with title and message
- For general questions/conversation -> CHAT with {"message": answer}
- NEVER execute or suggest arbitrary shell commands.
- Do not invent commands.
- Keep spoken_response under 120 characters.
Return only valid JSON. If unsure respond with CHAT summarizing inability.
"""

ALLOWED_COMMANDS = {"OPEN_APP", "OPEN_FOLDER", "SCREENSHOT", "SHOW_NOTIFICATION", "SHOW_ALERT", "CHAT"}

class GeminiClient:
    def __init__(self, api_key: str | None = None, model: str = "gemini-1.5-flash"):
        api_key = api_key or os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("GEMINI_API_KEY not set")
        genai.configure(api_key=api_key)
        self.model = model
        self.gmodel = genai.GenerativeModel(model)

    def plan(self, user_text: str) -> Dict[str, Any]:
        try:
            response = self.gmodel.generate_content([
                SYSTEM_PROMPT,
                user_text
            ], generation_config={"temperature": 0.4})
            # Concatenate parts text
            raw_parts = []
            for cand in response.candidates or []:
                for part in cand.content.parts:
                    if getattr(part, 'text', None):
                        raw_parts.append(part.text)
            raw = "\n".join(raw_parts).strip() if raw_parts else getattr(response, 'text', '')
        except Exception as e:
            return {"command": "CHAT", "arguments": {"message": "Error contacting model."}, "spoken_response": str(e)}

        raw_str = raw.strip()
        if raw_str.startswith("```"):
            raw_str = raw_str.strip("`\n")
            if raw_str.lower().startswith("json"):
                raw_str = raw_str[4:].strip()
        try:
            data = json.loads(raw_str)
        except json.JSONDecodeError:
            return {"command": "CHAT", "arguments": {"message": raw_str[:400]}, "spoken_response": "I had trouble parsing that."}

        if not isinstance(data, dict):
            return {"command": "CHAT", "arguments": {"message": "Invalid format"}, "spoken_response": "I received invalid format."}
        cmd = data.get("command")
        if cmd not in ALLOWED_COMMANDS:
            data = {"command": "CHAT", "arguments": {"message": data.get("spoken_response") or "Unsupported command."}, "spoken_response": "I can answer that."}
        data.setdefault("arguments", {})
        data.setdefault("spoken_response", "Done.")
        return data
