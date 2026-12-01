# The app's image and the mock platform's (SPEC.md section 1, "Deployment"; section 12).
# Build with `--target app` or `--target mock-lti`; the mock is never in the app image.
# The app is the last stage, so a build with no target makes the app.

# Stage 1: build the web app, from the root lockfile with every dependency, development included.
# Every workspace's package.json is copied so that `npm ci` can check the lockfile.
FROM node:26.13.1-slim AS web
WORKDIR /build
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/cases/package.json packages/cases/
COPY packages/mock-lti/package.json packages/mock-lti/
COPY packages/model/package.json packages/model/
COPY packages/rules/package.json packages/rules/
RUN npm ci
COPY packages/cases/ packages/cases/
COPY packages/model/ packages/model/
COPY packages/rules/ packages/rules/
COPY apps/web/ apps/web/
RUN npm run build --workspace @diagramble/web

# Stage 2: install only what the server needs at run time.
FROM node:26.13.1-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/cases/package.json packages/cases/
COPY packages/mock-lti/package.json packages/mock-lti/
COPY packages/model/package.json packages/model/
COPY packages/rules/package.json packages/rules/
RUN npm ci --omit=dev --workspace @diagramble/server

# Stages 3 and 4: the mock LTI platform for the trial. Its flags follow the image name on the command line,
# for example `docker run <image> --tool-url https://app.example.edu`.
FROM node:26.13.1-slim AS mock-lti-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/cases/package.json packages/cases/
COPY packages/mock-lti/package.json packages/mock-lti/
COPY packages/model/package.json packages/model/
COPY packages/rules/package.json packages/rules/
RUN npm ci --omit=dev --workspace @diagramble/mock-lti

FROM node:26.13.1-slim AS mock-lti
ENV NODE_ENV=production
WORKDIR /app
COPY --from=mock-lti-deps /app/node_modules ./node_modules
COPY package.json ./
COPY packages/mock-lti/ packages/mock-lti/
USER node
WORKDIR /app/packages/mock-lti
EXPOSE 4000
ENTRYPOINT ["node", "src/main.ts"]

# Stage 5: the app's runtime. Node runs the TypeScript source directly (type stripping).
FROM node:26.13.1-slim AS app
ENV NODE_ENV=production \
    STATIC_DIR=/app/static
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY packages/cases/ packages/cases/
COPY packages/model/ packages/model/
COPY packages/rules/ packages/rules/
COPY apps/server/ apps/server/
COPY --from=web /build/apps/web/dist ./static
USER node
EXPOSE 3000
# Slim images have no curl, so the check uses Node.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/server/src/main.ts"]
