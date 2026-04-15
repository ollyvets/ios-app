.PHONY: dev build lint check clean

# Development
dev:
	npm run dev

build:
	npm run build

lint:
	npm run lint

check: lint build

clean:
	rm -rf .next node_modules/.cache

# Deploy (TBD — Vercel or Firebase)
# deploy:
# deploy-prod:
