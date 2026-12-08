# Node-RED de PC1

PC1 conecta el PLC emulado con NX y publica las señales del Contrato 1 para el SCADA P3. El flujo principal es [Kuajo_Equipo2_P1_V3.json](Kuajo_Equipo2_P1_V3.json).

## Arranque en Windows

1. Prepara NX 2412, Studio 5000 v32, Logix Emulate y RSLinx Classic con la [guía de arranque](../../GUIA_ARRANQUE_NX_PLC.md). Usa el tópico OPC DA **KUAJO3** apuntando al emulador local **AB_VBP-1, ranura 2**. PuenteKuajo.exe es x86 y utiliza las bibliotecas OPC instaladas con RSLinx. El código fuente del puente está incluido.
2. Instala Node-RED y Node.js con npm. El lanzador detecta la instalación de Node-RED en Windows o una instalación global bajo **%APPDATA%\npm**. Si usas otra ruta, configura **KUAJO_NODE_RED** con la ruta completa a **red.js**. Ejecuta [Iniciar_Kuajo_PC1.cmd](Iniciar_Kuajo_PC1.cmd). El lanzador instala las dependencias si faltan y copia el flujo principal a **runtime-nx/flows.json** la primera vez.
3. Abre el [editor de PC1](http://127.0.0.1:1881/) y selecciona **Debug → Estado PLC**. En el [diagnóstico OPC](http://127.0.0.1:1881/kuajo/pc1/estado) deben figurar **34 de 34** señales válidas. En el debug, **payload.llenado** muestra la presencia del vaso, la salida de la válvula y el tiempo del PLC.
4. PC1 usa el broker local en **127.0.0.1:1883** para el banco y el nodo **P3 · Contrato 1 · MQTT WSS** para el enlace con P3 en **wss://mqtt-dashboard.com:8884/mqtt**. P3 se ejecuta por separado con su propio flujo.

## Velocidades de la versión publicada

El ensamble de NX incluye los dos topes, las cuatro guías y las zonas de retirada. Las bandas de vasos y botellas están configuradas a **650 mm/s**, la de salida de cajas a **675 mm/s** y la de paletizado a **900 mm/s**.

Los temporizadores se ajustan en el emulador. Después de descargar el ACD, comprueba que el PLC esté en RUN y en G1.0, sin lote abierto ni pendiente de acuse. Desde PowerShell 7, ejecuta el ajuste y consulta los valores:

~~~powershell
.\AjustarVelocidadPLC.ps1 -Modo AplicarDoble
.\AjustarVelocidadPLC.ps1 -Modo Consultar
~~~

El ajuste deja las recetas de llenado Y1, Y2 y Y3 en **666, 2200 y 1000 ms**, el pesaje en **220 ms** y el tapado en **333 ms**.
