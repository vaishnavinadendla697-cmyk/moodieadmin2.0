@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
echo Starting the MoodieFoodie ADMIN app on http://localhost:3001
node backend.js
pause
