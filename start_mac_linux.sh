#!/bin/sh
cd "$(dirname "$0")"
docker compose up -d --build && echo "Open http://localhost:8080"
