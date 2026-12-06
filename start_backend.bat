@echo off
title SDCMMS Django Backend (XAMPP MySQL)
echo Starting SDCMMS Django REST API on http://127.0.0.1:8000 ...
echo Make sure XAMPP MySQL (port 3306) is running first!
cd /d "%~dp0backend"
python manage.py migrate
python manage.py seed_sdcmms
python manage.py runserver 127.0.0.1:8000
pause
