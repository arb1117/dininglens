FROM node:24-alpine

WORKDIR /app

ENV NODE_ENV=production

COPY server/package*.json ./
RUN npm ci --omit=dev

COPY server ./

EXPOSE 3001

CMD ["node", "index.js"]

