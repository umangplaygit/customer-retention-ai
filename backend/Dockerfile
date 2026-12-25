# Multi-runtime backend image: Node.js API + Python 3.11 ML inference
FROM node:22-bookworm-slim AS builder

WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci
COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN npm run build

FROM node:22-bookworm-slim AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-pip python3-venv \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install lightweight Python ML inference dependencies in isolated venv
COPY ml/requirements-inference.txt ./ml/requirements-inference.txt
RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir -r /app/ml/requirements-inference.txt

# Copy ML scripts and dataset, then train artifact natively for container Python/sklearn version
COPY ml ./ml
COPY data ./data
RUN /opt/venv/bin/python /app/ml/train.py --no-charts

# Copy built Node.js API
COPY backend/package*.json ./backend/
WORKDIR /app/backend
RUN npm ci --omit=dev
COPY --from=builder /app/backend/dist ./dist

ENV NODE_ENV=production
ENV PORT=4000
ENV PYTHON_BIN=/opt/venv/bin/python
ENV PROJECT_ROOT=/app
ENV MODEL_VERSION=v1.0
ENV RISK_THRESHOLD=0.65
ENV LOG_LEVEL=info

EXPOSE 4000
CMD ["node", "dist/server.js"]
