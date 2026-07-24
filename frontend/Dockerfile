FROM node:22-alpine

WORKDIR /app

COPY package*.json ./

RUN npm install

COPY . .

# Vite ka default port
EXPOSE 5173

# Vite ko 0.0.0.0 par bind karne ke liye --host zaroori hai
CMD ["npm", "run", "dev", "--", "--host"]