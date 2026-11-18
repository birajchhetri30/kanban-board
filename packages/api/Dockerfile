# syntax=docker/dockerfile:1
# API image. Build from the repository root:
#   docker build -f packages/api/Dockerfile .

# ---- 1. Build: install everything, compile shared and api ----
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/api/package.json packages/api/
COPY packages/client/package.json packages/client/
# --ignore-scripts: the root postinstall builds shared, but its sources aren't copied yet.
RUN npm ci --ignore-scripts
COPY packages/shared packages/shared
COPY packages/api packages/api
RUN npm run build -w @kanban/shared && npm run build -w @kanban/api

# ---- 2. Production dependencies only (no test or build tools) ----
FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/api/package.json packages/api/
COPY packages/client/package.json packages/client/
RUN npm ci --omit=dev --ignore-scripts --workspace @kanban/api \
  && mkdir -p packages/api/node_modules

# ---- 3. Runtime: compiled code + production dependencies, run as a non-root user ----
FROM node:26-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/api/node_modules ./packages/api/node_modules
COPY --from=build /app/packages/shared/package.json ./packages/shared/
COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --from=build /app/packages/api/package.json ./packages/api/
COPY --from=build /app/packages/api/dist ./packages/api/dist
WORKDIR /app/packages/api
USER node
EXPOSE 3000
# Apply pending migrations, then start the server (exec: Node gets the stop signal).
CMD ["sh", "-c", "node dist/database/migrate.js && exec node dist/main.js"]
