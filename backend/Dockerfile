FROM node:20-alpine

WORKDIR /app

# Install python and build tools for better-sqlite3
RUN apk add --no-cache python3 make g++

COPY package*.json ./
RUN npm install --production

COPY . .

RUN mkdir -p data

EXPOSE 3001

CMD ["node", "server.js"]
