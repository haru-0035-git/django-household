## Stack

- Frontend: React (TypeScript)
- Backend: Django
- Auth: Django session auth

## Overview

This is a simple household ledger app. Signup is intentionally disabled. You use a single preconfigured account and log in to manage your own data.

## Why split Compose files

Development and production need different container behavior.

- Development needs the Vite dev server, Django `runserver`, bind mounts, and hot reload
- Production needs built static assets, `gunicorn`, and fewer exposed ports

This repository uses separate files.

- `compose.yaml`: development
- `compose.prod.yaml`: production

## Setup

Create `.env` in the repository root from `.env.example`.

```dotenv
HOUSEHOLD_USERNAME=your-name
HOUSEHOLD_PASSWORD=change-this-password
```

The user is created or updated automatically at startup by `python manage.py bootstrap_user`.

## Development

```powershell
docker compose up --build
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:8000`

Stop:

```powershell
docker compose down
```

## Production-style run

```powershell
docker compose -f compose.prod.yaml up --build -d
```

- App: `http://localhost:8081`
- Backend is only reachable from the frontend container

Stop:

```powershell
docker compose -f compose.prod.yaml down
```
