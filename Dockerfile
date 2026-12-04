# --- build: compile the SPA into static files -------------------------------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# --- serve: nginx serves dist/ and proxies /api to ORCA ---------------------
FROM nginx:stable-alpine
# Where nginx forwards /api. Default fits running in the same pod as `orca serve`.
# Override at run time, e.g. -e ORCA_API=http://orca:8000
ENV ORCA_API=http://127.0.0.1:8000
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
