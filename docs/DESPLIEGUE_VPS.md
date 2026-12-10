# Desplegar StoreRadar en un VPS

Resultado: StoreRadar en `https://radar.tudominio.com`, con HTTPS automático, tu cuenta única y su base de datos MariaDB, todo en contenedores.

> **Estado de esta guía:** el servidor se probó en modo producción en la computadora de desarrollo (host/origen, cookie `Secure`, encabezados, límites). **Los archivos de Docker (`Dockerfile`, `docker-compose.yml`, `deploy/Caddyfile`) no se pudieron ejecutar ahí porque no había Docker.** Haz el primer despliegue con calma y revisa los logs; si algo falla, es lo primero que hay que mirar.

## Qué necesitas

- Un VPS Linux (Ubuntu 22.04 o 24.04; 1 GB de RAM alcanza).
- Un **dominio o subdominio** con un registro `A` hacia la IP del VPS. Sin dominio no hay HTTPS, y sin HTTPS la sesión no es segura (por eso producción lo exige).
- Los puertos **80 y 443 libres**. Si el VPS ya tiene otro servicio web, usará esos puertos y habrá conflicto: pon un proxy común delante o usa otro servidor.

## 1. Preparar el VPS (una vez)

Entra por SSH con una **llave**, no con contraseña, y no trabajes como `root`:

```bash
adduser deploy && usermod -aG sudo deploy
# copia tu llave pública a /home/deploy/.ssh/authorized_keys, y en /etc/ssh/sshd_config:
#   PasswordAuthentication no     PermitRootLogin no
sudo systemctl restart ssh
```

Cierra todo salvo SSH, HTTP y HTTPS:

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp
sudo ufw enable
```

Instala Docker siguiendo la guía oficial de tu distribución (<https://docs.docker.com/engine/install/>) y agrega tu usuario al grupo `docker`.

## 2. Traer el código y configurarlo

```bash
sudo mkdir -p /opt/storeradar && sudo chown deploy: /opt/storeradar
git clone https://github.com/richichin/StoreRadar.git /opt/storeradar
cd /opt/storeradar
cp .env.production.example .env
chmod 600 .env
```

Edita `.env`:

- `DOMAIN` y `PUBLIC_URL` con tu dominio (`PUBLIC_URL` con `https://` y **sin** ruta final).
- `DB_PASSWORD`: genera una larga y aleatoria, solo letras y números:
  ```bash
  openssl rand -base64 36 | tr -dc 'A-Za-z0-9' | head -c 32; echo
  ```
- `EBAY_CLIENT_ID` y `EBAY_CLIENT_SECRET` si ya los tienes (opcional).

## 3. Levantar todo

```bash
docker compose up -d --build
docker compose ps          # los tres servicios deben estar "running"/"healthy"
docker compose logs -f app # debe decir "producción" y "base de datos OK"
```

La primera vez, Caddy pide el certificado a Let's Encrypt; tarda un minuto. Si no llega, casi siempre es el DNS (aún no apunta al VPS) o el puerto 80/443 cerrado.

## 4. Crear tu cuenta

En producción **no se puede crear la cuenta desde la web** (así nadie se te adelanta si encuentra el sitio antes que tú). Se crea en el servidor:

```bash
docker compose run --rm app node server/create-user.ts tu-usuario
```

Te pide la contraseña (mínimo 10 caracteres) dos veces, sin mostrarla. El mismo comando con el mismo usuario **cambia la contraseña** y cierra las sesiones abiertas.

Abre `https://radar.tudominio.com` e inicia sesión.

## 5. Pasar tus datos de la computadora al VPS

En tu instalación local: *Historial y respaldo → Exportar respaldo*. En el sitio del VPS: *Importar respaldo* (reemplaza los datos que haya allí).

## 6. Respaldos (importante)

Los datos viven en el volumen `db_data` del VPS. Si el VPS se pierde, se pierden. Haz dos cosas:

1. **Volcado diario de la base**, guardado **fuera** del VPS. Ejemplo con cron (`crontab -e`):
   ```cron
   15 3 * * * cd /opt/storeradar && docker compose exec -T db sh -c 'mariadb-dump -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE"' | gzip > /home/deploy/backups/storeradar-$(date +\%F).sql.gz
   ```
   (crea `/home/deploy/backups`) y copia esa carpeta a otro lugar (otro servidor, tu computadora con `rsync`, almacenamiento de objetos).
2. **El respaldo JSON** desde la app (*Exportar*) de vez en cuando.

Prueba una restauración al menos una vez: un respaldo que nunca se restauró no es un respaldo.

## 7. Actualizar

```bash
cd /opt/storeradar && git pull && docker compose up -d --build
```

Las tablas se actualizan solas al arrancar (es idempotente). Haz antes un volcado si el cambio toca el esquema.

## Qué protege el despliegue

- Solo Caddy publica puertos (80 y 443). La base de datos y la app **no** son accesibles desde internet.
- HTTPS con certificado automático y renovación; HSTS; cookie de sesión `HttpOnly`, `SameSite=Strict` y `Secure`.
- El servidor solo atiende tu dominio y solo acepta cambios con origen `https://tu-dominio` (anti-CSRF).
- Contraseña con `scrypt`; 5 intentos fallidos bloquean 60 segundos **por IP**.
- Encabezados de seguridad (CSP, `nosniff`, sin marcos, sin referer).
- Una sola cuenta, creada solo desde el servidor.

## Lo que no hace (conviene que lo sepas)

- **Sin segundo factor (2FA).** La contraseña es la única barrera: que sea larga y única.
- **No actualiza el sistema operativo ni las imágenes solo.** Corre `sudo apt update && sudo apt upgrade` cada tanto y `docker compose pull && docker compose up -d --build` para recibir parches de MariaDB y Caddy.
- **No monitorea.** Si quieres avisos de caída, apunta un monitor externo a `https://tu-dominio/healthz`.
- **No limita peticiones en general**, solo el inicio de sesión.

## Problemas comunes

| Síntoma | Causa probable |
|---|---|
| El navegador dice "conexión no segura" | El certificado aún no se emitió: revisa `docker compose logs caddy` y el DNS. |
| `Host no permitido` | `PUBLIC_URL` no coincide con el dominio que usas en el navegador. |
| `Origen no permitido` al guardar | Entras por `http://` o por otro dominio distinto de `PUBLIC_URL`. |
| La app dice "base de datos NO DISPONIBLE" | `DB_PASSWORD` cambió después del primer arranque: MariaDB conserva la clave anterior en el volumen. |
| `Aún no hay ninguna cuenta` | Falta el paso 4. |
