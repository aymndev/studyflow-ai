# StudyFlow AI — one container: API + built web app + PDF tools.
# Data (SQLite database, uploaded files, rendered pages) lives in /data: mount a persistent disk there.

FROM node:20-bookworm-slim AS build
WORKDIR /app
# Build tools only in case better-sqlite3 has no prebuilt binary for the platform.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY web/package.json web/package-lock.json web/
RUN npm --prefix web ci
COPY . .
RUN npm --prefix web run build && rm -rf web/node_modules web/src

FROM node:20-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production PORT=4000 DATA_DIR=/data
COPY --from=build /app /app
RUN mkdir -p /data
# Hosting disks are usually mounted root-owned, so the process stays root inside the container.
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/index.js"]
