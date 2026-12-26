# Local release-candidate deployment

`docker compose up --build` starts an isolated MongoDB replica set, the TypeScript API, the FastAPI receipt service, and an Nginx same-origin frontend at `http://localhost:8080`.

The Compose database is disposable development infrastructure. It is not Atlas, and no production data should be mounted into it. The API readiness endpoint reports `mongodb` only after the Mongoose connection is ready; demo and test modes report distinct `demo` and `test` modes.

For production, terminate HTTPS before Nginx, set secure cookie configuration, provide secrets through the deployment secret manager, back up MongoDB before migrations, and review the migration dry-run output. No cloud resources or public deployment are created by this repository.
