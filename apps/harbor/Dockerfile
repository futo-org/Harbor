# Stage 1: Base, Node
FROM node:26-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

# Stage 2: Dependencies + Build
FROM base AS build
WORKDIR /app

# CI populates packages/js/{js-sdk,node-sdk,drivers/js-*}/dist, packages/js/react-native-sdk/lib, and the
# packages/js/drivers/js-wasm wasm build from upstream artifacts and sets this
# to skip the redundant `pnpm run build`. Local builds leave it unset
# and fall through to a full workspace build.
ARG SKIP_WORKSPACE_BUILD=

COPY turbo.jsonc pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN npm install -g "$(node -p "require('./package.json').packageManager")"
COPY patches patches
COPY apps apps
COPY packages packages
COPY tools tools
# js-sdk needs the following to generate the protobuf types
COPY buf.yaml buf.gen.yaml ./
COPY protos protos
# --ignore-scripts: the only dependency allowed to run install scripts is
# better-sqlite3 (see onlyBuiltDependencies), and it reaches this image only
# through @polycentric/node-sdk, which polycentric-app does not depend on.
RUN pnpm install --frozen-lockfile --ignore-scripts
RUN if [ -z "$SKIP_WORKSPACE_BUILD" ]; then pnpm -C packages/js/js-sdk generate && pnpm run build; fi
# Non symlinked packages and node_modules
RUN pnpm --filter polycentric-app --prod --legacy deploy /deploy
# Inlined by `expo export` (app.config.ts reads APP_VERSION). Declared after
# install and deploy so a new value keeps their layers cached.
ARG EXPO_PUBLIC_HARBOR_SEED_SERVERS
ARG EXPO_PUBLIC_HARBOR_VERIFIER_SERVERS
ARG APP_VERSION
ENV EXPO_PUBLIC_HARBOR_SEED_SERVERS=${EXPO_PUBLIC_HARBOR_SEED_SERVERS} \
    EXPO_PUBLIC_HARBOR_VERIFIER_SERVERS=${EXPO_PUBLIC_HARBOR_VERIFIER_SERVERS} \
    APP_VERSION=$APP_VERSION
RUN cd /deploy && npx expo export --platform web

# Stage 3: Run
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
# server.js renders pages with the server the bundle was built for, unless
# the container sets another
ARG EXPO_PUBLIC_HARBOR_SEED_SERVERS
ENV EXPO_PUBLIC_HARBOR_SEED_SERVERS=${EXPO_PUBLIC_HARBOR_SEED_SERVERS}

COPY --from=build /deploy .

EXPOSE 8080
CMD ["node", "server.js"]
