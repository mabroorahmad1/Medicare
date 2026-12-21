<div align="center">

<!-- Animated Header Banner -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0D332A,50:163B35,100:1F6254&height=210&section=header&text=Medicare&fontSize=72&fontColor=ffffff&fontAlignY=38&desc=Clinical%20Appointment%20Booking%20Platform&descAlignY=62&descSize=20&animation=fadeIn" width="100%" alt="Medicare Banner"/>

<!-- Animated Typing Tagline -->
<a href="#-overview">
  <img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=500&size=20&duration=3200&pause=1000&color=2E8B78&center=true&vCenter=true&multiline=false&width=760&height=42&lines=Guaranteed+care%2C+zero+double+bookings.;Atomic+MongoDB+Transactions+%2B+FastAPI+Async+API;Role-Based+Portals+for+Patients%2C+Staff+%26+Admins;Production-Ready+%26+Pre-Configured+for+Vercel" alt="Medicare animated tagline" />
</a>

<p>
  <img src="https://img.shields.io/badge/Python-3.12+-163B35?style=for-the-badge&logo=python&logoColor=white" alt="Python 3.12+"/>
  <img src="https://img.shields.io/badge/FastAPI-0.115+-1F6254?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI"/>
  <img src="https://img.shields.io/badge/MongoDB-7.0+-0D332A?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB"/>
  <img src="https://img.shields.io/badge/React-19-163B35?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19"/>
  <img src="https://img.shields.io/badge/TypeScript-6.0-1F6254?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript"/>
  <img src="https://img.shields.io/badge/Vite-8.3-0D332A?style=for-the-badge&logo=vite&logoColor=FFD62E" alt="Vite"/>
  <img src="https://img.shields.io/badge/Deploy-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Vercel"/>
</p>

<p>
  <a href="#-overview">Overview</a> •
  <a href="#-key-features">Features</a> •
  <a href="#-architecture">Architecture</a> •
  <a href="#-tech-stack">Tech Stack</a> •
  <a href="#-project-structure">Structure</a> •
  <a href="#-local-development">Local Setup</a> •
  <a href="#-deploy-to-vercel">Vercel Deploy</a>
</p>

</div>

<img src="./.github/assets/divider.svg" width="100%" alt="" />

## 🩺 Overview

**Medicare** is a full-stack, multi-practitioner clinical appointment booking platform engineered for **strict double-booking prevention**, **role-based access control**, and **high-reliability scheduling**.

Built with an asynchronous **FastAPI** backend, **MongoDB** replica-set transactions, and a modern **React 19 + TypeScript** frontend, Medicare delivers dedicated, friction-free workflows for **Patients**, **Staff / Practitioners**, and **Administrators** — ready to deploy as two independent **Vercel** projects.

<img src="./.github/assets/divider.svg" width="100%" alt="" />

## ✨ Key Features

| Capability | Description |
| :--- | :--- |
| **Zero Double Bookings** | Discrete slot hold keys enforced by a **unique MongoDB index** inside multi-document ACID transactions — race conditions are physically impossible. |
| **Role-Based Portals** | Dedicated interfaces and route guards for **Patients** (`/book`), **Staff / Practitioners** (`/staff`), and **Administrators** (`/admin`). |
| **Smart Availability Engine** | Weekly recurring schedules, configurable slot durations, lead-time checks, booking horizon caps, and cancellation cutoffs. |
| **Transactional Email Outbox** | Asynchronous confirmation, provider alert, and cancellation emails via SMTP using plain-text + HTML templates with anti-spam RFC headers. |
| **Idempotent Writes** | User-scoped idempotency keys ensure retries never create duplicate appointments. |
| **Security-First Design** | Argon2id password hashing, JWT sessions (`HttpOnly` cookies, up to 24h), CSRF double-submit tokens, token revocation TTL index, login throttling, SlowAPI rate limiting (Redis with in-memory fallback), strict CORS allowlists, and security headers. |
| **Vercel Serverless Ready** | Pre-configured `vercel.json` for both `backend/` (FastAPI ASGI entrypoint) and `frontend/` (Vite SPA + security headers + immutable asset caching). |

<img src="./.github/assets/divider.svg" width="100%" alt="" />

## 🏗 Architecture

```mermaid
flowchart LR
    P["Patient / Staff / Admin\nBrowser (React 19 + Vite)"]
    FE["Vercel Frontend\nSPA + Static Assets"]
    BE["Vercel Backend\nFastAPI ASGI (api/index.py)"]
    DB[("MongoDB Atlas\nReplica Set + Transactions")]
    RD[("Redis (Optional)\nRate Limiting")]
    EM["Email Outbox Worker\nSMTP (aiosmtplib)"]

    P --> FE
    P -- "HTTPS + HttpOnly JWT\n+ CSRF Header" --> BE
    BE -- "ACID Txns + Unique\nSlot Hold Keys" --> DB
    BE -. "Fallback: In-Memory" .-> RD
    BE -- "Enqueue Event" --> DB
    EM -- "Poll & Deliver" --> DB
```

<img src="./.github/assets/divider.svg" width="100%" alt="" />

## 🛠 Tech Stack

<table>
  <thead>
    <tr>
      <th>Layer</th>
      <th>Technologies</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Backend</strong></td>
      <td>Python 3.12+ • FastAPI • Pydantic v2 • PyMongo Async API • Argon2id • PyJWT • aiosmtplib • SlowAPI • Jinja2</td>
    </tr>
    <tr>
      <td><strong>Database & Cache</strong></td>
      <td>MongoDB 7.0+ (Replica Set / Atlas required for transactions) • Redis 5+ (optional, automatic in-memory fallback)</td>
    </tr>
    <tr>
      <td><strong>Frontend</strong></td>
      <td>React 19 • TypeScript • Vite 8 • React Router 7 • TanStack Query 5 • React Hook Form • Zod • Lucide Icons • Geist & Instrument Serif fonts</td>
    </tr>
    <tr>
      <td><strong>Quality & CI</strong></td>
      <td>GitHub Actions • Ruff • mypy • pytest & pytest-asyncio • oxlint</td>
    </tr>
    <tr>
      <td><strong>Deployment</strong></td>
      <td>Vercel (separate <code>backend/</code> FastAPI & <code>frontend/</code> Vite projects)</td>
    </tr>
  </tbody>
</table>

<img src="./.github/assets/divider.svg" width="100%" alt="" />

## 👥 Roles & Capabilities

| Role | Route | Permissions |
| :--- | :--- | :--- |
| **Patient** (`patient` / `customer`) | `/book/*` | Browse services & practitioners, view live slot availability, book visits, view and cancel personal appointments, manage account details. |
| **Staff / Practitioner** (`staff`) | `/staff/*` | View clinic appointments & calendar, manage availability schedules, update appointment statuses with audit notes. |
| **Administrator** (`admin`) | `/admin/*` | Full staff access plus managing clinical services, care team practitioners, staff accounts, roles, and password resets. |

<img src="./.github/assets/divider.svg" width="100%" alt="" />

## 📂 Project Structure

```text
Medicare/
├─ backend/
│  ├─ api/
│  │  └─ index.py                 # Vercel serverless ASGI entrypoint
│  ├─ app/
│  │  ├─ api/v1/                  # Auth, Catalogue, Availability, Appointments, Staff routers & schemas
│  │  ├─ core/                    # Config, MongoDB connection/indexes, security, rate limiting
│  │  ├─ workers/                 # Asynchronous email outbox worker (HTML + plain-text)
│  │  └─ main.py                  # FastAPI app, middleware, CORS, probes (/health, /ready)
│  ├─ scripts/                    # create_admin.py, ensure_indexes.py, seed.py
│  ├─ tests/
│  │  ├─ unit/                    # Health, CORS, env parsing, validation unit tests
│  │  └─ api/                     # Live RBAC & staff integration tests
│  ├─ .env.example                # Backend environment variable template
│  ├─ pyproject.toml              # Project metadata, ruff, mypy, pytest config
│  ├─ requirements.txt            # Production & test dependencies
│  └─ vercel.json                 # Vercel FastAPI configuration
├─ frontend/
│  ├─ public/                     # Brand SVG/PNG logos & favicon
│  ├─ src/
│  │  ├─ api/                     # Fetch client with CSRF & error sanitization
│  │  ├─ components/              # Shared UI primitives & responsive toolbar
│  │  ├─ features/
│  │  │  ├─ admin/                # Admin & Staff management modules
│  │  │  └─ patient/              # Booking wizard, appointments list, profile
│  │  ├─ lib/                     # Utility helpers
│  │  ├─ pages/                   # AuthPage, PatientPage, AdminPage
│  │  └─ types/                   # Shared TypeScript interfaces
│  ├─ .env.example                # Frontend environment variable template
│  ├─ index.html                  # App metadata & Medicare title
│  ├─ package.json                # Scripts & dependencies (medicare-frontend)
│  ├─ vercel.json                 # Vercel Vite SPA, cache & security headers
│  └─ vite.config.ts              # Vite build & local API proxy config
├─ .github/
│  ├─ assets/
│  │  └─ divider.svg              # Animated section divider for README
│  └─ workflows/
│     └─ ci.yml                   # Backend (Ruff, mypy, pytest) & Frontend (lint, build) CI
└─ README.md
```

<img src="./.github/assets/divider.svg" width="100%" alt="" />

## 🔌 API Overview

All API endpoints are versioned under `/api/v1` (with `/v1` alias for compatibility).

| Group | Base Path | Key Endpoints |
| :--- | :--- | :--- |
| **System** | `/` | `GET /health` • `GET /ready` • `GET /api` |
| **Auth** | `/api/v1/auth` | `POST /register` • `POST /login` • `POST /logout` • `GET /me` |
| **Catalogue** | `/api/v1` | Services & practitioners listing and admin CRUD |
| **Availability** | `/api/v1` | Weekly rules, dynamic slot calculation, schedule updates |
| **Appointments** | `/api/v1` | Patient booking & cancellation • Admin/Staff listing & status transitions |
| **Staff** | `/api/v1/admin/staff` | Admin staff account creation, role management, password reset, deletion |

<img src="./.github/assets/divider.svg" width="100%" alt="" />

## 💻 Local Development

### Prerequisites
- **Python 3.12+**
- **Node.js 20+**
- **MongoDB 7.0+** replica set or **MongoDB Atlas** cluster (required for transactions)

### 1. Start the Backend
```bash
cd backend
python -m venv .venv

# Windows
.venv\Scripts\activate
# macOS / Linux
source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env   # Configure MONGO_URI and JWT_SECRET
uvicorn app.main:app --reload --port 8000
```

> **Tip:** To seed sample practitioners, services, and accounts (optional):
> ```bash
> # Ensure MONGO_URI, SEED_ADMIN_PASSWORD, SEED_STAFF_PASSWORD, SEED_PATIENT_PASSWORD are set
> python -m scripts.ensure_indexes
> python -m scripts.seed
> ```

### 2. Start the Frontend
```bash
cd frontend
npm install
npm run dev
```
The Vite dev server automatically proxies `/api` and `/health` to `http://127.0.0.1:8000`.

### 3. Run Tests & Checks
```bash
# Backend
cd backend
ruff check app tests
mypy app
pytest tests/unit -v

# Frontend
cd ../frontend
npm run lint
npm run build
```

<img src="./.github/assets/divider.svg" width="100%" alt="" />

## 🚀 Deploy to Vercel

Medicare deploys cleanly as **two separate Vercel projects** from the same repository.

### 1️⃣ Backend Project (`backend/`)
- **Root Directory:** `backend`
- **Framework Preset:** `FastAPI` *(pre-configured via `backend/vercel.json` and `backend/api/index.py`)*
- **Environment Variables** (*Project Settings → Environment Variables*):

| Variable | Required | Example / Notes |
| :--- | :---: | :--- |
| `APP_ENV` | ✅ | `production` |
| `MONGO_URI` | ✅ | MongoDB Atlas SRV URI (allow Vercel network access / `0.0.0.0/0`) |
| `MONGO_DB` | ✅ | `appointment_booking` (or your preferred database name) |
| `JWT_SECRET` | ✅ | Cryptographically random string (min 32 characters) |
| `JWT_EXPIRE_MINUTES` | Optional | `1440` (24 hours; default `30`) |
| `CORS_ORIGINS` | ✅ | Exact frontend URL, no trailing slash (e.g., `https://medicare.vercel.app`) |
| `COOKIE_SAMESITE` | Optional | `none` *(auto-enabled on Vercel for cross-origin auth cookies)* |
| `REDIS_URL` | Optional | Redis connection URL (falls back to in-memory limiter if omitted) |
| `SMTP_HOST` / `SMTP_PORT` | Optional | e.g., `smtp.gmail.com` / `587` |
| `SMTP_USER` / `SMTP_PASSWORD` | Optional | SMTP credentials for confirmation & cancellation emails |
| `SMTP_FROM_EMAIL` / `SMTP_FROM_NAME` | Optional | Sender address and `Medicare Appointments` |

### 2️⃣ Frontend Project (`frontend/`)
- **Root Directory:** `frontend`
- **Framework Preset:** `Vite` *(pre-configured via `frontend/vercel.json`)*
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:**

| Variable | Required | Example |
| :--- | :---: | :--- |
| `VITE_API_URL` | ✅ | `https://<your-backend-project>.vercel.app` *(no trailing slash)* |

### ✅ Post-Deploy Checklist
1. Confirm `GET https://<your-backend>.vercel.app/health` returns `{"status":"ok","service":"medicare-api"}`.
2. Confirm `GET https://<your-backend>.vercel.app/ready` returns `{"status":"ready","database":"connected",...}`.
3. Verify `CORS_ORIGINS` on the backend matches the exact frontend origin (no trailing slash).
4. Provision your initial admin user locally via `backend/scripts/create_admin.py` using your production `MONGO_URI`.

<img src="./.github/assets/divider.svg" width="100%" alt="" />

<div align="center">

**Medicare** — Engineered for reliable, zero-friction clinical scheduling.

<!-- Animated Footer Banner -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:1F6254,50:163B35,100:0D332A&height=120&section=footer&animation=fadeIn" width="100%" alt="Medicare Footer"/>

</div>
