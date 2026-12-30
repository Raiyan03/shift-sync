

# Shift Sync

## Overview

**Shift Sync** is an intelligent and dynamic employee scheduling solution designed to simplify the complex task of workforce management. By leveraging cutting-edge technologies like Next.js, Neon PostgreSQL, and OR-Tools, Shift Sync automates schedule generation based on employee preferences while allowing managers to make final adjustments with ease. Whether you need to accommodate full-time and part-time staff or prioritize supervisors, Shift Sync has you covered.

## Index

- [Video Demo](#video-demo)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [System Design](#system-design)
- [Installation](#installation)
- [Usage](#usage)
- [Microservices](#microservices)

## Video Demo


https://github.com/user-attachments/assets/e5476976-f99e-4447-b05e-c7018af8a68e


## Features

- **Employee Portal**: Employees can log in, set their working preferences, and view published schedules.
- **Manager Portal**: Managers can set available schedules, generate optimized schedules, make final adjustments, and publish the schedule.
- **Automated Scheduling**: Utilizes OR-Tools in a FastAPI microservice to create optimal schedules based on various constraints.
- **Persistence**: PostgreSQL stores published schedules.

## Tech Stack

![Untitled-2024-08-18-1604](https://github.com/user-attachments/assets/47f6fb96-65c4-4a5e-84c7-8c0b9db14adf)

- **Frontend**: Next.js (React)
- **Backend**: Next.js API Routes
- **Microservice**: FastAPI (Python) with OR-Tools
- **Database**: Neon PostgreSQL with Prisma 8

### Database access

The application uses the typed Prisma client in `prisma/db.ts`. The `pg` pool supplies connections to Prisma. Queries use `db.orm.public` or the transaction's `tx.orm.public`. For example, publishing locks the organization, checks the draft and replaces assignments inside one transaction. An overlap rolls back the entire publication.

The standalone scripts use SQL to verify the Neon branch, check persisted results independently and remove test records. To run the integration test, start FastAPI locally, build the app with `npm run build`, then run `node --env-file=.env scripts/test-neon.mjs <development-branch-id> --live`. The test creates a temporary organization and removes it afterward.

## System Design

![System Design](https://github.com/user-attachments/assets/851c1e58-3fb8-4f9e-bb59-85e66b5be3fa)

### System Workflow

- **Employee Portal**: Employees log in and set their working preferences.
- **Manager Portal**: Managers define available schedules.
- **Schedule Generation**: Manager clicks 'Generate,' triggering an API call to the Next.js backend.
- **Data Processing**: Next.js backend sends employee data to the FastAPI microservice.
- **Optimization**: FastAPI microservice generates an optimized schedule considering constraints.
- **Final Adjustments**: The generated schedule is returned to the frontend, where managers can make final tweaks.
- **Publishing**: Once finalized, the schedule is saved to Neon PostgreSQL and visible when employees load their dashboard.

## Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/Raiyan03/shift-sync.git
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Use Node 24.11+ on the 24.x line. Copy `.env.example` to `.env`. Set a private, random `AUTH_SECRET`, pooled `DATABASE_URL` and direct `DIRECT_URL` for the same Neon development branch. Keep the URLs server-side.
   - Run `node --env-file=.env scripts/check-neon.mjs <development-branch-id>` to check both connections. Replace the placeholder with the branch ID from Neon.
   - Run `npm run contract:emit`. Only on a new empty database, preview `npx prisma db init --dry-run` before running `npx prisma db init`. For an existing database use `npx prisma db verify`.
   - Set `SCHEDULER_URL` to the FastAPI service origin. The local default is `http://127.0.0.1:8000`.
4. Start the Next.js development server:
   ```bash
   npm run dev
   ```

## Usage

1. **Employee Login**: Employees log in and update their work preferences.
2. **Manager Setup**: Managers log in to view available schedules and click 'Generate' to create a new schedule.
3. **Schedule Adjustment**: Managers can adjust individual shifts before publishing.
4. **Publishing**: Finalized schedules are saved and shared with employees via Neon PostgreSQL.

## Microservices

The [FastAPI scheduling service](https://github.com/Raiyan03/OR) runs separately. The dashboard uses the Monday-first /undistributed-schedule endpoint. It sends per-shift availability, actual intervals and individual weekly limits. The solver prioritizes coverage and treats minimum hours as targets. Drafts may have openings. Publication requires full coverage and rechecks availability, overlap and weekly maximums. Budget columns are reserved for future use.

## Development checks

Run `npm run build`, then `node --env-file=.env scripts/test-neon.mjs <development-branch-id>`. This integration test starts a local Next.js server and a simulated scheduler, creates a temporary organization in the specified development database, and removes its test records. Do not run against production.
