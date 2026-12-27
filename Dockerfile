# Used by both Railway and Render, so the two hosts run exactly the same thing.
FROM node:24-slim
# FFmpeg makes the videos when live AI is on.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN chown node:node /app
USER node
# npm ci also installs the devDependencies: the build needs vite.
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci
COPY --chown=node:node . .
RUN npx vite build web
# Set here so nobody can forget them. HOST lets visitors from outside in. The host sets PORT.
ENV PUBLIC_DEMO=1 HOST=0.0.0.0
CMD ["node", "src/server/main.ts"]
