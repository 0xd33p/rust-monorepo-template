# syntax=docker/dockerfile:1
FROM oven/bun:1.5.0-slim AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM caddy:2.11.9-alpine AS runtime
COPY --from=build /app/dist /srv
COPY Caddyfile /etc/caddy/Caddyfile
ENV SITE_ADDRESS=localhost \
    API_UPSTREAM=http://backend:3000
EXPOSE 80 443 8080
