@echo off
echo Fio Tech - iniciando API
cd /d "%~dp0backend"
if not exist .venv (py -m venv .venv)
call .venv\Scripts\activate.bat
pip install -r requirements.txt
start "Fio Tech - API" cmd /k "call .venv\Scripts\activate.bat && uvicorn main:app --reload"
cd /d "%~dp0frontend"
call npm install
start "Fio Tech - Interface" cmd /k "npm run dev"
echo Abra http://localhost:5173 no navegador quando os dois servidores estiverem prontos.
pause
