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
npm run server  # servidor local para la API de eBay (opcional)
```

## Convenciones

- Los cálculos viven en `src/core` y son puros (sin DOM ni almacenamiento).
- `null` = dato ausente ("Sin calcular" / "Sin datos"); `0` = cero confirmado.
- Los respaldos JSON con datos de investigación están en `.gitignore`: el repo es público.
- [x] Anuncios activos por API Browse (servidor local, ver [docs/CONFIGURAR_EBAY.md](docs/CONFIGURAR_EBAY.md)); las ventas siguen siendo captura manual
