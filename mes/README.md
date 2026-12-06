# Kuajo MES

Piloto para operación simulada de la Línea 1 de yogures. Usa los logos, iconos y fuentes originales de Kuajo. La aplicación y el sitio de presentación tienen puntos de entrada independientes.

## Inicio local

Con Node.js 24.16 o posterior, desde esta carpeta:

```powershell
npm start
```

Abre [Kuajo MES](http://127.0.0.1:4310). Los perfiles de demostración Supervisor, Operador y Calidad aparecen en el acceso. La base local se crea en `data/simulation.sqlite`. El simulador inicializa una sola vez un lote Y1 en marcha, una orden Y3 liberada, un borrador Y2 e insumos ficticios. Los controles y ciclos son valores de ensayo.

```powershell
npm test
```

Las pruebas llaman al manejador HTTP con solicitudes de prueba sin abrir un socket. Comprueban el recorrido de los tres roles, el estado previo al acuse, la deduplicación, la cuarentena, el balance de insumos, la cadena de auditoría y el renderizado de las vistas en un entorno DOM de prueba.

## Recorrido de prueba

1. Entra como Supervisor, crea y libera una orden. Puedes usar la Y3 precargada para disponer de la estación de botellas. La estación de vasos viene ocupada por el Y1 de ejemplo.
2. Entra como Operador, abre la orden, registra los lotes de insumo e inicia. El simulador confirma la solicitud y actualiza los contadores. La pausa solicita un motivo y abre una parada. Al reanudar, se cierra la parada.
3. Registra las tres lecturas de Calidad antes o después de terminar ejecución. Una lectura fuera de rango deja el lote en cuarentena. Desde Calidad, registra la disposición después de la ejecución. Para liberar se requieren lecturas conformes de los tres puntos y producción buena registrada.
4. Entra como Supervisor, cierra la orden y consulta la genealogía por orden, lote de insumo o lote producido. El cierre genera un evento de integración persistente. Auditoría muestra la secuencia de solicitudes, acuses y actuaciones.

El OEE usa las ventanas de ejecución registradas del turno y resta paradas solapadas con cada ventana. Los incrementos de producción se imputan por su marca de tiempo. Para mezclas de formato, el tiempo ideal se pondera por receta. El panel identifica el rendimiento mayor a 100 %. Sin tiempos de programación confirmados, el OEE describe estas ventanas observadas, que pueden cubrir una fracción del turno.

## Alcance funcional

| Función | Estado |
| --- | --- |
| Despacho y ejecución | Creación, cola, liberación, arranque, pausa, reanudación, terminación, aborto y cierre |
| Adquisición | Simulador con los mensajes del adaptador, conteo manual y webhook de observación para Node-RED |
| Recursos | Jerarquía Empresa → Sitio → Área → Centro → Unidad, exclusión de ejecuciones simultáneas y estado de la señal |
| Trazabilidad | Consumo de insumos, producto terminado, consulta por insumo o producto y eventos del lote |
| Desempeño | OEE y sus factores, ciclos, rechazos y paradas clasificadas |
| Calidad | Controles obligatorios, registro de no conformidad, cuarentena, liberación y rechazo |
| Procesos y recetas | Catálogo versionado y receta de control congelada por orden. Edición, aprobaciones y envío de consignas pertenecen a una ampliación |
| Programación, mantenimiento, documentos y mano de obra | Extensiones sobre las identidades existentes de orden, unidad, versión de receta, turno y actor |

## Integraciones

El contrato HTTP está en `openapi.yaml`. El diccionario de señales PLC ↔ MES ↔ ERP está en `integrations/INTEGRACION.md`.

**Modos.** `simulation` despacha al simulador interno. `observer` registra lo que ocurre en planta: el MES no manda comandos al PLC; el puente Node-RED informa telemetría, contadores y eventos de lote (`started`, `held`, `resumed`, `completed`, `aborted`). Un lote iniciado en el PLC toma la orden liberada más antigua de la unidad con la misma receta; si no hay, se registra como orden no planificada con el tamaño de lote del PLC. Los contadores del PLC sin identidad de orden se imputan al lote en ejecución de la unidad.

**Observación en laboratorio.** En `127.0.0.1` el modo `observer` funciona sin TLS con `MES_BRIDGE_TOKEN` (32+ caracteres) y las contraseñas `MES_PASSWORD_*` (16+). Fuera del equipo local exige `MES_TLS_KEY` y `MES_TLS_CERT`. El arranque conjunto con el ERP está en `integrations/iniciar-laboratorio.ps1`.

**Node-RED.** El flujo de Node-RED lo mantiene su responsable en el equipo. El MES espera en `POST /api/v1/integrations/node-red/events` los mensajes `telemetry` y `batch` descritos en `openapi.yaml` e `integrations/INTEGRACION.md`, con la cabecera `Authorization: Bearer <MES_BRIDGE_TOKEN>`. `GET /api/v1/integrations/node-red/orders` (mismo token) devuelve la cola de órdenes por unidad con el código de receta del PLC, para que SCADA o Node-RED carguen el lote.

**ERP.** Con `ERP_URL` y `ERP_MES_TOKEN`, el MES lee cada 5 s las órdenes liberadas del ERP, las crea con su receta y reservas (lotes `ERP:<lote>`) y confirma la recepción. Devuelve al ERP, en orden, los consumos (`production.material.consumed.v1`), el avance (`production.progress.v1`) y el cierre (`production.closed.v1`). Las órdenes del ERP solo consumen sus lotes reservados, en unidades enteras. Al cerrar, los lotes reservados sin consumo registrado se descargan en proporción a lo producido (backflush). Un rechazo del ERP detiene la cola y queda visible en la barra lateral del MES.

**Recetas.** La versión 2 del catálogo usa los límites del PLC (`Recetas[]` de KUAJO_L1 V3): peso Y1 150–156 g, Y2 500–512 g, Y3 990–1015 g y temperatura máxima TT-226 de 22, 12 y 12 °C. Las órdenes anteriores conservan la versión 1 congelada.

## Persistencia y seguridad

SQLite proporciona transacciones ACID en el piloto local. La API usa sesiones HTTP-only, validación de origen y de esquema, y RBAC en el servidor. La auditoría es de solo anexado a nivel de aplicación y cuenta con triggers y encadenamiento SHA-256. Un administrador del archivo tiene privilegios sobre SQLite. Para conservar evidencia independiente en planta, el despliegue requiere control de privilegios, exportación con retención inmutable y evaluación de riesgos por zona y conducto.

La conexión MQTT/Node-RED se entrega como plantilla de integración. La verificación industrial requiere un broker de prueba y las identidades y certificados del entorno. La configuración del piloto no constituye una certificación IEC 62443.
