param([ValidateSet('Consultar','Aplicar150','AplicarDoble')] [string] $Modo = 'Consultar')
$ErrorActionPreference = 'Stop'
$bridge = Join-Path $PSScriptRoot 'PuenteKuajo.cs'
$rockwell = Join-Path ${env:ProgramFiles(x86)} 'Rockwell Software\RSLinx'
$csc = Join-Path $env:windir 'Microsoft.NET\Framework\v4.0.30319\csc.exe'
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('kuajo-presets-' + [Guid]::NewGuid())
$null = New-Item -ItemType Directory -Path $scratch
$src = Join-Path $scratch 'AjustePresets.cs'
$exe = Join-Path $scratch 'AjustePresets.exe'
$tags = Join-Path $scratch 'tags.json'
$plan = [ordered]@{
    'Recetas[0].TLlenado_ms' = 1333
    'Recetas[1].TLlenado_ms' = 4400
    'Recetas[2].TLlenado_ms' = 2000
    'T_Pesaje.PRE' = 333
    'T_Tapado.PRE' = 667
    'T_SimRobot.PRE' = 1000
    'T_SimRobot2.PRE' = 667
    'T_Palet.PRE' = 1000
}
if ($Modo -eq 'AplicarDoble') {
    $plan = [ordered]@{
        'Recetas[0].TLlenado_ms' = 666
        'Recetas[1].TLlenado_ms' = 2200
        'Recetas[2].TLlenado_ms' = 1000
        'T_Pesaje.PRE' = 220
        'T_Tapado.PRE' = 333
        'T_SimRobot.PRE' = 500
        'T_SimRobot2.PRE' = 333
        'T_Palet.PRE' = 333
    }
}
try {
    $signature = '    private static bool Writable(string tag, object value)'
    $code = Get-Content -LiteralPath $bridge -Raw
    if (!$code.Contains($signature)) { throw 'No se encontró el validador del puente OPC.' }
    $code = $code.Replace($signature, '    private static bool OriginalWritable(string tag, object value)')
    $shellCases = foreach ($entry in $plan.GetEnumerator()) { 'case "' + $entry.Key + '": return preset == ' + $entry.Value + ';' }
    $code = $code.Replace('    private static bool IsLocalEmulator', @"
    private static bool Writable(string tag, object value)
    {
        if (!(value is int)) return false;
        int preset = (int)value;
        switch (tag)
        {
            $($shellCases -join [Environment]::NewLine)
            case "Receta.TLlenado_ms": return preset == $($plan["Recetas[0].TLlenado_ms"]) || preset == $($plan["Recetas[1].TLlenado_ms"]) || preset == $($plan["Recetas[2].TLlenado_ms"]);
            default: return false;
        }
    }

    private static bool IsLocalEmulator
"@)
    $watch = [ordered]@{ G1 = 'DINT'; LoteListo = 'BOOL'; LoteCerrado = 'BOOL'; 'Receta.Codigo' = 'DINT';
        'Receta.TLlenado_ms' = 'DINT'; 'T_Llenado.PRE' = 'DINT'; 'T_Llenado.DN' = 'BOOL'; 'T_RobotTO.PRE' = 'DINT' }
    foreach ($tag in $plan.Keys) { $watch[$tag] = 'DINT' }
    $watch | ConvertTo-Json -Compress | Set-Content -LiteralPath $tags -Encoding utf8NoBOM
    Set-Content -LiteralPath $src -Value $code -Encoding utf8BOM
    & $csc /nologo /platform:x86 /target:exe "/out:$exe" /reference:System.Web.Extensions.dll "/reference:$rockwell\OpcNetApi.dll" "/reference:$rockwell\OpcNetApi.Com.dll" $src
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo compilar el ajuste de presets.' }
    $readRequest = '{"op":"read","topic":"KUAJO3"}'
    $initial = $readRequest | & $exe | ConvertFrom-Json
    if (!$initial.ok -or @($initial.errors.PSObject.Properties).Count) {
        throw "Lectura OPC incompleta. $($initial.error) $($initial.errors | ConvertTo-Json -Compress)"
    }
    if ($Modo -eq 'Consultar') { $initial.values | ConvertTo-Json; return }
    if ($initial.values.G1 -ne 1 -or $initial.values.LoteListo -or $initial.values.LoteCerrado) {
        throw 'El ajuste requiere G1.0 y ningún lote abierto o pendiente de acuse.'
    }
    if ($initial.values.'Receta.Codigo' -in 1,2,3) {
        $index = $initial.values.'Receta.Codigo' - 1
        $plan['Receta.TLlenado_ms'] = $plan["Recetas[$index].TLlenado_ms"]
    }
    $write = @{op='write';topic='KUAJO3';values=$plan} | ConvertTo-Json -Depth 5 -Compress
    $result = $write | & $exe | ConvertFrom-Json
    if (!$result.ok) { throw $result.error }
    $actual = $readRequest | & $exe | ConvertFrom-Json
    foreach ($entry in $plan.GetEnumerator()) {
        if ($actual.values.($entry.Key) -ne $entry.Value) { throw "No se confirmó $($entry.Key)." }
    }
    $actual.values | ConvertTo-Json
} finally {
    foreach ($file in $tags,$exe,$src) {
        if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
    }
    Remove-Item -LiteralPath $scratch
}
