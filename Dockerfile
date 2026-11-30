FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

ENV NODE_ENV=production
ENV CHURCHYBOT_DATA_DIR=/data

CMD ["node", "index.js"]
