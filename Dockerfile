# Bharat Voice Sahayak: zero npm dependencies, so there is no install step.
FROM node:20-alpine

ENV NODE_ENV=production \
    PORT=3000 \
    STORE_PATH=/app/data/store.json

WORKDIR /app
COPY package.json ./
COPY src ./src

# The store directory must be writable by the non-root user. On most hosts this disk is ephemeral:
# the JSON store resets when the container is replaced (mount a volume if you need it to persist).
RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1

CMD ["node", "src/server.js"]
