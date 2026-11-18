# syntax=docker/dockerfile:1
# Web client image: static files served by nginx, which also forwards API and socket
# traffic to the api service. Build from the repository root:
#   docker build -f packages/client/Dockerfile .

# ---- 1. Build the static files ----
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/api/package.json packages/api/
COPY packages/client/package.json packages/client/
RUN npm ci --ignore-scripts
COPY packages/shared packages/shared
COPY packages/client packages/client
RUN npm run build -w @kanban/shared && npm run build -w @kanban/client

# ---- 2. Serve them ----
FROM nginx:1.29-alpine
COPY packages/client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/packages/client/dist /usr/share/nginx/html
EXPOSE 80
