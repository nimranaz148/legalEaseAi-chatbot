# LegalEase API (FastAPI + RAG pipeline)
# Build:  docker build -t legalease-api .
# Run:    see docker-compose.yml (needs Qdrant + .env with GEMINI_API_KEY, JWT_SECRET)
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY core ./core
COPY api ./api
COPY ingest.py laws.yaml ./
# Statute PDFs are the ingestion source; runtime state (users.db, uploads,
# chunk caches) lives under /app/data, which compose mounts as a volume.
COPY data/raw ./data/raw

RUN useradd --create-home --uid 1000 app \
    && mkdir -p /app/data /app/qdrant_data \
    && chown -R app:app /app
USER app

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4).status == 200 else 1)"

# One worker: login lockout and the public rate limit are in-process memory
# (see core/login_guard.py). Scale out only after moving them to Redis.
CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-proxy-headers"]
