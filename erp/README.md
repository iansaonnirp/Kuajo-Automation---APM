# Kuajo ERP

Piloto de gestión empresarial para la planta Cajicá. Los módulos del ERP operan sobre una única base SQLite. El MES tiene su propia base y el intercambio usa un contrato versionado.

## Ejecutar

Desde la raíz del proyecto, con Node.js 24.16 o posterior:

```powershell
npm.cmd --prefix erp start
npm.cmd --prefix erp test
```

Abre [Kuajo ERP](http://127.0.0.1:4320). La pantalla de inicio ofrece seis perfiles. Los usuarios son `administrador`, `planeador`, `compras`, `almacen`, `ventas` y `finanzas`, con contraseña de demostración `kuajo-erp-demo`. La base de demo se crea en `erp/data/demo.sqlite` y solo carga los datos iniciales la primera vez.

**Convenciones del piloto.** Los valores monetarios se guardan como centavos enteros de COP. Los impuestos se ingresan en puntos básicos, de modo que 1.900 representa 19 %. Las cantidades se registran en la unidad base de cada SKU. El piloto usa documentos de un renglón, una moneda contable y un centro de costo operativo. Los estados financieros son operativos y acumulados. Las facturas son internas de demostración.

## Tres circuitos

| Circuito | Verificación con datos ficticios |
| --- | --- |
| Abastecimiento | Crear requisición, registrar una oferta, seleccionar proveedor, aprobar OC, recibir un lote parcial, cotejar precio/cantidad/impuesto contra compras y recepción, causar CxP, pagar y conciliar por referencia e importe. |
| Manufactura | Ejecutar MRP, abrir la orden Y1, liberarla, consultar su reserva por lote y ejecutar el simulador MES. Revisar producto terminado, desperdicio, costo real y variación frente al estándar. |
| Comercial | Abrir el pedido de 60 Y1 precargado, inicialmente cubierto por 24 unidades. Ejecutar MRP y completar producción. Despachar hasta lo disponible y verificar la factura, el costo de ventas, la CxC y el cobro. Puedes crear otra venta desde una cotización. |

El MRP usa un horizonte agregado, netea pedidos y stock mínimo contra existencias libres y entradas confirmadas por fecha. Explota las BOM multinivel y genera órdenes de producción preliminares y sugerencias de compra. El planeador convierte las sugerencias en requisiciones. El despachador valida contra disponibilidad efectiva y las recepciones de producto terminado reservan para los pedidos abiertos por fecha requerida.

Las recepciones de compra reconocen inventario y mercancía recibida por facturar. El cotejo de la factura del proveedor valida cantidades ya recibidas sin facturar, precio e impuesto y convierte el pasivo transitorio en CxP. Los despachos generan factura y registran costo de ventas. El cierre de planta capitaliza consumos y tiempo en el lote producido, y contabiliza como pérdida los cierres sin unidades buenas. Los lotes de producción retenidos o rechazados ingresan a QA, excluido de la disponibilidad comercial.

## Integración ERP ↔ MES

Consulta [el contrato](integrations/MES.md) para las rutas, los eventos y sus campos. El simulador del ERP usa los mismos tipos de evento y la misma lógica de contabilización que el adaptador del MES (`mes/erp-bridge.mjs`), que importa las órdenes liberadas, emite consumos y avance, traduce el cierre y confirma la entrega. Para probar los dos juntos en este equipo: `powershell -ExecutionPolicy Bypass -File mes\integrations\iniciar-laboratorio.ps1` (ERP en modo integración con `ERP_SEED=demo` y MES en observación). El diccionario de señales PLC ↔ MES ↔ ERP está en `mes/integrations/INTEGRACION.md`.

## Integridad y alcance

- Existencias, reservas, eventos y asientos se registran en transacciones SQLite. Los movimientos y los renglones contables son de solo anexado. Auditoría encadena huellas y registra actor, momento UTC y estado anterior y posterior. En un entorno productivo se requiere una copia independiente con retención inmutable y separación de permisos administrativos.
- PEPS usa capas de recepción por lote. Promedio ponderado comparte valoración por SKU y almacén. Los conteos cíclicos no pueden comprometer reservas vigentes.
- Las seis cuentas del piloto aplican permisos de acción en la API. La demo está limitada a loopback. El modo de integración requiere HTTPS y contraseñas individuales configuradas, además de una identidad de servicio separada.
- Las prioridades de esta entrega son los cinco módulos nucleares y los tres industriales. Nómina, BI gerencial completo, facturación fiscal, conciliación bancaria masiva, unidades alternativas, serialización y planificación con capacidad finita quedan fuera del piloto.
- Las pruebas automatizadas cubren los tres circuitos, el cotejo de facturas, control de permisos, idempotencia, reversión de operaciones, integridad contable y renderizado de vistas. Se ejecutan en memoria y no requieren conectividad a planta.
