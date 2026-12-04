# --- build: compile the SPA into static files -------------------------------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# --- serve: nginx serves dist/ and proxies /api to ORCA ---------------------
# The unprivileged variant runs as uid 101 on :8080 with its pid and temp files
# under /tmp, so it works under the Helm chart's runAsNonRoot +
# readOnlyRootFilesystem. Writable at run time: /tmp and /etc/nginx/conf.d
# (the entrypoint renders the template below into it).
FROM nginxinc/nginx-unprivileged:stable-alpine
# Where nginx forwards /api. The default fits `docker run` next to a local
# `orca serve`; the botyard chart sets it to the orca Service.
ENV ORCA_API=http://127.0.0.1:8000
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
