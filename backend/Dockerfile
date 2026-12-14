# FastAPI app as a container (local alternative to running uvicorn from the venv).
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1

WORKDIR /app
COPY requirements.lock .
RUN pip install -r requirements.lock "boto3==1.44.22" "uvicorn==0.56.0"

COPY app ./app

# Run as an unprivileged user: a compromised process cannot modify the image.
RUN useradd --create-home --uid 10001 appuser
USER appuser

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
