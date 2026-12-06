# Integración PLC ↔ Node-RED ↔ MES ↔ ERP · Kuajo Línea 1

Diccionario único de señales para quienes conectan Node-RED, SCADA, RobotStudio, MES y ERP. Los nombres de tags son los del
controlador `KUAJO_L1` (Logix Emulate, slot 2, programa V3). Todos son *controller tags*.

## 1. Arquitectura (ISA-95)

| Nivel | Sistema | Habla con | Cómo |
| --- | --- | --- | --- |
| 4 | ERP Kuajo (`erp/`, puerto 4320) | MES | HTTP + token: órdenes liberadas → MES; consumos, avance y cierre → ERP |
| 3 | MES Kuajo (`mes/`, puerto 4310) | Node-RED, ERP | Recibe telemetría y eventos de lote; publica cola de órdenes |
| 2 | Node-RED / SCADA | PLC, MES | Lee tags del PLC y los traduce a los mensajes de la sección 3 |
| 1 | PLC KUAJO_L1 + gemelo NX MCD / RobotStudio | Node-RED, SCADA | OPC (RSLinx `KUAJO3`), EtherNet/IP u OPC UA |

El MES **no escribe en el PLC**: el arranque, las paradas y los enclavamientos son del nivel 1–2 (HMI/SCADA).

## 2. Tags que lee Node-RED (PLC → MES)

| Tag | Tipo | Significado | Uso en el MES |
| --- | --- | --- | --- |
| `Lote_Num` | DINT | Consecutivo de lote; sube con cada `HMI_CargarLote` | Identidad del lote. Cambio = lote nuevo |
| `LoteListo` | BOOL | Lote cargado y en curso | `started` al aparecer un `Lote_Num` nuevo; `aborted`/`completed` al bajar |
| `LoteCerrado` | BOOL | G1 en E11 (lote terminado, dura poco) | `completed` |
| `Receta.Codigo` | DINT | 1 = Y1, 2 = Y2, 3 = Y3 | `recipe` = `Y` + código |
| `Receta.VasosLote` | DINT | Unidades por lote | `target` y criterio de lote completo |
| `LineaBot` | BOOL | 1 = línea de botellas | Unidad: `U-233` (botellas) o `U-232` (vasos) |
| `N_Buenos`, `N_Rech` | DINT | Buenas y rechazadas del lote (se borran al cargar lote) | `good`, `scrap` acumulados |
| `N_Lote` | DINT | Unidades procesadas del lote | Lote completo si `N_Lote ≥ VasosLote` |
| `Marcha` | BOOL | Línea en marcha (X30) | `held` / `resumed` (con 3 s de tolerancia) |
| `FallaActiva`, `Falla_TT`, `Falla_Robot` | BOOL | Fallas que detienen la línea | `status:'down'`, `alarm`, motivo de la parada |
| `TT226` | REAL | Temperatura del pulmón U-226 (°C) | `temperature` |
| `W_Medido` | REAL | Peso medido en báscula (g) | `weight` |

Opcionales para SCADA y paletizado: `N_CajasTotal`, `N_Pallets`, `N_CajasPallet`, `LT226`, `G1` (bits = etapas E0–E11), `Ensayo`, `Ensayo_N`.

## 3. Mensajes al MES

Tópico MQTT (opcional) `kuajo/mes/v1/<telemetry|batch>/<unidad>`; envío HTTP `POST /api/v1/integrations/node-red/events` con `Authorization: Bearer <MES_BRIDGE_TOKEN>`.

```json
{ "v":1, "id":"plc-lx3k2-1-ab12", "type":"batch", "at":1796491200000, "unit":"U-233", "event":"started", "recipe":"Y3", "target":12 }
{ "v":1, "id":"plc-lx3k3-2-cd34", "type":"telemetry", "at":1796491202000, "unit":"U-233", "status":"running", "good":4, "scrap":0, "temperature":11.6, "weight":1002.4 }
{ "v":1, "id":"plc-lx3m9-9-ef56", "type":"batch", "at":1796491290000, "unit":"U-233", "event":"completed", "good":12, "scrap":0 }
```

`at` es la hora UTC en ms del equipo (el MES acepta 30 s de atraso). `id` debe ser único por mensaje (se deduplica).

El nodo Function en `traductor-plc-mes.js` acepta tags de P1 y el JSON `kuajo/l1/v3/plc/estado` validado por P3. Al cerrar un lote usa los contadores de la misma lectura que marca el cierre. El flujo `node-red-observer.json` reenvía por HTTPS los tipos `telemetry` y `batch`. Para el ensayo conserva el orden de los eventos y reutiliza el ID al reenviar un mensaje.

## 4. Comandos de planta (HMI/SCADA → PLC)

| Tag | Efecto |
| --- | --- |
| `HMI_Receta` (1–3) + `HMI_CargarLote` | Carga la receta en `Receta` y deja `LoteListo` (en E0, sin lote abierto) |
| `HMI_Start`, `HMI_Stop` | Marcha / paro |
| `HMI_Reset` | Lleva G1 a E0 cuando la línea está parada |
| `HMI_Ack` | Reconoce fallas (TT solo si la temperatura volvió a rango) |
| `HMI_LoteAck` | Confirma el fin de lote (E11 → E0) |
| `Ensayo` = 1 | Corre solo 2 lotes Y1 y 2 lotes Y3 |
| `SimRobot` | 1 = robot simulado en el PLC; 0 = RobotStudio responde `RB_PickOk` / `RB_CajaLlena` |

Cola de órdenes del MES para decidir la receta a cargar: `GET /api/v1/integrations/node-red/orders` (mismo token) → `plcRecipe` = valor para `HMI_Receta`.

## 5. Recetas (fuente única)

| Receta | Producto | Unidad | `HMI_Receta` | Peso (g) | TT-226 máx (°C) | Lote PLC | Por caja |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Y1 | Yogur de fresa | U-232 vasos | 1 | 150–156 (nom. 152) | 22 | 12 | 6 |
| Y2 | Yogur griego | U-232 vasos | 2 | 500–512 (nom. 505) | 12 | 8 | 4 |
| Y3 | Kéfir 1 L | U-233 botellas | 3 | 990–1015 (nom. 1000) | 12 | 12 | 6 |

El MES (catálogo v2) y el PLC (`Recetas[]`) usan estos valores. Si se cambian, deben cambiarse en ambos.

## 6. ERP ↔ MES

Contrato en `erp/integrations/MES.md`. La cantidad de la orden del ERP debe ser al menos el tamaño de lote del PLC (12 Y1/Y3, 8 Y2): el ERP rechaza resultados que superen la cantidad autorizada.

## 7. Arranque de laboratorio

`powershell -ExecutionPolicy Bypass -File mes\integrations\iniciar-laboratorio.ps1` abre ERP (integración, datos demo) y MES (observación conectado al ERP). Node-RED envía los mensajes a `http://127.0.0.1:4310/api/v1/integrations/node-red/events` con el `MES_BRIDGE_TOKEN` que muestra el script. El contrato completo de señales y tópicos está en `Contrato_Senales_Topicos_Kuajo_L1.pdf`.

Recorrido: ERP planeador → crear y liberar orden Y1 (12 u) → aparece liberada en el MES → `Ensayo`=1 o cargar Y1 en el PLC → el MES la pone en ejecución y cuenta → al terminar, Calidad registra controles y disposición → Supervisor cierra → el ERP recibe consumos, avance y cierre, ingresa el lote de producto terminado y calcula el costo real.

Con P3 en otro PC, inicia el MES en modo `observer` con `MES_HOST` en la IP de red, `MES_ORIGIN` con la URL HTTPS externa, `MES_TLS_CERT` y `MES_TLS_KEY` con un certificado válido para ese origen y `MES_BRIDGE_TOKEN` dedicado. Configura ese mismo token y la URL HTTPS del endpoint en P3. El ERP puede seguir escuchando en `127.0.0.1:4320`.
