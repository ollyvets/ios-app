.PHONY: dev build lint check clean test test-unit test-e2e test-ci format format-check typecheck supabase-up supabase-down seed-staging deploy-preview deploy-prod

# ---- Development ----
dev:
	npm run dev

build:
	npm run build

lint:
	npm run lint

format:
	npm run format

format-check:
	npm run format:check

typecheck:
	npx tsc --noEmit

# ---- Testing ----
test: test-unit

test-unit:
	npm run test

test-e2e:
	npm run test:e2e

test-ci: lint format-check typecheck test-unit test-e2e

# ---- Supabase (local dev) ----
supabase-up:
	npx supabase start

supabase-down:
	npx supabase stop

seed-staging:
	@echo "See docs/RUNBOOK.md for staging seed steps."
	@echo "Quick path: npx supabase db push --project-ref \$$SUPABASE_STAGING_REF && psql \$$STAGING_DB_URL -f tests/fixtures/seed.sql"

# ---- Aggregated quality gate ----
check: lint format-check typecheck test-unit build

# ---- Deploy (used by CI, documented here for local ops) ----
deploy-preview:
	@echo "Preview deploys run via GitHub Actions on PR open/update."
	@echo "Manual: firebase hosting:channel:deploy preview-\$$USER --expires 1d --project ibride-app"

deploy-prod:
	@echo "Production deploys run on push to main via GitHub Actions."
	@echo "Manual emergency deploy: npx supabase db push && npx supabase functions deploy --no-verify-jwt && npm run build && firebase deploy --only hosting --project ibride-app"

clean:
	rm -rf .next node_modules/.cache out coverage playwright-report test-results
