FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && mkdir -p data && chown node:node data
USER node
ENV HOST=0.0.0.0
EXPOSE 8787
CMD ["node","server/app.mjs"]
