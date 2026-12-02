# syntax=docker/dockerfile:1
FROM node:24-slim AS ui
WORKDIR /workspace/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web ./
# Vitest suite, typecheck, then the production bundle into ../src/main/resources/web.
RUN npm test && npm run build
FROM eclipse-temurin:21-jdk-jammy AS build
WORKDIR /workspace
COPY gradlew settings.gradle.kts build.gradle.kts gradle.properties ./
COPY gradle ./gradle
COPY src ./src
COPY --from=ui /workspace/src/main/resources/web ./src/main/resources/web
RUN --mount=type=cache,target=/root/.gradle ./gradlew --no-daemon test installDist
FROM eclipse-temurin:21-jre-jammy
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10002 admin && useradd --uid 10002 --gid admin --no-create-home admin \
    && mkdir /data && chown admin:admin /data
WORKDIR /app
ARG GIT_COMMIT=dev
LABEL org.opencontainers.image.title="Smashy Control" org.opencontainers.image.revision=$GIT_COMMIT org.opencontainers.image.licenses="MIT"
COPY --from=build --chown=admin:admin /workspace/build/install/project-admin/ ./
COPY LICENSE ./LICENSE
USER 10002:10002
ENV DATABASE_PATH=/data/admin.db PORT=8080 JAVA_OPTS="-Xms32m -Xmx256m"
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD curl -fsS "http://127.0.0.1:${PORT}/healthz" || exit 1
ENTRYPOINT ["/app/bin/project-admin"]
