# Base de datos y acceso (XAMPP / MariaDB)

StoreRadar guarda los datos en MariaDB (la de XAMPP) y protege el acceso con una cuenta única. Todo es local: el servidor escucha solo en `127.0.0.1`.

## Preparación (una sola vez)

1. Enciende **MySQL** en el panel de XAMPP.
2. Crea la base, un usuario propio con permisos **solo** sobre ella y las tablas:
   ```
   npm run db:setup
   ```
   La contraseña generada para ese usuario se guarda en `.env` (ignorado por git) y no se imprime. El script no toca otras bases.
3. Construye y arranca:
   ```
   npm start
   ```
   y abre <http://localhost:8787>. La primera vez te pide **crear tu cuenta** (usuario y contraseña de al menos 10 caracteres). Después de crearla, ese formulario deja de funcionar: solo hay una cuenta.

Para desarrollar con recarga en caliente, en dos terminales: `npm run server` y `npm run dev` (abre <http://localhost:5173>).

## Datos que ya tenías en el navegador

Al iniciar sesión, si la base está vacía y el navegador tiene datos de versiones anteriores, la app pregunta si quieres pasarlos. No se borran del navegador.

## Seguridad

- Contraseña con `scrypt` y sal aleatoria; nunca se guarda en claro.
- Sesión en cookie `HttpOnly` + `SameSite=Strict` (7 días). En la base solo se guarda el hash del token.
- Tras 5 intentos fallidos, el acceso se bloquea 60 segundos.
- El servidor rechaza hosts y orígenes que no sean locales.
- Cada registro se valida en el servidor con las mismas reglas del respaldo JSON.

## Pendiente de tu lado: asegurar MySQL de XAMPP

Por defecto, XAMPP deja `root` **sin contraseña** y MySQL escuchando en **todas las interfaces** (`0.0.0.0:3306`). Eso expone todas tus bases a tu red local. Recomendado, fuera de este repo:

- Ponerle contraseña a `root` (phpMyAdmin → Cuentas de usuario, o `mysqladmin`).
- En el `my.ini` de tu MySQL (panel de XAMPP → MySQL → Config → my.ini; en esta máquina la carpeta de datos es `D:\webserver\mysql\data`, no `C:\xampp`), sección `[mysqld]`, agregar `bind-address=127.0.0.1` y reiniciar MySQL.

Si le pones contraseña a `root`, `npm run db:setup` necesita `DB_ADMIN_PASSWORD` en el entorno.

## Respaldo

El respaldo JSON (Historial → Exportar) sigue funcionando y es independiente de la base. Para un volcado SQL: `C:\xampp\mysql\bin\mysqldump.exe -u root storeradar > backup.sql` (déjalo fuera del repo; `*.sql` está ignorado).
