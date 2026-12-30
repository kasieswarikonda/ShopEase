# ShopEase API container image.
# Works on AWS Elastic Beanstalk (Docker platform), ECS Fargate and App Runner.
# Build from the backend folder:  docker build -t shopease-api .
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=8080

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Run as a non-root user. /app must stay writable for SQLite fallback and uploads.
RUN useradd --create-home --uid 10001 appuser \
    && mkdir -p /app/static/uploads \
    && chown -R appuser:appuser /app
USER appuser

# Elastic Beanstalk sets PORT=8080. Override it with -e PORT=... on ECS if needed.
EXPOSE 8080

# Behind a load balancer (ALB / Elastic Beanstalk) trust the X-Forwarded-* headers.
CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8080} --proxy-headers --forwarded-allow-ips='*'"]
