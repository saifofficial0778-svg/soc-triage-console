FROM node:24-bookworm-slim AS backend
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM backend AS ui
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY config.json /app/
COPY backend/src/config.js /app/backend/src/
COPY frontend/index.html frontend/vite.config.js ./
COPY frontend/src ./src
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=backend /app/backend ./backend
COPY --from=ui /app/frontend/dist ./frontend/dist
COPY backend/src ./backend/src
COPY database/migrations ./database/migrations
COPY scripts/generate-*.mjs ./scripts/
COPY samples ./samples
COPY config.json ./
RUN mkdir -p /app/data && chown node:node /app/data
USER node
CMD ["node","backend/src/console.js"]
