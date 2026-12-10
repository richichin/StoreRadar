# Guía de captura (piloto)

Objetivo: que las observaciones de distintos modelos y fechas sean **comparables**. Una medición es una foto del mercado; solo se comparan fotos tomadas con los mismos filtros y ventanas.

> Los nombres exactos de los menús de Seller Hub pueden cambiar. Si algo no coincide, conserva la idea: mismos filtros, misma fecha de cierre, misma unidad.

## 1. Antes de empezar (una sola vez por categoría)

Define y **anota en el campo "Filtros" del producto** estos cuatro valores, y no los cambies durante el piloto:

| Filtro | Valor sugerido | Por qué |
|---|---|---|
| Mercado | eBay Estados Unidos | La spec empieza en EE. UU. y USD. |
| Condición | La del producto (nuevo, usado…) | Usado y nuevo tienen precio y demanda distintos. |
| Formato de venta | El mismo para todos (p. ej. todos los formatos) | Subastas y precio fijo no se mezclan. |
| Categoría | La de la categoría piloto | Evita ruido de otras categorías. |

Elige **una categoría** y **15 a 20 modelos exactos**. Carga los modelos en *Catálogo → Carga masiva*, con una línea por modelo:

```
Sony WH-1000XM4 ; Audio ; usado
```

## 2. Por cada modelo (≈ 3 minutos)

1. En Seller Hub abre **Product Research** y busca el **modelo exacto**.
2. Aplica los filtros fijos de la sección 1.
3. **Excluye** accesorios, paquetes y artículos para piezas si no forman parte de la búsqueda.
4. Elige una **fecha de cierre** y úsala en las dos ventanas: últimos 7 y últimos 30 días completos que terminan ese día.
5. Anota las ventas de cada ventana y el precio medio vendido (si lo muestra, es un **promedio**).
6. Con filtros equivalentes, cuenta los **anuncios activos** hoy (o usa el botón de la API, ver más abajo).
7. Si eBay muestra el **sell-through**, cópialo tal cual (es un campo aparte).
8. Si tienes fechas de publicación y venta **del mismo anuncio**, agrégalas como muestras.

## 3. Qué escribir en cada campo

| Campo de StoreRadar | Qué poner | Si no lo tienes |
|---|---|---|
| Fecha de consulta | El día que miraste | — (obligatoria) |
| Cierre de las ventanas | La fecha de cierre común de 7 y 30 días | Déjalo vacío; la tabla lo marcará como faltante |
| Vendidas 7 / 30 días | Unidades vendidas de cada ventana | **Vacío** |
| Unidad de las ventas | *unidades* o *anuncios vendidos*, según lo que muestre la fuente | — |
| Anuncios activos | Conteo al consultar | **Vacío** |
| Precio de referencia | El precio de eBay en USD | **Vacío** |
| El precio es | *promedio*, *mediana* o *manual* | — |
| Sell-through | Porcentaje oficial de eBay | **Vacío** |
| Fuente | Dónde lo viste (p. ej. "Seller Hub – Product Research") | — |
| Filtros usados | Resumen de los filtros de la sección 1 | — |

## 4. Reglas que evitan datos engañosos

- **Vacío ≠ 0.** Escribe `0` solo si confirmaste que hubo cero ventas o cero anuncios. Si no pudiste verlo, déjalo vacío.
- **Misma fecha de cierre** en 7 y 30 días. Si no coinciden, no son comparables.
- **No mezcles unidades.** Si un modelo reporta "anuncios vendidos" y otro "unidades", usa el filtro *Unidad de venta* en Comparar.
- **Las ventas de 7 días no pueden superar las de 30.** La app lo rechaza.
- **La fecha de venta no puede ser anterior a la de publicación.** La app lo rechaza.
- **Anuncios activos son una foto de hoy**; las ventas son de un período pasado. Por eso *ventas por anuncio* no predice cuántos días tardará tu artículo en venderse.
- **Una nueva fecha crea historial; editar corrige.** Si te equivocaste, edita. Si pasó una semana, crea otra observación.

## 5. Usar la API de anuncios activos (opcional)

Si configuraste las claves ([CONFIGURAR_EBAY.md](CONFIGURAR_EBAY.md)), el botón **Actualizar anuncios activos** en *Comparar* rellena ese campo. Antes de fiarte, compara el conteo de 2 o 3 modelos con lo que ves en eBay: la API usa el modelo y la condición, pero no tus filtros de formato ni categoría.

## 6. Ritmo sugerido

- **Semana 1:** captura los 15 a 20 modelos con la misma fecha de cierre (el mismo día, si puedes).
- **Después:** repite cada 1 o 2 semanas. El panel marca como desactualizada cualquier medición con más de 14 días.
- **Respalda** (Historial → Exportar) al terminar cada sesión de captura. Guarda el JSON fuera del repositorio.

## 7. Checklist del piloto

- [ ] Una categoría, 15 a 20 modelos exactos cargados
- [ ] Filtros fijos anotados y aplicados igual a todos
- [ ] Todas las observaciones con la misma fecha de cierre
- [ ] Ningún cero sin confirmar
- [ ] Costos de la calculadora llenos (comisiones reales de tu cuenta)
- [ ] Respaldo exportado
- [ ] Revisados los campos que **no** pudiste consultar: si siempre faltan, quítalos de la ficha

## 8. Importar desde Seller Hub en vez de teclear

En **Importar de Seller Hub** (menú Datos) pegas lo que copias de Product Research y StoreRadar suma las ventas por ti.

1. En Product Research, aplica tus filtros (categoría, condición, formato) y elige **Last 30 days**.
2. En la pestaña **Sold**, copia toda la página (Ctrl+A, Ctrl+C) y pégala en StoreRadar.
3. **Si la tabla tiene varias páginas, pega cada una.** El resumen de eBay no trae el total de unidades vendidas: solo la columna *Total sold* de cada fila, así que el total sale de sumar **todas** las filas. Los anuncios repetidos se ignoran.
4. Revisa la vista previa. Se desmarcan solos los **posibles accesorios** (almohadillas, cables, estuches…) y los **otros modelos**, pero son solo sugerencias: corrígelas.
5. Confirma que pegaste todas las páginas y guarda. Repite con **Last 7 days** (misma fecha de cierre).

Qué calcula:
- **Vendidas** = suma de *Total sold* de los anuncios incluidos.
- **Precio de referencia** = ventas ÷ unidades de lo incluido (promedio ponderado). Es distinto del "Avg sold price" de eBay, que incluye también los accesorios.
- **Sell-through** = el de eBay, de la búsqueda completa. Se avisa en las notas.

Límites que conviene conocer:
- La condición (nuevo/usado) **no aparece en la tabla**: aplícala con el filtro de eBay antes de copiar y anótala en *Filtros*.
- Variantes como "XM4C" cuentan como el modelo buscado; excluye las que no quieras.
- Una fila cortada al copiar no se lee, y la pantalla te avisa.

## 9. Descubrir qué se vende más (sin partir de un producto)

En **Descubrir** (menú Análisis) pegas una búsqueda **amplia** de Product Research y obtienes el ranking de lo que más se vende.

1. En Product research busca una palabra general o elige una categoría; período *Last 30 days*, pestaña **Sold**.
2. Copia la página completa (Ctrl+A, Ctrl+C) y pégala. Si hay varias páginas, pega cada una.
3. Ordena por unidades, ventas o precio, y sube el mínimo de unidades para quitar el ruido.
4. Marca lo que te interese y agrégalo al catálogo (pide una categoría). Luego investígalo a fondo con *Importar de Seller Hub*.

Cómo leer el ranking:
- **Cada fila es un anuncio, no un modelo.** El mismo artículo puede salir en varias filas.
- **Mucha demanda no es buen margen.** Un precio promedio bajo y mucha competencia dejan poco; revisa el tope de compra en la calculadora.
- El resumen de arriba (sell-through, precio promedio) describe **toda la búsqueda**, no un producto.
