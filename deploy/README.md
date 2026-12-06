# Kuajo en alwaysdata

Un sitio Node.js sirve MES y ERP con prefijos separados y conserva SQLite en un directorio privado de la cuenta. La configuración inicial usa datos de demostración en el ERP y deja el MES listo para recibir observaciones. El bridge ERP–MES funciona dentro del mismo proceso. P3 se conecta al MES por HTTPS.

## Preparar la cuenta

Desde tu sesión SSH en alwaysdata, clona la versión publicada que incluya este directorio. Una copia dispersa evita descargar los modelos y videos.

```bash
git clone --depth 1 --filter=blob:none --sparse https://github.com/kuajoautomation/Kuajo-Automation---APM.git "$HOME/kuajo"
cd "$HOME/kuajo"
git sparse-checkout set deploy mes erp Marca_Kuajo
NODEJS_VERSION=26 node deploy/init-env.mjs https://TU-CUENTA.alwaysdata.net
```

El inicializador crea `$HOME/.kuajo/alwaysdata.env` con permisos privados y claves aleatorias. Si el archivo existe, conserva sus claves. Las bases se crean en `$HOME/.kuajo/data`. Para un ERP sin registros de ensayo, omite `ERP_SEED=demo` antes del primer arranque.

En **Web → Sites**, configura el sitio del subdominio de la cuenta como **Node.js**, con el directorio de trabajo `$HOME/kuajo`. En el comando sustituye `TU-CUENTA` por el nombre real.

```bash
NODEJS_VERSION=26 node --env-file=/home/TU-CUENTA/.kuajo/alwaysdata.env deploy/alwaysdata.mjs
```

Verifica `/mes/api/v1/health`, `/erp/api/v1/health` y el inicio de sesión en `/mes/` y `/erp/`. El proxy de alwaysdata termina TLS y establece la cabecera de protocolo. El proceso Node está destinado al servidor de sitios administrado por alwaysdata.

Para P3 configura `MES_BRIDGE_URL=https://TU-CUENTA.alwaysdata.net/mes/api/v1/integrations/node-red/events` y el `MES_BRIDGE_TOKEN` generado en el servidor. Comparte el token solo con P3. El token ERP–MES se conserva en el servidor y su API de integración queda interna.
