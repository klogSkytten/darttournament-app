# Deployment

Use Docker Compose to orchestrate the system. Copy `.env.example` to `.env` and adjust the values for the deployment environment.

| System | Compose files | Images | Updates |
| --- | --- | --- | --- |
| Production | `compose.yml` | `latest` or a fixed version | manual |
| Testing | `compose.yml` + `compose.testing.yml` | `dev` | automatic via WUD |

## Production

```bash
docker compose pull
docker compose up -d
```

Set `IMAGE_TAG` in `.env` to a release version such as `1.0.0` to pin it (recommended). To roll back, set the previous version and run the same commands. A rollback does not revert database migrations.

## Testing

Add this line to `.env`, then run the same commands:

```bash
COMPOSE_FILE=compose.yml:compose.testing.yml
```

Point the WUD dockercompose trigger at `compose.testing.yml`, not at `compose.yml`.

## Publishing a release

1. Make sure the commit to release is on `main` and has been tested; the "Publish dev images" workflow does not run tests.
2. In GitHub, create a release for that commit with a new tag such as `v1.0.0`.
3. The "Publish release images" workflow runs all tests and pushes all four images as `1.0.0` and `latest`.

A release marked as pre-release (for example `v1.0.0-rc.1`) is published only under its version and leaves `latest` unchanged. `latest` always points to the most recently published regular release, even if it was created for an older commit.

## Dependencies

The images and workflows install with `npm ci`. After changing dependencies in a `package.json`, update and commit the matching `package-lock.json`.
