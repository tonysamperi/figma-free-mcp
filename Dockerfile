FROM node:24-slim

# Set the working directory in the container
WORKDIR /app

# Copy the current directory contents into the container at /app
COPY package*.json ./

RUN npm install --no-audit --no-fund

COPY tsconfig.json build.config.js ./
COPY src ./src

RUN npm run build

ENV HOST=0.0.0.0
ENV PORT=3055

# Expose the WebSocket relay port
EXPOSE 3055

# Start the relay and MCP server together
CMD ["node", "dist/docker/docker.js"]