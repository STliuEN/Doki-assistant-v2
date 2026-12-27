FROM node:22-bookworm-slim AS build
WORKDIR /web
COPY front/package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY front/ ./
RUN npm run build && sha256sum package-lock.json > /web/npm.lock.sha256

FROM nginx:alpine
ARG REVISION=local
LABEL org.opencontainers.image.revision=$REVISION
COPY --from=build /web/dist/ /usr/share/nginx/html/
COPY --from=build /web/npm.lock.sha256 /srv/npm.lock.sha256
COPY deploy/nginx.conf /etc/nginx/nginx.conf
USER nginx
ENTRYPOINT ["nginx", "-g", "daemon off;"]
