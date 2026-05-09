SHELL := /bin/sh

.PHONY: dev migrate seed test down

dev:
	docker compose up --build

down:
	docker compose down

migrate:
	docker compose run --rm api sh -c "alembic upgrade head"

seed:
	docker compose run --rm api sh -c "python -m scripts.seed"

test:
	docker compose run --rm api sh -c "pytest"
	docker compose run --rm game sh -c "corepack enable && pnpm install && pnpm exec vitest run"

