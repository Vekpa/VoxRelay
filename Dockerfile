FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
COPY calls-backend/package*.json ./calls-backend/
COPY ws-backend/package*.json ./ws-backend/
COPY dashboard/package*.json ./dashboard/
RUN for d in . calls-backend ws-backend dashboard; do npm ci --prefix "$d" --ignore-scripts --no-audit --no-fund || exit 1; done
COPY . .
RUN DATABASE_URL=postgresql://localhost/unused npm run db:generate && npm test && npm run build --prefix dashboard && mkdir -p call-records && chown -R node:node call-records dashboard/.next
ENV NODE_ENV=production
USER node
CMD ["node","calls-backend/app.js"]
