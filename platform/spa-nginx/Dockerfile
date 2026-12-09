# syntax=docker/dockerfile:1.7
# Canonical SPA → nginx (unprivileged, foreground, health on :8080).
#
# Build: SPA is a named context so this directory stays the default context
# (nginx conf lives next to this Dockerfile).
#
#   docker build -f platform/spa-nginx/Dockerfile \
#     --build-context spa=apps/console \
#     -t home-cloud-console:local \
#     platform/spa-nginx
#
# Expected `spa` layout (Vue 3 + Vite, same shape as apps/console):
#   package.json, package-lock.json, index.html, *.config.js, public/, src/

# Imagens base por digest (índice multi-arch). Para atualizar:
#   docker buildx imagetools inspect <imagem:tag>   (linha Digest)
FROM node:22-alpine@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694 AS build
WORKDIR /src

COPY --from=spa package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

COPY --from=spa index.html ./
COPY --from=spa *.config.js ./
COPY --from=spa public ./public
COPY --from=spa src ./src

# Medição de uso. Vazios = desligada (build local e o smoke da CI).
# O release passa os dois build-args; o id está no README do analytics.
ARG VITE_ANALYTICS_URL=
ARG VITE_ANALYTICS_WEBSITE_ID=
ENV VITE_ANALYTICS_URL=$VITE_ANALYTICS_URL
ENV VITE_ANALYTICS_WEBSITE_ID=$VITE_ANALYTICS_WEBSITE_ID
ENV NODE_ENV=production
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine@sha256:65e3e85dbaed8ba248841d9d58a899b6197106c23cb0ff1a132b7bfe0547e4c0

USER root
# CVE-2026-31789: nginx-unprivileged:1.27-alpine ships openssl 3.3.3-r0.
# Trivy CRITICAL gate requires 3.3.7-r0 (libcrypto3 + libssl3). Do not drop the gate.
# CVE-2026-111497: brotli-libs 1.1.0-r2 (OOB write in decoder); fixed in 1.1.1-r0.
RUN apk add --no-cache wget \
    && apk upgrade --no-cache libcrypto3 libssl3 brotli-libs \
    && rm -rf /var/cache/apk/*

COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build --chown=nginx:nginx /src/dist /usr/share/nginx/html

USER nginx
EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
    CMD wget -qO- http://127.0.0.1:8080/health || exit 1

STOPSIGNAL SIGQUIT
CMD ["nginx", "-g", "daemon off;"]
