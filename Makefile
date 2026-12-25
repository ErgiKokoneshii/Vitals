COMPOSE = docker compose -f server-monitor/docker-compose.yml

.PHONY: up down logs

up:
	-docker desktop start
	$(COMPOSE) up --build -d

down:
	$(COMPOSE) down

logs:
	$(COMPOSE) logs -f