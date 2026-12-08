# Se construye desde la carpeta del proyecto (railway.json lo indica):  docker build -f servidor/Dockerfile .
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY servidor/requirements.txt servidor/requirements.txt
RUN pip install --no-cache-dir -r servidor/requirements.txt
COPY aplicar.py aprender.py predecir.py ./
COPY modelos/modelo.pkl modelos/modelo.pkl
COPY servidor/app.py servidor/almacen.py servidor/
RUN useradd --create-home servidor
USER servidor
CMD ["sh", "-c", "uvicorn servidor.app:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers"]
