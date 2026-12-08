# Container image for Google Cloud Run (or any container host).
# Build: docker build -t tripsplit .   Run: docker run -p 8080:8080 -e DATABASE_URL=... tripsplit
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && mkdir -p .data && chown -R node:node .data
ENV NODE_ENV=production PORT=8080
USER node
EXPOSE 8080
CMD ["sh", "-c", "npx next start -p ${PORT}"]
