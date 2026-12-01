# Stage 1: Build & TypeScript compilation
FROM node:22-alpine@sha256:c610fcdfb1d5b4740dd70c284ed3cb16bb857e0f7166196e36a5501df7a3aa32 AS builder
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma/
RUN npm ci
COPY . .
RUN npx prisma generate
RUN npm run build

# Stage 2: Production dependencies & Prisma CLI
FROM node:22-alpine@sha256:c610fcdfb1d5b4740dd70c284ed3cb16bb857e0f7166196e36a5501df7a3aa32 AS dependencies
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma/
RUN npm ci
RUN npx prisma generate
RUN npm prune --omit=dev

# Stage 3: Minimal Production Runtime
FROM node:22-alpine@sha256:c610fcdfb1d5b4740dd70c284ed3cb16bb857e0f7166196e36a5501df7a3aa32 AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# Pre-create uploads directory with non-root ownership
RUN mkdir -p /app/uploads && chown -R node:node /app

# Copy pruned production dependencies from dependencies stage
COPY --from=dependencies --chown=node:node /app/node_modules ./node_modules

# Copy Prisma CLI and its bin from builder so 'npx prisma migrate deploy' works in production
COPY --from=builder --chown=node:node /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder --chown=node:node /app/node_modules/.bin ./node_modules/.bin

# Copy compiled application code and Prisma schema/migrations
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/prisma ./prisma
COPY --from=builder --chown=node:node /app/package.json ./package.json

USER node

EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=5s --retries=3 --start-period=15s \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.status < 400 ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/main"]
