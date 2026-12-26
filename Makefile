COMPOSE = docker compose -f server-monitor/docker-compose.yml

ifeq ($(OS),Windows_NT)
    START_DOCKER = docker desktop start
    CLEAN = powershell -NoProfile -Command "Get-ChildItem server-monitor/api -Recurse -Force -Directory -Include __pycache__,.pytest_cache | Remove-Item -Recurse -Force"
else
    START_DOCKER =
    CLEAN = find server-monitor/api -type d \( -name __pycache__ -o -name .pytest_cache \) -prune -exec rm -rf {} +
endif

.PHONY: up down logs test clean

up:
	-$(START_DOCKER)
	$(COMPOSE) up --build -d
	curl -i --retry 15 --retry-delay 2 --retry-all-errors http://127.0.0.1:8080/health

down:
	$(COMPOSE) down

logs:
	$(COMPOSE) logs -f

test:
	$(COMPOSE) run --rm --no-deps -e PYTHONDONTWRITEBYTECODE=1 -v "$(CURDIR)/server-monitor/api:/src" -w /src api sh -c "pip install pytest httpx && python -m pytest -q -p no:cacheprovider"

clean:
	$(CLEAN)