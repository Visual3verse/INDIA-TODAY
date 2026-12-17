FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 APP_ROOT=/srv
WORKDIR /srv/backend
# LibreOffice turns the generated presentation into PDF; Carlito matches Calibri, Noto covers Hindi (Devanagari)
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-impress fonts-crosextra-carlito fonts-noto-core \
    && rm -rf /var/lib/apt/lists/* \
    && printf '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><alias><family>Nirmala UI</family><prefer><family>Noto Sans Devanagari</family></prefer></alias><alias><family>Calibri</family><prefer><family>Carlito</family></prefer></alias></fontconfig>' > /etc/fonts/local.conf
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY data/competitor_sets.xlsx /srv/data/competitor_sets.xlsx
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
