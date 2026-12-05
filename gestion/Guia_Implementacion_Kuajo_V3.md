# Guía de implementación del modelo digital Kuajo V3

**Proyecto Integrador APM 2026-2 · Equipo 2 · 5 de diciembre de 2026**

Esta guía actualiza la implementación de la línea digital de yogures de Lácteos Pomar. Los tres portátiles deben usar el mismo contrato de señales y ensayar las rutas de **vasos Y1/Y2** y **botellas Y3**, el **encajonado U-242** y la **salida de cajas hacia U-241**. Las instrucciones de RobotStudio y Node-RED son una especificación de implementación para adaptar las estaciones y flujos del reto.

## Alcance que se puede demostrar

| Tramo | Representación en V3 | Cómo mostrarlo |
|---|---|---|
| Preparación y proceso | U-211, tren térmico U-212, fermentadores U-221 a U-224, enfriador U-225, separador U-228, maduración U-227 y CIP aparecen en los componentes CAD de aguas arriba. | Recorrido visual en NX. El diccionario de 34 conexiones carece de señales para controlar estas etapas desde el PLC. |
| U-226 y U-232 | Pulmón con nivel, llenado y sellado de vasos, báscula, rechazo y entrega al encajonado. | Y1 fresa o Y2 griego. El nivel, la temperatura y el peso son variables de simulación. |
| U-233 y U-234 | Banda de botellas, llenado temporizado, tapado por temporizador, inspección y rechazo. | Y3 kéfir. El peso se calcula en el PLC. El fin de tapado proviene de `T_Tapado.DN`. |
| U-242 | Un GRAFCET reutiliza el mismo intercambio de encajonado para vasos y botellas. En NX el sumidero retira el envase tras la confirmación del robot. | RobotStudio reproduce la toma y colocación con geometría local. MQTT sincroniza el pedido y la confirmación. |
| U-241 y despacho | M-241 transporta cajas, YS-241 detecta y XY-241 activa el sumidero de cajas. R70 acumula cajas y pallets. | Transporte y contabilización en NX/PLC. El IRB 460 de paletizado, la envolvedora, el etiquetado y la cámara A-611 aportan contexto visual. |

**Punto de partida.** El respaldo V2 registra una corrida Y1 de 12 vasos y dos cajas. V3 amplía el modelo. El último registro de borrado enumera 34 conexiones OPC DA en el ensamble y las elimina. Antes de presentar V3 como funcional, hay que restaurar o verificar el mapeo y registrar una corrida posterior.

**Archivos de trabajo.** Abrir el ensamble `06_gemelo_nx/KUAJO_L1_MCD.prt` desde su carpeta completa y el controlador `07_plc/KUAJO_L1_V3.ACD`. Usar `KUAJO_L1_V3.L5X` y `Kuajo_Rungs_V3.txt` para consultar la implementación. Conservar el respaldo `_respaldo_antes_aguas_arriba/` para regresar al ensayo V2 en una carpeta separada.

**Consulta rápida.** Contrato y recetas en la página 2. Portátil 1 en las páginas 3–6. Portátil 2 en las páginas 7–8. Portátil 3 en la página 9. Tópicos, esquema de datos y pruebas en las páginas 10–12.

<!-- pagina -->

## Contrato común para los tres portátiles

| Equipo | Aplicaciones y enlace local | Responsabilidad |
|---|---|---|
| P1 · Gemelo y PLC | NX MCD ↔ RSLinx Classic ↔ Logix Emulate mediante OPC DA. Node-RED P1 ↔ PLC mediante la conexión de lectura/escritura disponible en el laboratorio. | Ejecutar GRAFCET, aplicar recetas, publicar estado y escribir la confirmación ABB. Para acreditar EtherNet/IP, verificar el trayecto CIP y el destino realmente utilizados. El acceso OPC DA por sí solo acredita OPC DA. |
| P2 · Celda ABB | RobotStudio y controlador virtual ↔ gateway OPC UA ↔ Node-RED P2. | Leer receta y pedido, ejecutar la trayectoria local, publicar PICK_OK y CAJA_LLENA. |
| P3 · Supervisión | Node-RED Dashboard ↔ broker MQTT ↔ P1 y P2. Histórico local en SQLite. | Operar, mostrar estado observado, registrar alarmas y producción, confirmar el lote después de guardarlo. |

Usar el broker del reto y un prefijo común específico para esta revisión. En esta guía se propone **`kuajo/l1/v3`**. Los sufijos de la tabla se concatenan a ese prefijo. Asignar un identificador MQTT distinto a cada cliente y comprobar el acceso de cada portátil antes de integrar la demo.

| Receta PLC | Ruta | Peso nominal y aceptado | Llenado | Caja y lote | Temperatura normal y máxima |
|---|---|---|---|---|---|
| 1 · Y1 fresa | U-232 · vaso | 152 g · 150–156 g | 2,0 s | 6 por caja · 12 por lote | 20 °C · 22 °C |
| 2 · Y2 griego | U-232 · vaso | 505 g · 500–512 g | 6,6 s | 4 por caja · 8 por lote | 10 °C · 12 °C |
| 3 · Y3 kéfir | U-233 · botella | 1.000 g · 990–1.015 g | 3,0 s | 6 por caja · 12 por lote | 9 °C · 12 °C |

Los valores corresponden a `Recetas[0..2]` de V3. Los campos `VasosCaja` y `VasosLote` son nombres históricos del UDT. En Y3 se cuentan **botellas**. P1 envía `RB_Receta` como entero y P2 y P3 aceptan **1, 2 y 3**. Usar «sin receta» cuando el PLC aún no cargó una. El patrón ABB base es 2 × 3 para Y1 y 2 × 2 para Y2. Para Y3, probar un patrón de seis ubicaciones, por ejemplo 2 × 3, y verificarlo con la caja y la herramienta de botellas.

**Orden de puesta en marcha.** P1 valida NX y PLC con `SimRobot=1`. P2 prueba el ABB localmente con las tres recetas. P3 verifica telemetría y comandos con ambos equipos. Para el ensayo integrado, detener la línea, dejar el pedido y las confirmaciones en cero, poner `SimRobot=0` y rearmar con el ABB conectado.

<!-- pagina -->

## Portátil 1 · Preparación de NX y Logix Emulate

1. Copiar la carpeta completa `06_gemelo_nx/` a la ubicación de trabajo y abrir `KUAJO_L1_MCD.prt`. Comprobar que el ensamble carga las referencias base, `UP_*`, `BOT_*` y `PAL_*`. Los STEP son fuentes geométricas para reparar componentes si faltan.
2. Abrir `KUAJO_L1_V3.ACD`, verificar el controlador y confirmar el dispositivo de destino en el backplane virtual antes de descargar. En RSLinx Classic, usar RSWho para verificar la ranura. El respaldo usaba la ranura 2. En DDE/OPC → Topic Configuration, asociar el tópico `KUAJO` al destino comprobado.
3. Arrancar con la línea en paro. Verificar `Ensayo.0=0`, `HMI_CargarLote=0`, el estado de `LoteListo` y las confirmaciones del robot. El L5X contiene `HMI_CargarLote=1` y `SimRobot=1` como valores guardados. Si ya se cargó un lote, resolverlo antes de probar la carga desde P3. El RESET de G1 conserva `LoteListo`.
4. Abrir la configuración externa de señales en NX MCD y seleccionar OPC DA y `RSLinx OPC Server`. Examinar las conexiones activas. Usar la ruta que muestra el navegador OPC. Los registros guardaron rutas como `KUAJO.Online.M233`. En un cliente de RSLinx puede aparecer como `[KUAJO]M233`.
5. Si faltan conexiones, reconstruir la tabla de las dos páginas siguientes, una por tag. Verificar correspondencia, sentido, calidad de dato y tipo efectivo. Evitar volver a ejecutar los journals de borrado o construcción sobre la única copia. El journal D original reconstruye únicamente las 22 conexiones base.
6. En pruebas aisladas, comprobar primero `M232`, `YS232`, `LT226` y `TT226`. Agregar `M233`, `YS233`, `M241` y `YS241`. En el PLC los discretos son BOOL y los analógicos REAL. En NX algunos adaptadores usan enteros 0/1 y números de doble precisión. Verificar la conversión con un valor conocido y una transición 0→1→0. Guardar el ensamble y repetir la lectura después de reabrirlo.

| Verificación de NX | Resultado esperado |
|---|---|
| Vasos | La fuente crea un solo vaso por ciclo, la banda lo lleva al puesto y la báscula y el sensor de picking responden en el orden previsto. |
| Botellas | `TS_M233` y `TS_M233B` transportan hacia U-242. En el ajuste G4 se quitó el cuerpo de colisión del tope de botellas. Verificar que la parada por `YS233` deja una sola botella en el puesto y que sale sin atascarse al reactivarse la banda. |
| Cajas | `SNK_CAJAS` fue retirado en G para permitir el recorrido hacia U-241. Verificar transferencia de M-242 a M-241, detección en `YS241` y retirada al activar `XY241`. La salida debe volver a liberar el sensor antes de contar la siguiente caja. |

<!-- pagina -->

## Portátil 1 · Mapeo OPC DA de vasos y pulmón

**Sentido de las señales.** PLC → NX equivale a entrada del adaptador MCD. NX → PLC equivale a salida del adaptador. El nombre remoto es el mismo que el tag PLC, con el prefijo del servidor seleccionado.

| Tag PLC y NX | Adaptador NX | Sentido | Función |
|---|---|---|---|
| M232 | SA_ACTUADORES | PLC → NX | Banda de vasos |
| M242 | SA_ACTUADORES | PLC → NX | Banda compartida de cajas |
| XY232A | SA_ACTUADORES | PLC → NX | Fuente de vasos |
| XY232B | SA_ACTUADORES | PLC → NX | Tope de vasos |
| XY232C | SA_ACTUADORES | PLC → NX | Cabezal de sellado |
| XY234 | SA_ACTUADORES | PLC → NX | Expulsor de vasos |
| XY242A | SA_ACTUADORES | PLC → NX | Retirada de vaso tras PICK_OK |
| XY242B | SA_ACTUADORES | PLC → NX | Fuente de cajas |
| LV226 | SA_PULMON | PLC → NX | Entrada al pulmón |
| XV232 | SA_PULMON | PLC → NX | Salida del pulmón para llenado de vasos |
| YS232 | SA_SENSORES | NX → PLC | Vaso en llenado |
| ZSC232 | SA_SENSORES | NX → PLC | Confirmación de sellado de vaso |
| YS234A | SA_SENSORES | NX → PLC | Vaso en báscula |
| YS234B | SA_SENSORES | NX → PLC | Vaso en rechazo |
| YS242A | SA_SENSORES | NX → PLC | Vaso en picking |
| YS242B | SA_SENSORES | NX → PLC | Caja en posición |
| LT226 | SA_PULMON | NX → PLC | Nivel simulado del pulmón, en % |
| TT226 | SA_SIM | NX → PLC | Temperatura simulada, en °C |
| WT234 | SA_SIM | NX → PLC | Peso simulado del vaso, en g |
| SIM_WNOM | SA_SIM | PLC → NX | Parámetro de simulación de peso nominal |
| SIM_WERR | SA_SIM | PLC → NX | Parámetro de simulación de error de peso |
| SIM_TT | SA_SIM | PLC → NX | Parámetro de simulación de temperatura |

**Conteo para la rúbrica.** Las 22 conexiones de la base corresponden a **9 sensores, 10 actuadores y 3 parámetros**. En V3 se agregan **12 conexiones** en las tres familias de la siguiente página.

<!-- pagina -->

## Portátil 1 · Mapeo OPC DA de botellas y paletizado

| Tag PLC y NX | Adaptador NX | Sentido | Función |
|---|---|---|---|
| M233 | SA_BOTELLAS | PLC → NX | Bandas de botellas y de transferencia |
| XY233A | SA_BOTELLAS | PLC → NX | Fuente de botellas |
| XY233B | SA_BOTELLAS | PLC → NX | Control del tope visual de botellas |
| XY234B | SA_BOTELLAS | PLC → NX | Expulsor de botellas |
| XY242C | SA_BOTELLAS | PLC → NX | Retirada de botella tras PICK_OK |
| YS233 | SA_SENSORES_BOT | NX → PLC | Botella en llenado |
| YS234C | SA_SENSORES_BOT | NX → PLC | Botella en báscula |
| YS234D | SA_SENSORES_BOT | NX → PLC | Botella en rechazo |
| YS242C | SA_SENSORES_BOT | NX → PLC | Botella en picking |
| M241 | SA_PALETIZADO | PLC → NX | Banda de salida hacia paletizado |
| XY241 | SA_PALETIZADO | PLC → NX | Retirada de caja en U-241 |
| YS241 | SA_PALETIZADO | NX → PLC | Caja detectada en U-241 |

**Total V3 previsto: 34 conexiones, con 14 sensores, 17 señales de actuación y 3 parámetros.** El conteo de actuación incluye fuentes, sumideros y el mando del tope visual. Registrar por separado cuáles se verificaron en línea. No sumar actuadores ni sensores de los módulos CAD de aguas arriba.

## Portátil 1 · Secuencia y diagnóstico

| Señal o rutina | Interpretación para P2 y P3 |
|---|---|
| R05 y `LineaBot` | `Receta.Codigo=3` conmuta las señales de puesto, báscula, rechazo y picking a botellas. `W_Medido` copia `WT234` en vasos. En Y3 calcula `SIM_WNOM + SIM_WERR` con `YS234C` activo. |
| R10 y R30 | C0 exige marcha, lote y temperatura bajo el límite. El nivel mayor a 20 % se exige para vasos. R30 abre LV226 por debajo de 25 % y cierra por encima de 85 %. |
| R20, R21 y R22 | G1.0 espera lote/arranque. 1 alimenta, 2 llena, 3 sella o tapa, 4 lleva a báscula, 5 pesa, 6 rechaza, 7 lleva a pick, 8 solicita, 9 retira y cuenta, 10 cambia caja y 11 espera confirmación de lote. `G1` es una máscara de bits. |
| R40 | `HMI_Receta` acepta 1–3. `HMI_CargarLote` se acepta en G1.0 con `LoteListo=0` y el PLC limpia el pulso. `Ensayo.0` automatiza cargas y confirmaciones. Mantenerlo apagado en integración para que P3 controle esas acciones. |
| R60 | `RB_Receta` refleja la receta activa y `RB_Marcha` la marcha. En G1.8, el PLC da hasta 10 s de marcha para la confirmación del robot. La discrepancia se evalúa contra el conteo de caja del PLC. |
| R70 | `M241=Marcha`. Con `YS241` activo 1,5 s, `XY241` retira la caja y un flanco incrementa el conteo. Con `CajasPorPallet=4`, se suma un pallet y se reinicia `N_CajasPallet`. La temporización depende de `YS241` y sigue siendo evaluada en paro. Verificar qué salida queda activa en cada STOP. |

Para mostrar el paso de GRAFCET a Ladder, usar **G1.7 → G1.8 → G1.9**. En V3 se puede seguir el mismo ejemplo para Y3 con `YS242C → S_Pick → RB_SolPick → RB_PickOk → XY242C`.

<!-- pagina -->

## Portátil 1 · Puente Node-RED del PLC

1. Partir del flujo P1 del reto y verificar lectura y escritura con el emulador aislado. Leer los tags en un conjunto coherente, con una referencia inicial de 500 ms. Mostrar desconexión si la última lectura dejó de ser válida. Los datos inválidos deben mostrarse como no disponibles.
2. Publicar `plc/estado` con los nombres JSON de la página 11. Leer también `RB_Marcha` y `RB_SolPick` para emitir `plc/robot`. El PLC gobierna recetas, setpoints y contadores. P3 muestra el estado devuelto por P1 y usa las órdenes documentadas para solicitar cambios.
3. Para obtener la etapa, localizar el único bit activo entre G1.0 y G1.11. Si no existe un único bit o la lectura es inválida, publicar etapa indeterminada y conservar `G1` para diagnóstico. En la vista de botellas usar `W_Medido` como peso. `WT234` corresponde a vasos.
4. En `plc/cmd`, mapear START, STOP, RESET y ACK a `HMI_Start`, `HMI_Stop`, `HMI_Reset` y `HMI_Ack`. Escribir uno por acción y comprobar la respuesta por telemetría. Aceptar RESET operativo en paro. En `plc/lote` escribir primero `HMI_Receta` y, tras confirmar la escritura, pulsar `HMI_CargarLote`. Vincular el ID de P3 únicamente cuando `Lote_Num` cambie y se confirmen la receta y `LoteListo`.
5. Para un pedido nuevo, publicar `marcha`, `receta`, `sol_pick`, `epoch` y `pick_id` en `plc/robot`. Generar `pick_id` al subir `RB_SolPick` y mantenerlo al bajar. Mantener la misma sesión durante todo el intercambio y refrescar el mensaje cada 500 ms. El robot debe tratar los refrescos como el mismo pedido.
6. Aceptar `robot/hs` solo si `SimRobot=0`, el mensaje está fresco y coincide con `epoch` y `pick_id`. Al confirmar, escribir primero `RB_CajaLlena` y después `RB_PickOk`, o escribir los dos en una operación soportada por el enlace. Al terminar, bajar primero `RB_PickOk` y después liberar `RB_CajaLlena`. El PLC utiliza el primer flanco de entrada a G1.9 para comprobar el conteo.
7. En `plc/sim`, escribir únicamente los campos presentes a `HMI_FallaPeso` y `HMI_FallaTT`. Peso aplica −20 g al siguiente rechazo y se limpia con G1.6. Temperatura aplica +5 °C y se mantiene hasta que P3 la desactive. En `plc/loteack`, verificar el ID y el número de lote cerrado antes de pulsar `HMI_LoteAck`.

**Pérdida de comunicación.** Si se vence el plazo del enlace con el ABB durante una operación integrada, detener la línea, invalidar el pedido y evitar aplicar mensajes atrasados. Si se perdió el enlace local al PLC, verificar el paro desde el operador o el emulador. Para rearmar, confirmar el estado de NX, del robot y de la caja, llevar el intercambio a cero y emitir un nuevo START. Un pick de resultado incierto requiere reconciliar conteos antes de repetirlo.

<!-- pagina -->

## Portátil 2 · RobotStudio y selección de tres recetas

1. Abrir la estación del reto, guardar una copia V3 y verificar controlador virtual, TCP, sistema de coordenadas, dispositivo de agarre y volumen alcanzable. Usar la geometría de vaso y botella que se va a mostrar. Enseñar puntos de recogida y caja para cada formato. La ubicación del NX sirve de referencia visual. Las coordenadas deben enseñarse en el sistema de la estación ABB.
2. Sustituir `di_RecetaY2` por una **Group Input `gi_Receta`** que represente 1, 2 y 3. Leerla en RAPID con `GInput(gi_Receta)` si el controlador y el gateway exponen la señal como grupo. Si el gateway solo expone bits, usar `di_RecetaBit0` y `di_RecetaBit1`, con 00 sin receta, 01 Y1, 10 Y2 y 11 Y3. Escribir ambos bits antes de habilitar el pedido y mantener la receta estable durante el pick.
3. En el RAPID, sustituir la lógica binaria de `LeerReceta` por selección de tres perfiles. Cada perfil fija plantilla, TCP, puntos, altura de aproximación, paso y patrón de caja. Mantener seis posiciones para Y3 y verificar holgura, alcance, agarre y colisiones. Para cada pedido válido, Station Logic debe crear **un solo envase** de la plantilla seleccionada. Adaptar `do_CrearVaso` a un disparo por formato o separar las fuentes de vasos y botellas.
4. Simular con la puerta cerrada y la cortina libre. Validar la condición de enclavamiento con ambos estados, verificar que se genera `do_Falla` y que la recuperación requiere rearmar el ciclo sin duplicar el pick. El STOP del SCADA es operativo en este banco virtual.

| Señales P2 | Dirección respecto de ABB | Uso |
|---|---|---|
| `di_Marcha`, `di_SolPick`, `gi_Receta` o sus dos bits | Node-RED P2 → ABB | Habilitación, pedido por nivel y selección del formato |
| `di_PuertaCerrada`, `di_CortinaOK` | Simulación → ABB | Enclavamientos virtuales, asociados a la puerta y cortina de la estación |
| `di_SysMotorOn`, `di_SysStart`, `di_SysStop` | Node-RED P2 → ABB | Acciones de sistema disponibles en el controlador virtual del reto |
| `do_PickOk`, `do_CajaLlena`, `do_EnCiclo`, `do_Falla` | ABB → Node-RED P2 | Confirmaciones, actividad y fallo observado |
| `do_Vacio`, disparo de fuente y `nPicks` | RAPID / Station Logic | Agarre, creación de la pieza y conteo. Exponer `nPicks` solo si el gateway permite leerlo. |

**Armado de caja.** Cargar el perfil al aceptar una receta. Tras colocar el envase y verificar su liberación, incrementar la posición de caja. Activar `do_CajaLlena` junto con `do_PickOk` en la última posición y sostener ambas salidas hasta que `di_SolPick` baje. Las cajas simuladas del ABB y de NX se sincronizan por conteo. Si se cambia de receta o se aborta una caja parcial, reconciliar el conteo con P1 antes de reiniciar.

<!-- pagina -->

## Portátil 2 · Gateway OPC UA y prueba local

1. Reutilizar el endpoint y las señales de sistema de la estación del reto. En el navegador OPC UA, localizar los NodeId efectivos y su tipo para cada señal. Probar con el controlador virtual en el modo apropiado y con permisos de escritura sobre las entradas de simulación. Las señales de salida se leen del ABB.
2. Suscribirse a `plc/robot`. En un pedido nuevo, verificar que el ABB esté habilitado, la receta sea válida y la sesión coincida. Escribir receta y habilitación, confirmar su aplicación y después subir `di_SolPick`. Conservar `epoch` y `pick_id` hasta completar el intercambio. Un mensaje repetido del mismo pedido actualiza su vigencia, sin generar una segunda pieza.
3. Al recibir el flanco de `do_PickOk`, leer una instantánea de `do_PickOk` y `do_CajaLlena`. Si el OPC UA notifica tags por separado, leer ambos al detectar el flanco o confirmar la última posición antes de retransmitir. Publicar el par coherente en `robot/hs`. Después de que caiga `sol_pick`, bajar `di_SolPick` y publicar las dos salidas en cero al observar su liberación.
4. En `robot/cmd`, procesar START verificando primero el resultado de Motors On y luego la orden Start. Conservar los tiempos de pulso probados en el reto. Para STOP, quitar la habilitación de trabajo y aplicar la acción de sistema del controlador virtual. Publicar por separado la orden aceptada y el estado observado del controlador o de `do_EnCiclo`.
5. Publicar `robot/estado` con disponibilidad del ABB, modo, receta aplicada, `en_ciclo`, `falla`, puerta y cortina cuando estén disponibles, y conteo si se puede leer. Si la OPC UA pierde calidad o P1 deja de reportar, deshabilitar nuevos pedidos y marcar P2 como indisponible en P3. Tras reconectar, sincronizar en reposo con un nuevo armado del operador.

| Prueba local en RobotStudio | Evidencia que debe quedar |
|---|---|
| Y1 y Y2 | Una caja de seis vasos 2 × 3 y otra de cuatro 2 × 2. Confirmación de caja solo en la última posición. |
| Y3 | Una caja de seis botellas con perfil, herramienta y objetivos de botella. Captura del código de receta aplicado y de la última confirmación. |
| Intercambio por nivel | Tras subir el pedido, el ABB confirma una sola vez. Mantener el pedido alto conserva la confirmación. Bajar el pedido libera ambas salidas. |
| Tiempo de respuesta | Medir desde G1.8 hasta la confirmación visible en P1. Mantener margen bajo el temporizador de 10 s, incluidas las demoras de comunicación. |
| Pausa y reanudación | Mostrar condición observada del controlador, conservación o reconciliación de la caja parcial y recuperación sin segundos picks ni conteos dobles. |

Exportar la estación en el formato que use el laboratorio, el módulo RAPID y la tabla de NodeId. Guardar el export `Kuajo_Equipo2_P2_V3.json` con las credenciales fuera del archivo.

<!-- pagina -->

## Portátil 3 · SCADA en Node-RED

| Pantalla | Contenido y comportamiento |
|---|---|
| 1 · Sinóptico | Dibujar preparación, fermentación y maduración como CAD de referencia. Resaltar por telemetría las ramas U-232 y U-233, la salida U-242/U-241, marcha y etapa G1. Mostrar conexión y antigüedad del último dato de cada equipo. |
| 2 · Operación y lotes | Selector Y1/Y2/Y3 con ruta y unidades por caja. Mostrar solicitud y receta confirmada por separado. Controles de carga, START, STOP, RESET, ACK y simulación, con permisos según el rol del banco. |
| 3 · Robot y fin de línea | Estado del ABB y del handshake, caja en posición, cajas detectadas, cajas del pallet actual, pallets acumulados y capacidad de demostración. Indicar si `SimRobot` está activo. Diferenciar el encajonador ABB de la representación de U-241. |
| 4 · Alarmas y tendencias | Graficar `LT226`, `TT226` y `W_Medido` con unidades y receta, diferenciando datos inválidos. Registrar comienzo, reconocimiento y cierre de alarmas TT alta, robot, rechazos, LT baja y discrepancia. |
| 5 · Histórico y OEE | Registrar por lote receta, número de PLC, ID del operador, tiempo de inicio y fin, buenos, rechazos y OEE de demostración. Mostrar por separado cajas/pallets acumulados o sus diferencias respecto al inicio del lote. |

1. Habilitar la carga cuando P1 esté al día, G1 esté en etapa 0 y `LoteListo=0`. Tras publicar `plc/lote`, esperar `lote_num` y receta confirmados. Identificar claramente Y3 como botellas. Enviar START/STOP de la línea a P1 y del ABB a P2. Mostrar respuesta por telemetría. Para el arranque coordinado, habilitar y verificar P2 antes de arrancar P1.
2. Medir tiempo planificado de la demo desde el inicio definido del lote hasta el cierre, registrando tiempo en marcha y pausas. Disponibilidad = tiempo en marcha ÷ tiempo planificado. Rendimiento = unidades procesadas × tiempo de ciclo ideal definido por receta ÷ tiempo en marcha. Calidad = buenos ÷ (buenos + rechazos). OEE = producto de los tres, con resultados sin dato si falta el denominador o el ciclo ideal. Marcar rendimientos superiores a 100 % como señal para revisar el estándar. Los 2,0, 6,6 y 3,0 s son tiempos de llenado. Medir el ciclo total sin fallas para fijar el estándar de cada formato.
3. Cuando `lote_cerrado=true`, guardar un registro en SQLite con clave única de lote y conservar el número PLC para el acuse. Hacer el guardado idempotente, verificar el éxito de escritura y solo entonces enviar `plc/loteack`. En caso de reinicio, conciliar el registro persistente con el lote que sigue cerrado antes de reenviar el acuse.
4. En G1.11 se registró el final del **encajonado**. La última caja puede estar en tránsito a U-241. Mantener un indicador de salida pendiente hasta observar la caja aguas abajo. Para comparar cajas por lote o registrar una prueba de paletizado, dejar drenar U-241 antes de cargar el siguiente lote.

Guardar el flujo como `Kuajo_Equipo2_P3_V3.json` y anexar el esquema del histórico y una captura de cada pantalla. P1 debe guardar su export como `Kuajo_Equipo2_P1_V3.json`.

<!-- pagina -->

## Tópicos MQTT compartidos

| Sufijo | Ruta | QoS y retención | Datos acordados |
|---|---|---|---|
| `plc/estado` | P1 → P3 | 0 · no | `ts`, etapa, receta numérica, marcha, lote, variables, alarmas y contadores. |
| `plc/cmd` | P3 → P1 | 1 · no | `id, ts, cmd` con START, STOP, RESET o ACK. |
| `plc/lote` | P3 → P1 | 1 · no | `id, ts, lote_id, receta` con receta 1, 2 o 3. |
| `plc/sim` | P3 → P1 | 1 · no | `id, ts` y campos booleanos `falla_peso`, `falla_tt`. |
| `plc/loteack` | P3 → P1 | 1 · no | `id, ts, lote_id, lote_num` del registro guardado. |
| `plc/robot` | P1 → P2 | 1 · no | `ts, epoch, pick_id, marcha, receta, sol_pick`. |
| `robot/hs` | P2 → P1 | 1 · no | `ts, epoch, pick_id, pick_ok, caja_llena`. |
| `robot/estado` | P2 → P3 | 0 · no | `ts, disponible, receta, en_ciclo, falla` y estados observados. |
| `robot/cmd` | P3 → P2 | 1 · no | `id, ts, cmd` con START o STOP. |
| `robot/seg` | P3 → P2 | 1 · no | Opcional para demo. `id, ts, puerta, cortina` en modo simulación. |
| `p1/online`, `p2/online`, `p3/online` | Cada cliente → resto | 1 · sí | Booleano de presencia MQTT con última voluntad en falso. La telemetría indica la disponibilidad efectiva del equipo. |
| `kpi/oee`, `lote`, `alarmas` | P3 → consumidor opcional | 0, 1, 1 · no | OEE, registro de lote y evento de alarma. |

`ts` se expresa en milisegundos UTC. Sincronizar relojes antes de ensayar. Como valores iniciales, publicar los estados y niveles activos cada 500 ms, considerar vencida la telemetría tras 2 s y descartar comandos de más de 3 s. Ajustar estos valores con las mediciones del enlace y comprobar el margen respecto al timeout del PLC. Procesar QoS 1 con deduplicación por `id` o por `epoch + pick_id` según el mensaje. Mantener sesiones MQTT limpias para comandos de operación. Los intercambios activos se retoman tras reconciliar con el operador.

```json
{"ts":1796472000000,"epoch":"p1-v3-ensayo-04","pick_id":17,"marcha":true,"receta":3,"sol_pick":true}
{"ts":1796472001500,"epoch":"p1-v3-ensayo-04","pick_id":17,"pick_ok":true,"caja_llena":false}
```

**Secuencia del pedido.** En G1.8 P1 mantiene `sol_pick=true`. P2 coloca el envase y mantiene `pick_ok=true`. P1 entra a G1.9, retira el envase de NX y baja `sol_pick`. P2 observa la bajada y devuelve `pick_ok=false`. P1 vuelve a alimentar o cambia caja según el conteo. Cada respuesta debe corresponder al pedido activo.

<!-- pagina -->

## Esquema de telemetría para el SCADA

Cada fila indica los nombres JSON publicados por P1 y su fuente en el PLC en el mismo orden. P3 usa estos nombres, conserva el tipo de dato y muestra las unidades a partir de la receta activa.

| Grupo | Campos de `plc/estado` | Fuente exacta |
|---|---|---|
| Identidad | `ts`, `epoch`, `disponible` | Hora UTC en ms, ID de la sesión de P1 y calidad de la lectura completa. |
| GRAFCET y operación | `g1`, `etapa`, `marcha`, `congelada`, `linea_bot`, `receta`, `sim_robot` | `G1`, bit activo de `G1`, `Marcha`, `X31`, `LineaBot`, `RB_Receta`, `SimRobot`. |
| Identidad de lote | `lote_id`, `lote_num`, `lote_listo`, `lote_cerrado` | ID asociado por P1 tras verificar la carga, `Lote_Num`, `LoteListo`, `LoteCerrado`. |
| Producción | `n_caja`, `n_lote`, `buenos`, `rechazos` | `N_Caja`, `N_Lote`, `N_Buenos`, `N_Rech`. |
| Variables | `nivel_pct`, `temperatura_c`, `peso_g`, `peso_vasos_g` | `LT226`, `TT226`, `W_Medido`, `WT234`. |
| Salidas | `salidas.M232`, `salidas.M233`, `salidas.M242`, `salidas.M241`, `salidas.XY241`, `salidas.LV226`, `salidas.XV232` | Tags homónimos. |
| Cajas y pallets | `caja_en_posicion`, `caja_en_paletizado`, `cajas_pallet`, `cajas_total`, `pallets`, `cajas_por_pallet` | `YS242B`, `YS241`, `N_CajasPallet`, `N_CajasTotal`, `N_Pallets`, `CajasPorPallet`. |
| Alarmas | `alarmas.activa`, `alarmas.tt_alta`, `alarmas.robot`, `alarmas.rechazos`, `alarmas.lt_baja`, `alarmas.discrepancia` | `FallaActiva`, `Falla_TT`, `Falla_Robot`, `Alm_Rechazos`, `Alm_LTBaja`, `Alm_Discrepancia`. |
| Robot visto desde P1 | `robot.pick_id`, `robot.sol_pick`, `robot.pick_ok`, `robot.caja_llena` | ID generado por P1, `RB_SolPick`, `RB_PickOk`, `RB_CajaLlena`. |

**Tipos del contrato.** Receta, etapa y contadores usan enteros. Las mediciones usan números. Marcha, indicadores, salidas, alarmas y niveles del robot usan booleanos JSON. Cuando falte una lectura, usar `null` y marcar `disponible=false` si el conjunto requerido perdió calidad. No convertir cadenas como «false» o «0» mediante una regla de verdad genérica. `lote_id`, `epoch` y `id` son cadenas. Usar `pick_id` entero dentro de cada sesión.

**Comandos correlacionados.** P3 genera un `id` único por acción. El `lote_id` vincula la solicitud, el registro de SQLite y el acuse de cierre. Ejemplo de una carga de Y3 y del acuse del mismo lote cuando el contador PLC confirma el número 5.

```json
{"id":"oper-021","ts":1796472000000,"lote_id":"Y3-261205-T1-01","receta":3}
{"id":"oper-022","ts":1796472200000,"lote_id":"Y3-261205-T1-01","lote_num":5}
```

Para la vista del robot, P3 combina el handshake observado en `plc/estado` con `robot/estado` publicado por P2. Si un valor de estado propio de RobotStudio carece de señal para observarlo, mostrarlo como no disponible.

<!-- pagina -->

## Pruebas de aceptación y entrega

| ID | Ensayo | Resultado observado que debe registrarse |
|---|---|---|
| V01 | NX ↔ PLC, con robot simulado | Verificar las 34 conexiones por nombre, tipo y sentido. Registrar entradas y salidas activadas, incluido el grupo de botellas y U-241. |
| V02 | Y1 y Y2 integrados con ABB | Y1 → 12 vasos y 2 cajas. Y2 → 8 vasos y 2 cajas. Capturar receta, tiempos de llenado, posiciones de caja y contador del PLC. |
| V03 | Y3 integrado con ABB | Y3 → 12 botellas y 2 cajas. Registrar `LineaBot=1`, tiempos de llenado y tapado, `W_Medido`, confirmación de pick y conteo. |
| V04 | Rechazo y alarma TT | Inyectar y mostrar un rechazo de vaso y uno de botella. Activar alta temperatura, observar fallo y paro, retirar la inyección y reconocer. |
| V05 | START/STOP de los tres portátiles | Mostrar los comandos en P3 y la respuesta en NX y ABB. Verificar el estado de la fase activa y observar `M232/M233`, `M242`, `M241` y `XY241` según la etapa. |
| V06 | Salida de cajas y pallet | Partir de una cuenta conocida. Verificar un conteo por caja y el incremento de `N_Pallets` al completar cuatro cajas. Con el setpoint actual, dos lotes completos de dos cajas permiten comprobarlo. |
| V07 | Histórico y fallo de enlace | Mostrar guardado, acuse y retorno a G1.0. Repetir el mismo evento y verificar que el histórico conserva un registro. Simular pérdida de comunicación y comprobar el rearme sin repetir el pick. |
| V08 | Evidencia de comunicaciones | Grabar OPC DA de P1, trayecto EtherNet/IP real si está disponible, OPC UA de P2 y topics MQTT en los tres equipos. Dejar visibles la petición y su confirmación. |

Guardar por prueba fecha, archivos exactos, receta, resultado esperado, resultado observado, estado y enlace al clip. La demostración de GRAFCET → Ladder debe mostrar la transición y sus tags en línea, además de la respuesta observable en NX.

**Diagnóstico rápido.** Si G1.0 no arranca, verificar `LoteListo`, `Marcha`, temperatura, nivel en recetas de vaso y `YS242B`. Si G1.8 se congela, revisar `SimRobot`, `RB_SolPick`, receta, `epoch/pick_id`, estado ABB y tiempo de respuesta. Si U-241 no cuenta, seguir la transferencia M242 → M241, `YS241`, `T_Palet.DN` y `XY241`. Si V3 pierde el mapeo, volver a la tabla OPC DA. Si se necesita presentar la evidencia original de Y1, abrir la pareja V2 del respaldo en una copia separada e identificarla como tal en el video.

**Referencias del proyecto.** Guía anterior `Guia_Linea_Digital_Kuajo_APM_2026-2.pdf`. Control V3 `07_plc/KUAJO_L1_V3.L5X` y `Kuajo_Rungs_V3.txt`. Configuración NX `06_gemelo_nx/log_D0.txt`, `log_G.txt`, `log_G4.txt`, journal G y listados de piezas. Corrida anterior `_respaldo_antes_aguas_arriba/LEEME.txt`. Evaluación `Rubrica_APM_2026-2_Sustentacion_Final.pdf`.
