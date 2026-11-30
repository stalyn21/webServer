# webServer

[![CI](https://github.com/stalyn21/webServer/actions/workflows/ci.yml/badge.svg)](https://github.com/stalyn21/webServer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**[Versión en español](README.es.md)**

REST API for authentication and user management, built with TypeScript, Express 5 and MongoDB.

## Features

- Registration, login, password change and role-based access (`user`, `admin`)
- Short-lived JWTs, revoked when the password or role changes or the user is deleted
- Strict input validation with Zod: unknown fields are rejected
- Rate limiting, security headers, CORS allowlist and redacted structured logs
- Health checks, graceful shutdown and a non-root Docker image
- Integration tests against a real MongoDB process

## Architecture

```mermaid
flowchart LR
  Client --> MW[Helmet · CORS · JSON limit]
  MW --> Auth["/api/v1/auth"]
  MW --> Users["/api/v1/users"]
  Auth --> RL[Rate limit] --> Service[AuthService]
  Users --> Guard[Token and role checks] --> Model[User model]
  Service --> Model --> DB[(MongoDB)]
```

```
src/
├── config/       Environment validation
├── lib/          Errors and logger
├── middleware/   Authorization and error handling
├── modules/      auth and users
├── scripts/      Administrator creation
├── app.ts        Express application
└── server.ts     Startup and shutdown
tests/            Integration tests
```

## Quick start

Requires Node.js 22 or newer and Docker.

```bash
git clone https://github.com/stalyn21/webServer.git
cd webServer
cp .env.example .env
sed -i "s/^JWT_SECRET=.*/JWT_SECRET=$(openssl rand -hex 32)/" .env
```

**With Docker:**

```bash
docker compose up --build -d
curl http://localhost:7070/health/ready
```

**Local development:**

```bash
docker compose up -d mongo
npm ci
npm run dev
```

### Create the first administrator

Registration always creates regular users. Create an administrator with:

```bash
read -rsp 'Password: ' ADMIN_PASSWORD && export ADMIN_PASSWORD
docker compose exec -e ADMIN_EMAIL=admin@example.com -e ADMIN_PASSWORD api npm run seed:admin
unset ADMIN_PASSWORD
```

## API

| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/api/v1/auth/register` | Public | Create an account |
| `POST` | `/api/v1/auth/login` | Public | Get an access token |
| `GET` | `/api/v1/auth/me` | Authenticated | Current user |
| `PUT` | `/api/v1/auth/password` | Authenticated | Change own password |
| `GET` | `/api/v1/users?page=1&limit=20` | Admin | List users |
| `GET` | `/api/v1/users/:id` | Self or admin | Get a user |
| `PATCH` | `/api/v1/users/:id` | Self or admin | Update name or email |
| `PUT` | `/api/v1/users/:id/role` | Admin | Change another user's role |
| `DELETE` | `/api/v1/users/:id` | Admin | Delete another user |
| `GET` | `/health/live`, `/health/ready` | Public | Health checks |

```bash
curl -X POST http://localhost:7070/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"firstName":"Ada","lastName":"Lovelace","email":"ada@example.com","password":"correct-horse-battery"}'
```

Errors share one format:

```json
{ "error": { "code": "FORBIDDEN", "message": "You are not allowed to perform this action" } }
```

## Configuration

| Variable | Default | Description |
|---|---|---|
| `MONGODB_URI` | required | MongoDB connection string |
| `JWT_SECRET` | required | At least 32 characters |
| `JWT_EXPIRES_IN_SECONDS` | `900` | Token lifetime |
| `PORT` | `7070` | HTTP port |
| `BCRYPT_ROUNDS` | `12` | Password hashing cost |
| `CORS_ORIGINS` | empty | Allowed origins, comma-separated |
| `TRUST_PROXY_HOPS` | `0` | Trusted reverse proxies |
| `AUTH_RATE_LIMIT` | `10` | Requests per IP every 15 minutes, per process |
| `LOG_LEVEL` | `info` | Log level |

## Development

```bash
npm run check          # lint, types, tests and build
npm run test:coverage  # coverage report
```

The first test run downloads a MongoDB binary.

## Limitations

- Emails are not verified, and there is no password recovery or refresh token.
- Rate limits are kept in memory; several instances need a shared store such as Redis.
- The Compose MongoDB has no authentication and is meant for local use only.
- Use HTTPS through a reverse proxy in production.

## License

[MIT](LICENSE)
