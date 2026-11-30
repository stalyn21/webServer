# webServer

[![CI](https://github.com/stalyn21/webServer/actions/workflows/ci.yml/badge.svg)](https://github.com/stalyn21/webServer/actions/workflows/ci.yml)
[![Licencia: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**[English version](README.md)**

API REST de autenticación y gestión de usuarios, hecha con TypeScript, Express 5 y MongoDB.

## Características

- Registro, login, cambio de contraseña y acceso por roles (`user`, `admin`)
- JWT de corta duración, revocados al cambiar la contraseña o el rol, o al eliminar al usuario
- Validación estricta con Zod: se rechazan los campos desconocidos
- Límite de peticiones, cabeceras de seguridad, lista de orígenes CORS y logs estructurados sin tokens
- Health checks, apagado controlado e imagen Docker sin root
- Tests de integración contra un proceso real de MongoDB

## Arquitectura

```mermaid
flowchart LR
  Cliente --> MW[Helmet · CORS · límite JSON]
  MW --> Auth["/api/v1/auth"]
  MW --> Users["/api/v1/users"]
  Auth --> RL[Límite de peticiones] --> Service[AuthService]
  Users --> Guard[Token y rol] --> Model[Modelo User]
  Service --> Model --> DB[(MongoDB)]
```

```
src/
├── config/       Validación del entorno
├── lib/          Errores y logger
├── middleware/   Autorización y manejo de errores
├── modules/      auth y users
├── scripts/      Creación del administrador
├── app.ts        Aplicación Express
└── server.ts     Arranque y apagado
tests/            Tests de integración
```

## Inicio rápido

Requiere Node.js 22 o superior y Docker.

```bash
git clone https://github.com/stalyn21/webServer.git
cd webServer
cp .env.example .env
sed -i "s/^JWT_SECRET=.*/JWT_SECRET=$(openssl rand -hex 32)/" .env
```

**Con Docker:**

```bash
docker compose up --build -d
curl http://localhost:7070/health/ready
```

**Desarrollo local:**

```bash
docker compose up -d mongo
npm ci
npm run dev
```

### Crear el primer administrador

El registro siempre crea usuarios normales. Para crear un administrador:

```bash
read -rsp 'Contraseña: ' ADMIN_PASSWORD && export ADMIN_PASSWORD
docker compose exec -e ADMIN_EMAIL=admin@example.com -e ADMIN_PASSWORD api npm run seed:admin
unset ADMIN_PASSWORD
```

## API

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| `POST` | `/api/v1/auth/register` | Público | Crear una cuenta |
| `POST` | `/api/v1/auth/login` | Público | Obtener un token |
| `GET` | `/api/v1/auth/me` | Autenticado | Usuario actual |
| `PUT` | `/api/v1/auth/password` | Autenticado | Cambiar la contraseña propia |
| `GET` | `/api/v1/users?page=1&limit=20` | Admin | Listar usuarios |
| `GET` | `/api/v1/users/:id` | Propio o admin | Ver un usuario |
| `PATCH` | `/api/v1/users/:id` | Propio o admin | Editar nombre o correo |
| `PUT` | `/api/v1/users/:id/role` | Admin | Cambiar el rol de otro usuario |
| `DELETE` | `/api/v1/users/:id` | Admin | Eliminar a otro usuario |
| `GET` | `/health/live`, `/health/ready` | Público | Health checks |

```bash
curl -X POST http://localhost:7070/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"firstName":"Ada","lastName":"Lovelace","email":"ada@example.com","password":"correct-horse-battery"}'
```

Todos los errores usan el mismo formato:

```json
{ "error": { "code": "FORBIDDEN", "message": "You are not allowed to perform this action" } }
```

## Configuración

| Variable | Por defecto | Descripción |
|---|---|---|
| `MONGODB_URI` | obligatoria | Cadena de conexión a MongoDB |
| `JWT_SECRET` | obligatoria | Mínimo 32 caracteres |
| `JWT_EXPIRES_IN_SECONDS` | `900` | Duración del token |
| `PORT` | `7070` | Puerto HTTP |
| `BCRYPT_ROUNDS` | `12` | Costo del hash de contraseñas |
| `CORS_ORIGINS` | vacío | Orígenes permitidos, separados por comas |
| `TRUST_PROXY_HOPS` | `0` | Proxies inversos de confianza |
| `AUTH_RATE_LIMIT` | `10` | Peticiones por IP cada 15 minutos, por proceso |
| `LOG_LEVEL` | `info` | Nivel de log |

## Desarrollo

```bash
npm run check          # lint, tipos, tests y build
npm run test:coverage  # reporte de cobertura
```

La primera ejecución de los tests descarga un binario de MongoDB.

## Limitaciones

- No se verifican los correos, ni hay recuperación de contraseña o refresh token.
- El límite de peticiones vive en memoria; con varias instancias hace falta un almacén compartido como Redis.
- El MongoDB de Compose no tiene autenticación y es solo para uso local.
- En producción, usa HTTPS mediante un proxy inverso.

## Licencia

[MIT](LICENSE)
