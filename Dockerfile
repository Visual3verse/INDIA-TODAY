# One-container build for Render (or any host that runs a single Docker web service).
# Local use still runs docker-compose.yml (nginx + api + postgres).

# 1) build the React pages
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# 2) the API, which also serves the built pages
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 APP_ROOT=/srv STATIC_DIR=/srv/static
WORKDIR /srv/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY data/competitor_sets.xlsx /srv/data/competitor_sets.xlsx
COPY --from=web /web/dist /srv/static
EXPOSE 8000
# Render sets PORT; 8000 elsewhere
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
