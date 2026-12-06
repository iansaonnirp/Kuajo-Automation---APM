# Kuajo · Arranque de laboratorio ERP + MES integrados en este equipo (127.0.0.1, sin TLS).
# Uso, desde la raíz del proyecto:  powershell -ExecutionPolicy Bypass -File mes\integrations\iniciar-laboratorio.ps1
# Las claves de abajo son SOLO de laboratorio. Cámbialas antes de exponer los servicios fuera del equipo (y usa TLS).
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$common = @{
  # Token compartido ERP ↔ MES (cabecera Authorization: Bearer)
  ERP_MES_TOKEN = 'kuajo-lab-erp-mes-token-0123456789abcdef'
  # Token del puente Node-RED → MES. Configúralo también en Node-RED como MES_BRIDGE_TOKEN.
  MES_BRIDGE_TOKEN = 'kuajo-lab-node-red-token-0123456789abcdef'
}
$erp = $common + @{
  ERP_MODE = 'integration'; ERP_HOST = '127.0.0.1'; ERP_PORT = '4320'; ERP_SEED = 'demo'
  ERP_DB = (Join-Path $root 'erp\data\integration.sqlite')
  ERP_PASSWORD_ADMINISTRADOR = 'kuajo-lab-administrador'; ERP_PASSWORD_PLANEADOR = 'kuajo-lab-planeador'
  ERP_PASSWORD_COMPRAS = 'kuajo-lab-compras-01'; ERP_PASSWORD_ALMACEN = 'kuajo-lab-almacen-01'
  ERP_PASSWORD_VENTAS = 'kuajo-lab-ventas-001'; ERP_PASSWORD_FINANZAS = 'kuajo-lab-finanzas-01'
}
$mes = $common + @{
  MES_MODE = 'observer'; MES_HOST = '127.0.0.1'; MES_PORT = '4310'
  MES_DB = (Join-Path $root 'mes\data\observer.sqlite')
  ERP_URL = 'http://127.0.0.1:4320'
  MES_PASSWORD_SUPERVISOR = 'kuajo-lab-supervisor'; MES_PASSWORD_OPERADOR = 'kuajo-lab-operador-1'
  MES_PASSWORD_CALIDAD = 'kuajo-lab-calidad-01'
}
function Start-Kuajo($name, $folder, $vars) {
  $sets = ($vars.GetEnumerator() | ForEach-Object { "`$env:$($_.Key)='$($_.Value)'" }) -join '; '
  Start-Process powershell -ArgumentList '-NoExit','-Command',"`$host.UI.RawUI.WindowTitle='$name'; $sets; Set-Location '$root\$folder'; node server.mjs"
}
Start-Kuajo 'Kuajo ERP (integración)' 'erp' $erp
Start-Sleep -Seconds 2
Start-Kuajo 'Kuajo MES (observación)' 'mes' $mes
Write-Host ''
Write-Host 'ERP  http://127.0.0.1:4320   usuarios administrador / planeador / ...   clave kuajo-lab-<usuario> (ver este script)'
Write-Host 'MES  http://127.0.0.1:4310   supervisor kuajo-lab-supervisor · operador kuajo-lab-operador-1 · calidad kuajo-lab-calidad-01'
Write-Host 'Node-RED: MES_BRIDGE_URL=http://127.0.0.1:4310/api/v1/integrations/node-red/events'
Write-Host "          MES_BRIDGE_TOKEN=$($common.MES_BRIDGE_TOKEN)"
