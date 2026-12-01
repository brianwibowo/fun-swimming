FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci
COPY . .
RUN npm run build

FROM caddy:2-alpine AS web
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/web/dist /srv

FROM build AS api
RUN npm prune --omit=dev && chown -R node:node /app
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3100
CMD ["node","dist/api/main.js"]
