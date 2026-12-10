# StoreRadar

Radar de ventas para eBay: compara productos candidatos para reventa, calcula cuánto pagar por ellos y muestra qué tan reciente es la evidencia.

Especificación completa: [docs/ESPECIFICACION.md](docs/ESPECIFICACION.md)
Guía de captura del piloto: [docs/GUIA_CAPTURA.md](docs/GUIA_CAPTURA.md)

## Estado

- [x] Módulo de cálculo con pruebas (`src/core/calc.ts`): ventas por día, ventas/competencia, tiempo hasta la venta, ganancia estimada, tope de compra
- [x] Modelo de datos, almacenamiento (IndexedDB) y export/import JSON validado (`src/core`)
- [x] Catálogo (con carga masiva) y formulario de observaciones
- [x] Panel (dashboard), tabla comparativa y calculadora
- [x] Historial y respaldo

## Desarrollo

```
npm install
npm test        # pruebas
npm run dev     # servidor local
npm run build   # build de producción
npm run db:setup  # crea la base y el usuario en XAMPP (una vez)
npm start         # construye y sirve todo en http://localhost:8787
npm run server    # solo el servidor (para usar con npm run dev)
```

## Convenciones

- Los cálculos viven en `src/core` y son puros (sin DOM ni almacenamiento).
- `null` = dato ausente ("Sin calcular" / "Sin datos"); `0` = cero confirmado.
- Los respaldos JSON con datos de investigación están en `.gitignore`: el repo es público.
- [x] Login de una cuenta y base de datos MariaDB (XAMPP): ver [docs/BASE_DE_DATOS.md](docs/BASE_DE_DATOS.md)
- [x] Listo para desplegar en un VPS con Docker, Caddy (HTTPS) y MariaDB: ver [docs/DESPLIEGUE_VPS.md](docs/DESPLIEGUE_VPS.md)
- [x] CI en GitHub Actions: tipos, pruebas (con MariaDB real), build y prueba de la imagen Docker (`.github/workflows/ci.yml`)
- [x] Importador de Product Research (Seller Hub): pegar el texto, excluir accesorios y guardar 7 y 30 días
- [x] Descubrir: ranking de lo más vendido a partir de una búsqueda amplia de Product Research
- [x] Oportunidades: anuncios activos por debajo del tope de compra, desde la pestaña Active de Product Research ([guía](docs/GUIA_OPORTUNIDADES.md))
- [x] Anuncios activos por API Browse (servidor local, ver [docs/CONFIGURAR_EBAY.md](docs/CONFIGURAR_EBAY.md)); las ventas siguen siendo captura manual
