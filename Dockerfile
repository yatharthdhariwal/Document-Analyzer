# Backend & ML Service Dockerfile
FROM python:3.12-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libgl1 \
    libglib2.0-0 \
    tesseract-ocr \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./backend/
COPY database/ ./database/
COPY document_processing/ ./document_processing/
COPY ml_engine/ ./ml_engine/
COPY rag_engine/ ./rag_engine/
COPY evaluation/ ./evaluation/

RUN mkdir -p /app/data/uploads /app/data/vector_index /app/data/exports

EXPOSE 8000

CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
