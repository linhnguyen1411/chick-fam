# Build context must be monorepo root (farm-game/)
FROM node:20-alpine AS build

WORKDIR /app

RUN corepack enable

COPY package.json pnpm-workspace.yaml ./
COPY tsconfig.base.json ./
COPY packages/types ./packages/types
COPY packages/api-client ./packages/api-client
COPY apps/game ./apps/game

RUN pnpm install

RUN pnpm --filter @farm-game/api-client run generate
RUN pnpm --filter @farm-game/game exec vite build

FROM nginx:1.27-alpine

COPY apps/game/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/game/dist /usr/share/nginx/html

EXPOSE 80
