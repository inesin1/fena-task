# Fena Orders Assessment

## Status

Phases 1 through 4 are complete:

- domain model documented;
- npm monorepository created;
- Express API package created;
- React/Vite web package created;
- shared TypeScript package created;
- Prisma and PostgreSQL foundation created;
- Docker Compose configuration created.

The backend currently exposes the `/health` endpoint. Order functionality is implemented in subsequent phases.

## Monorepository structure

```text
apps/
  api/       Express, TypeScript and Prisma
  web/       React, TypeScript and Vite
packages/
  shared/    Shared public types
docs/
```

## Requirements

- Node.js 20 or newer;
- npm 10 or newer;
- Docker Desktop or a local PostgreSQL 17 instance.

## Local setup

```bash
cp .env.example .env
npm install
docker compose up -d postgres
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

The web application will be available at `http://localhost:5173`.

The API will be available at `http://localhost:3001`.

## Database commands

```bash
npm run db:generate
npm run db:migrate
npm run db:seed
npm run db:studio
```

The seed includes:

- `alice@example.com`, GB/GBP;
- `sean@example.com`, IE/EUR;
- furniture and electronics products;
- valid and expired coupon examples.

Docker is required for the PostgreSQL container. If Docker is unavailable, configure `DATABASE_URL` for a local PostgreSQL instance.

## Build and test

```bash
npm run build
npm test
```

## Public content language

All public documentation, code comments and AI interaction summaries in this repository must be written in English.
