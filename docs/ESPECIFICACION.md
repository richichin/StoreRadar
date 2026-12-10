# Radar de ventas para eBay

## Objetivo

Construir una página web para comparar productos y decidir cuáles investigar para reventa, cuánto pagar por ellos y qué tan reciente es la evidencia. Empezar con eBay Estados Unidos, precios en USD y una categoría. Estos son valores iniciales del proyecto.

La herramienta responde tres preguntas distintas. ¿Cuántas unidades se venden por día? ¿Cuánta competencia hay actualmente? ¿Cuánto tardaron en venderse las publicaciones para las que tenemos fechas completas?

## Qué construir y por qué

| Componente | Qué debe hacer | Por qué |
|---|---|---|
| Catálogo de candidatos | Registrar modelo exacto, UPC o número de parte cuando exista, categoría, condición y filtros de búsqueda. | Un artículo usado, uno para piezas y un paquete de dos unidades pueden tener precios y demanda distintos. |
| Formulario de observaciones | Capturar unidades vendidas en 7 y 30 días, rango de cada consulta, anuncios activos, fecha de consulta y precio vendido de referencia. Guardar fuente y filtros. | Permite comparar resultados y repetir la misma búsqueda sin depender de acceso a una API de ventas. |
| Tabla comparativa | Mostrar ventas por día, anuncios activos, relación ventas/competencia, precio de referencia, ganancia estimada y tope de compra. Permitir ordenar por columna y filtrar por categoría y condición. | Expone el motivo de cada posición. Un producto puede vender mucho y aun así dejar poca ganancia. |
| Calculadora de compra | Ingresar costo de adquisición, envío que paga el vendedor, comisiones estimadas, otros costos por unidad y ganancia objetivo. | Permite tomar una decisión mientras buscas inventario. |
| Historial | Consultar observaciones anteriores y exportar e importar un respaldo JSON. Mostrar la fecha de la última medición. | Una medición es una foto del mercado. El historial permite revisar cambios entre consultas comparables. |

## Datos de eBay

1. En Seller Hub, abrir Product Research y buscar un modelo exacto. Usar los mismos filtros de categoría, condición, mercado y formato de venta en ambas ventanas. Revisar los resultados y excluir accesorios, paquetes y artículos para piezas si no forman parte de la búsqueda.
2. Registrar las unidades vendidas de los últimos 7 y 30 días completos, con la misma fecha de cierre. Si la fuente muestra anuncios vendidos en vez de unidades, conservar esa unidad de medida y presentarla por separado. Registrar el precio medio vendido si se toma del resumen de eBay y etiquetarlo como promedio.
3. Consultar los anuncios activos con filtros equivalentes y guardar el número y la fecha. El conteo representa la oferta visible al consultar.
4. Guardar el *sell-through* oficial como campo independiente si eBay lo muestra. Capturar las fechas de publicación y venta solo cuando estén disponibles para el mismo anuncio.

eBay documenta hasta tres años de historial en Product Research, precios de venta que incluyen ofertas aceptadas y *sell-through* para búsquedas de ventas de hasta 90 días atrás. La API Browse es una opción para automatizar consultas de oferta activa tras verificar los requisitos de acceso. Marketplace Insights, la API de historial de mercado, está restringida a usuarios con acceso existente según eBay. Por eso la primera versión depende de captura manual para las ventas.

- [eBay Product Research](https://www.ebay.com/help/selling/selling-tools/product-research?id=4853)
- [eBay Developers y filtros de las API de compra](https://www.developer.ebay.com/api-docs/buy/static/ref-buy-browse-filters.html)

## Fórmulas y reglas

| Indicador | Cálculo | Regla |
|---|---|---|
| Ventas diarias de 7 o 30 días | Unidades vendidas ÷ días de la ventana | Mostrar unidades por día y el número total detrás del cálculo. |
| Ventas frente a competencia | Unidades vendidas en 30 días ÷ anuncios activos al consultar | Mostrar como razón, por ejemplo 3.0 unidades por anuncio activo. Si hay cero anuncios o falta un dato, mostrar “Sin calcular”. |
| Tiempo hasta la venta | Mediana de días entre publicación y venta por anuncio comparable vendido | Mostrar tamaño de muestra. Si faltan ambas fechas para todos los anuncios, mostrar “Sin datos”. |
| Ganancia estimada | Precio de referencia + envío cobrado al comprador − comisiones − envío pagado − otros costos − costo de compra | Mostrar por unidad en USD. Usar comisiones ingresadas por el usuario y etiquetar el resultado como estimación. |
| Tope de compra | Precio de referencia + envío cobrado al comprador − comisiones − envío pagado − otros costos − ganancia objetivo | Si el resultado es negativo, indicar que la meta de ganancia queda fuera de alcance con esos valores. |

**Ejemplo ficticio.** Un modelo vendió 60 unidades en 30 días y tiene 20 anuncios activos. Su ritmo es 60 ÷ 30 = **2 unidades por día** y la relación frente a competencia es 60 ÷ 20 = **3 unidades vendidas por anuncio activo**. Si el precio de referencia es $80, no cobras envío aparte, comisiones y envío suman $18 y quieres ganar $25, el tope es $80 − $18 − $25 = **$37 por unidad**.

La relación ventas/competencia compara unidades de un período pasado con anuncios de una consulta puntual. Puede superar 1 y por sí sola no predice los días que tardará en venderse tu artículo. Un cero confirmado y un dato ausente deben verse distintos.

## Implementación por etapas

1. **Probar la captura.** Elegir una categoría y cargar 15 a 20 modelos como prueba piloto. Ajustar la ficha de producto con base en los campos que realmente puedas consultar.
2. **Construir el prototipo local.** Usar HTML, CSS y JavaScript con almacenamiento en el navegador para una sola persona. Crear una vista de captura y edición, una tabla comparativa y una calculadora integrada. Añadir exportación e importación JSON para respaldar y mover los datos.
3. **Definir los registros.** Guardar productos, observaciones fechadas y escenarios de costos por separado. Cada observación conserva el producto, fuente, filtros, fecha de captura y ventanas de ventas. Editar una observación corrige su registro. Agregar otra fecha crea historial.
4. **Validar la comparación.** Ordenar inicialmente por ventas diarias de 30 días. Mostrar las ventas de 7 días al lado, permitir filtrar por condición y dejar visibles la fecha, la muestra y los campos faltantes. Alinear ventanas y filtros antes de comparar.
5. **Automatizar tras validar el flujo.** Si hay acceso autorizado a Browse, consultar anuncios activos desde un backend y guardar cada conteo con fecha y filtros. Mantener las ventas como captura manual hasta disponer de una fuente autorizada para automatizarlas. Añadir una base de datos compartida cuando haga falta acceder desde varios dispositivos.

## Cuándo está lista la primera versión

- Se pueden capturar y comparar productos reales de la categoría piloto, con los filtros y períodos visibles.
- Los cálculos reproducen los resultados del ejemplo y ordenan los valores numéricamente.
- Los campos ausentes, los ceros confirmados y las fechas incompletas se muestran correctamente. Las fechas de venta anteriores a la publicación se rechazan.
- Recargar la página conserva los datos. Exportar y volver a importar el respaldo recupera productos y observaciones. Un archivo inválido deja intactos los datos guardados.
- La tabla permite pasar de un producto con demanda a una decisión de compra basada en el tope calculado y los costos ingresados.
