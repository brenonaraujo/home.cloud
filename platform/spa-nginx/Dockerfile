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
# Login e control. Vazios = os padrões no código (apps/console/src/config/login-env.mjs),
# que são os de console.brenon.cloud. Outra instalação passa as quatro de
# issuer/client/host/control juntas; conjunto incompleto ou malformado = "login não configurado".
# VITE_OIDC_LIVE vazio deixa o host decidir. Nenhuma delas é segredo: vão para o bundle.
ARG VITE_OIDC_LIVE=
ARG VITE_OIDC_ISSUER=
ARG VITE_OIDC_CLIENT_ID=
ARG VITE_OIDC_LIVE_HOST=
ARG VITE_CONTROL_URL=
ENV VITE_OIDC_LIVE=$VITE_OIDC_LIVE
ENV VITE_OIDC_ISSUER=$VITE_OIDC_ISSUER
ENV VITE_OIDC_CLIENT_ID=$VITE_OIDC_CLIENT_ID
ENV VITE_OIDC_LIVE_HOST=$VITE_OIDC_LIVE_HOST
ENV VITE_CONTROL_URL=$VITE_CONTROL_URL
ENV NODE_ENV=production
RUN npm run build

FROM nginx/nginx-unprivileged:1.30-alpine@sha256:6d0c064fead7c19190cfaefb10a39281936be40cf2420da36596c74b4ebd82fd

USER root
# Atualiza os pacotes da base no build.
RUN apk add --no-cache wget \
    && apk upgrade --no-cache \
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
