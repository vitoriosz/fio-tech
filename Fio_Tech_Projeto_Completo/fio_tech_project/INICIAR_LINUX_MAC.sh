#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
cd backend
if [ ! -d .venv ]; then python3 -m venv .venv; fi
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload &
api_pid=$!
trap 'kill $api_pid 2>/dev/null || true' EXIT
cd ../frontend
npm install
npm run dev
