#!/bin/zsh
set -euo pipefail
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip wheel
pip install -r requirements.txt
pip install py2app
export GEMINI_API_KEY="REPLACE_WITH_KEY"
python setup.py py2app
open dist
