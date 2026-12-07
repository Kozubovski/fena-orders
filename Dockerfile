FROM node:24-alpine AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter "@fena/api..." --filter "@fena/worker..."

COPY packages packages

FROM base AS api
COPY apps/api apps/api
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["node_modules/.bin/tsx", "src/server.ts"]

FROM base AS worker
COPY apps/worker apps/worker
WORKDIR /app/apps/worker
CMD ["node_modules/.bin/tsx", "src/index.ts"]
