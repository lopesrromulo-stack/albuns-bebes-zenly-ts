FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY index.html tsconfig.json ./
COPY src/ ./src/
COPY public/ ./public/
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY --chown=node:node server.mjs ./
COPY --from=build --chown=node:node /app/dist/ ./dist/
RUN mkdir -p orders && chown node:node orders
USER node
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "server.mjs"]
