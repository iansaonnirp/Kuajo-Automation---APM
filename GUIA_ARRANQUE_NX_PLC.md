# Arranque del gemelo Kuajo en otro computador

## 1. Descargar el proyecto

Si ya tienes el repositorio, abre una terminal en su carpeta y ejecuta `git pull --ff-only`. Para clonar la versión publicada con los ajustes de NX y PC1, usa el fork del proyecto:

```powershell
git clone https://github.com/iansaonnirp/Kuajo-Automation---APM.git
Set-Location Kuajo-Automation---APM
```

El banco requiere **Siemens NX con Mechatronics Concept Designer**, **Studio 5000 Logix Designer v32**, **Logix Emulate** y **RSLinx Classic con OPC DA disponible**. Los logs del proyecto identifican NX 2412.7002. Mantén juntos los archivos `.prt` de cada ensamble.

## 2. Elegir qué versión vas a probar

| Prueba | Ensamble NX | Controlador de Logix Emulate |
|---|---|---|
| **Primera prueba · V2** | [KUAJO_L1_MCD.prt del respaldo](_respaldo_antes_aguas_arriba/06_gemelo_nx/KUAJO_L1_MCD.prt) | [KUAJO_L1_V2.ACD del respaldo](_respaldo_antes_aguas_arriba/07_plc/KUAJO_L1_V2.ACD) |
| **Modelo ampliado · V3** | [KUAJO_L1_MCD.prt actual](06_gemelo_nx/KUAJO_L1_MCD.prt) | [KUAJO_L1_V3.ACD actual](07_plc/KUAJO_L1_V3.ACD) |

Empieza con **V2** para verificar la instalación con el lote Y1 de 12 vasos y 2 cajas que registra el respaldo. Abre los archivos directamente desde la carpeta de esa versión o copia el conjunto a una carpeta de trabajo aparte. Mantén cada pareja NX–PLC en su propia carpeta.

## 3. Preparar el emulador y OPC DA

1. Abre el **Chassis Monitor** de Logix Emulate y localiza o agrega el controlador emulado en una ranura libre. En el portátil original, el respaldo utilizó la **ranura 2**.
2. En RSLinx Classic, abre **Communications → Configure Drivers** y comprueba el driver del backplane virtual. En **RSWho**, verifica que el emulador aparezca en la ranura elegida.
3. Abre el `.ACD` de la versión elegida en Logix Designer. Selecciona el controlador virtual en **Who Active**, descarga el proyecto a ese emulador y pásalo a `RUN`. Comprueba que puedes observar `M232`, `YS232` y `LT226` en línea.
4. En **DDE/OPC → Topic Configuration**, crea o corrige el tópico `KUAJO` para V2 o `KUAJO3` para V3. Selecciona el emulador y su ranura en la fuente de datos. El tópico apunta al controlador de **tu** máquina.

## 4. Abrir NX y comprobar el intercambio

1. Abre el `.prt` de la misma versión y entra a **Mechatronics Concept Designer**. Comprueba que se carguen las referencias del ensamble. Selecciona **OPC DA** y **RSLinx OPC Server** en la configuración de señales externas.
2. Comprueba que los ítems apunten al tópico de la versión elegida. Busca `M232` y `YS232` con el navegador OPC. En NX se registraron rutas como `KUAJO.Online.M232` y, en el cliente RSLinx, el ítem puede mostrarse como `[KUAJO]M232`.
3. Pon a correr la simulación MCD y observa el intercambio en línea. `M232` es una orden **PLC → NX** y `YS232` es una confirmación **NX → PLC**. Si algún dato no cambia, verifica el tópico, la ranura, la calidad OPC y la dirección del mapeo.
4. **V2:** comprueba las **22 conexiones** guardadas. **V3:** el ensamble publicado incluye el mapeo OPC DA de **34 señales** para KUAJO3. Verifica la calidad de las lecturas en el diagnóstico de PC1 y consulta las tablas de la [guía V3](Guia_Implementacion_Kuajo_V3.pdf), páginas 4–5, si necesitas revisar el sentido de cada enlace.

## 5. Correr un lote Y1

1. Haz la prueba en el emulador local. Verifica `SimRobot=1` para que el PLC simule la confirmación del encajonador. En **V3**, mantén `Ensayo.0=0` para operar manualmente.
2. Espera a que `LoteListo=0` y G1 esté en espera (`G1.0=1`). Con la simulación de NX activa, escribe `HMI_Receta=1` y activa `HMI_CargarLote`. Confirma `LoteListo=1` y el cambio de `Lote_Num`. Si ya había un lote cargado, comprueba que sea Y1 antes de arrancar.
3. Activa `HMI_Start` desde Logix. Para Y1, el PLC requiere nivel por encima del mínimo y temperatura por debajo del máximo de la receta. Observa en NX el avance de los vasos y en Logix la secuencia de `G1`.
4. Cuando `LoteCerrado=1`, registra `N_Buenos=12` y la salida de **dos cajas**. Para terminar, activa `HMI_Stop`. Usa `HMI_LoteAck` después de registrar el resultado para liberar el lote cerrado.

**Si se detiene en una etapa:** anota la versión, la ranura del emulador, el bit activo de `G1`, el tag esperado y su valor real, y comparte una captura de NX y Logix en la misma toma. Para integrar RobotStudio y Node-RED en los tres portátiles, sigue la [guía V3](Guia_Implementacion_Kuajo_V3.pdf).

## 6. Arrancar Node-RED en PC1

Sigue el [arranque de PC1](08_nodered/pc1/README.md) para ejecutar el flujo, consultar el debug Estado PLC y aplicar los temporizadores acelerados al emulador.
