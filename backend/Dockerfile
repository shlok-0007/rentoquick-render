FROM node:22-alpine

# Container ke andar working directory set kar rahe hain
WORKDIR /app

# Pehle package.json copy karo dependencies install karne ke liye
COPY package*.json ./

RUN npm install

# Ab baaki ka saara code copy karo
COPY . .

# Backend ka port 5000 expose karna hai
EXPOSE 5000

# Server start command
CMD ["npm", "run", "dev"]