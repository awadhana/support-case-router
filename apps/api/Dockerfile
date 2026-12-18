# Build context is the repo root, so npm workspaces and the lockfile resolve.
FROM node:24-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/routing/package.json packages/routing/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY packages/routing packages/routing
COPY apps/api apps/api
RUN npm run build -w @scr/routing -w @scr/api && npm prune --omit=dev

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=build /repo/package.json ./
COPY --from=build /repo/node_modules node_modules
# The routing engine is a workspace package: node_modules links to it, so ship its build too.
COPY --from=build /repo/packages/routing/package.json packages/routing/
COPY --from=build /repo/packages/routing/dist packages/routing/dist
COPY --from=build /repo/apps/api/package.json apps/api/
COPY --from=build /repo/apps/api/dist apps/api/dist
COPY --from=build /repo/apps/api/migrations apps/api/migrations
COPY seed seed
USER node
EXPOSE 3000
CMD ["node", "apps/api/dist/server.js"]
