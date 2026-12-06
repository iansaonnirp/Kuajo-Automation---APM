# Intercambio de órdenes y resultados ERP–MES

## Configuración

En el modo de integración el ERP sirve el contrato bajo `/api/v1/integrations/mes`. Configura `ERP_MODE=integration`, `ERP_HOST`, `ERP_PORT`, `ERP_ORIGIN` si difiere del host de escucha, `ERP_TLS_KEY` y `ERP_TLS_CERT` como rutas PEM (no son obligatorias si escucha en `127.0.0.1`, para laboratorio), `ERP_SEED=demo` si quieres cargar el catálogo y los datos de demostración en la base de integración, `ERP_MES_TOKEN` de al menos 32 caracteres y las variables `ERP_PASSWORD_ADMINISTRADOR`, `ERP_PASSWORD_PLANEADOR`, `ERP_PASSWORD_COMPRAS`, `ERP_PASSWORD_ALMACEN`, `ERP_PASSWORD_VENTAS` y `ERP_PASSWORD_FINANZAS` de al menos 16 caracteres cada una. Usa una base separada. `ERP_DB` permite seleccionar su archivo.

Las tres rutas reciben la credencial de servicio por cabecera `Authorization: Bearer <token>`. Para operaciones POST con datos, usa JSON.

| Dirección | Método y ruta | Respuesta |
| --- | --- | --- |
| ERP → MES | `GET /api/v1/integrations/mes/outbox` | Lista de órdenes liberadas pendientes de acuse |
| MES → ERP | `POST /api/v1/integrations/mes/outbox/{id}/ack` | Confirma que el MES persistió la orden. Admite repetir el acuse |
| MES → ERP | `POST /api/v1/integrations/mes/events` | Aplica el evento o devuelve el resultado de la entrega anterior |

## ERP → MES

`production.order.released.v1` contiene `id`, `source`, `at` en UTC, `orderId`, `sku`, `recipe`, `quantity`, `uom`, `requiredDate`, `bomVersion` y `reservations`. Cada reserva contiene `sku`, `lotId`, `quantity` y `uom`.

El adaptador MES deberá correlacionar el identificador externo con la orden de nivel 3, usar la receta configurada para el SKU y persistir antes de confirmar la recepción. Para subensambles sin receta MES, el piloto permite completar su orden desde el simulador. Antes de habilitar una conexión de planta, asigna una receta o ruta de ejecución de nivel 3 para esos artículos.

## MES → ERP

Cada evento lleva `id`, `source`, `orderId` (identidad **ERP**), `at` y `type`. Las cantidades usan la unidad base de cada SKU. Los contadores de producción son acumulados.

| Tipo | Campos adicionales | Efecto |
| --- | --- | --- |
| `production.progress.v1` | `good`, `scrap`, `minutes` | Actualiza avance y tiempo acumulados |
| `production.material.consumed.v1` | `sku`, `lotId`, `quantity`, `uom` | Descuenta un consumo incremental contra el lote reservado, a costo real |
| `production.closed.v1` | `good`, `scrap`, `minutes`, `batchId`, `disposition`, `consumptions` | Concilia los consumos, capitaliza el costo, registra el lote de salida y libera reservas sobrantes |

Las disposiciones admitidas son `released`, `quarantine` y `rejected`. `consumptions` es el acumulado final agrupado por SKU y lote, con la misma estructura de una reserva. Aplica primero los consumos incrementales y envía el cierre cuando todos estén confirmados. El cierre concilia este acumulado con los movimientos efectivamente aplicados.

El ERP confirma un reintento con el mismo origen, ID y contenido sin duplicar el movimiento. Si el contenido cambia, devuelve conflicto. Los errores de transición, consumo sin reserva y diferencias de cierre deben reconciliarse antes de reenviar. La interfaz administrativa también envía `Idempotency-Key` en formularios de escritura.

## Adaptador del MES

El MES incluye el adaptador (`mes/erp-bridge.mjs`), que se activa con `ERP_URL` y `ERP_MES_TOKEN` en el MES:

- Lee el outbox cada 5 s, crea la orden de nivel 3 con `(external_system='erp', external_id=orderId)`, registra las reservas como lotes `ERP:<lotId>` y confirma con `/ack` después de persistir.
- Envía en orden de creación los consumos registrados por el operador, el avance acumulado (cada 20 s mientras cambian los contadores) y el cierre traducido: `orderId` del ERP, minutos de ejecución menos paradas, `batchId` del MES y consumos por SKU, lote y unidad.
- Al cerrar, los lotes reservados sin consumo registrado se descargan en proporción a lo producido (backflush), de modo que el cierre siempre concilia con los consumos aplicados.
- Un 4xx del ERP detiene la cola (los eventos posteriores esperan) y el motivo se ve en la barra lateral del MES. Los errores de red se reintentan.

Los subensambles sin receta MES (por ejemplo `BASE`) se completan desde el ERP con *Completar subensamble*, disponible también en modo de integración solo para artículos sin receta. La prueba de extremo a extremo está en `mes/test/integration.test.mjs`.
