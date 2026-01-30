# --- STAGE 1: Build Stockfish ---
FROM node:20-slim AS builder

# 1. Install build tools needed for Stockfish
RUN apt-get update && apt-get install -y \
    git \
    make \
    g++ \
    wget \
    && rm -rf /var/lib/apt/lists/*

# 2. Download Stockfish Source (Version 12)
WORKDIR /build
RUN git clone https://github.com/official-stockfish/Stockfish.git
WORKDIR /build/Stockfish
RUN git checkout sf_12

# 3. Compile Stockfish
# We use the generic 'build' target which attempts to auto-detect architecture.
# This works for both x86 (PC) and ARM (Raspberry Pi).
WORKDIR /build/Stockfish/src
RUN make -j$(nproc) build

# --- STAGE 2: Setup the App ---
FROM node:20-slim

WORKDIR /app

# 1. Copy package files and install dependencies
COPY package*.json ./
RUN npm install --production

# 2. Copy the actual application code
COPY . .

# 3. Create the engine directory
RUN mkdir -p engine

# 4. Copy the compiled binary from the 'builder' stage
# We rename it to 'stockfish' so your code always finds it at the same path.
COPY --from=builder /build/Stockfish/src/stockfish /app/engine/stockfish

# 5. Make sure it's executable
RUN chmod +x /app/engine/stockfish

# 6. Expose the port
EXPOSE 3000

# 7. Start the server
CMD ["node", "server.js"]