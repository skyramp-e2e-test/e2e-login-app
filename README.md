# Projects (e2e-login-app)

A small Express + PostgreSQL web app where **every page except the sign-in page needs a login**.
Test app for end-to-end testing; no real data.

## Sign-in

There is one user, the **admin**. The seed script (`scripts/seed.js`, run by the `seed` service in
docker-compose.yml before the app starts) creates or updates it from two variables:

| Variable | What | In GitHub |
| --- | --- | --- |
| `ADMIN_USERNAME` | the admin's username | repository variable |
| `ADMIN_PASSWORD` | the admin's password | repository secret |

Sign in at `/login` with those values. The seed refuses to run if either is missing.

## Run it

```sh
cp .env.example .env    # fill in ADMIN_USERNAME and ADMIN_PASSWORD
docker compose up --build
```

Open http://localhost:3000.

## Pages and API

| Path | Login? | What |
| --- | --- | --- |
| `GET /login`, `POST /login` | no | sign-in form (fields `username`, `password`) |
| `GET /projects` | yes | list and add projects |
| `GET /api/me` | yes | the signed-in user and role |
| `GET /api/projects`, `POST /api/projects` | yes | projects (`{"name": "..."}`; 400 without a name) |
| `POST /logout` | - | signs out |
| `GET /health` | no | 200 when up |

Without a login, pages redirect to `/login` and the API answers 401.
