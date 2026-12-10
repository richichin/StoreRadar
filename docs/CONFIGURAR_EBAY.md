# Configurar la API Browse de eBay

La API Browse cuenta **anuncios activos** (oferta visible ahora). **No trae ventas**: las ventas de 7 y 30 días siguen siendo captura manual desde Seller Hub → Product Research.

## Pasos

1. Crea una cuenta en <https://developer.ebay.com> (con tu cuenta de eBay).
2. En *Application Keys* crea un keyset de **Production**. Necesitas dos valores:
   - **App ID (Client ID)**
   - **Cert ID (Client Secret)**
3. Copia `.env.example` a `.env` y pega los valores:
   ```
   EBAY_CLIENT_ID=tu-app-id
   EBAY_CLIENT_SECRET=tu-cert-id
   ```
   `.env` está en `.gitignore`: **nunca lo subas ni lo pegues en un chat**. El repo es público.
4. Arranca el servidor local y la app (en dos terminales):
   ```
   npm run server
   npm run dev
   ```
5. En la pestaña **Comparar**, pulsa *Actualizar anuncios activos*. Cada producto recibe el conteo del día.

## Cómo se guardan los datos

- Si ya existe una observación de ese producto con la fecha de hoy, solo se actualiza el campo *anuncios activos*.
- Si no, se crea una observación nueva con fuente "eBay Browse API" y **las ventas vacías** (no en 0). Complétalas desde *Historial → Editar* cuando consultes Seller Hub.
- La búsqueda usa el **modelo exacto** como texto y la **condición** del producto. Los filtros de formato de venta o categoría no se aplican; revisa que el conteo sea comparable con tu captura de Seller Hub.

## Seguridad

- El servidor escucha solo en `127.0.0.1`; no es accesible desde otros equipos.
- Las claves solo existen en `.env` y en la memoria del servidor.
