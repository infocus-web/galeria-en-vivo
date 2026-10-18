# Fotos en vivo — arma el instalador para Windows (FotosEnVivo-Setup.exe)
#
# Uso (desde cualquier carpeta):
#   powershell -ExecutionPolicy Bypass -File uploader\instalador\armar.ps1 -Url https://fotosenvivo.com
#
# Qué hace:
#   1. Baja Node portable oficial (nodejs.org) y verifica su SHA-256.
#   2. Copia el programa (uploader\fotosenvivo.mjs) e instala sus dependencias para Windows x64.
#   3. Escribe servidor.json con la web a la que sube el programa.
#   4. Compila el instalador con Inno Setup 6 (ISCC.exe) -> uploader\instalador\build\FotosEnVivo-Setup.exe
#
# Necesita Inno Setup 6 instalado (winget install JRSoftware.InnoSetup).

param(
  [Parameter(Mandatory = $true)][string]$Url,
  [string]$NodeVersion = '22.12.0',
  [string]$Version = '1.0.0'
)

$ErrorActionPreference = 'Stop'
$aqui = $PSScriptRoot
$uploader = Split-Path $aqui -Parent
$build = Join-Path $aqui 'build'
$app = Join-Path $build 'app'
$cache = Join-Path $build 'cache'

if ($Url -notmatch '^https?://') { throw "La URL tiene que empezar con https:// ($Url)" }

New-Item -ItemType Directory -Force $cache | Out-Null
if (Test-Path $app) { Remove-Item -Recurse -Force $app }
New-Item -ItemType Directory -Force $app | Out-Null

# 1) Node portable
$zipNombre = "node-v$NodeVersion-win-x64.zip"
$zip = Join-Path $cache $zipNombre
$base = "https://nodejs.org/dist/v$NodeVersion"
if (-not (Test-Path $zip)) {
  Write-Host "Bajando $zipNombre..."
  Invoke-WebRequest "$base/$zipNombre" -OutFile $zip -UseBasicParsing
}
$sumas = (Invoke-WebRequest "$base/SHASUMS256.txt" -UseBasicParsing).Content
$esperado = ($sumas -split "`n" | Where-Object { $_ -match " $([regex]::Escape($zipNombre))$" }) -replace '\s.*$', ''
$real = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
if (-not $esperado -or $real -ne $esperado.Trim()) { Remove-Item $zip; throw "El SHA-256 de $zipNombre no coincide" }
Write-Host "Node $NodeVersion verificado."

$tmp = Join-Path $cache "node-$NodeVersion"
if (-not (Test-Path $tmp)) { Expand-Archive $zip -DestinationPath $tmp }
Copy-Item (Join-Path $tmp "node-v$NodeVersion-win-x64\node.exe") $app

# 2) Programa y dependencias (sharp trae su binario para win32-x64)
Copy-Item (Join-Path $uploader 'fotosenvivo.mjs'), (Join-Path $uploader 'package.json'), (Join-Path $uploader 'package-lock.json') $app
Push-Location $app
try {
  npm ci --omit=dev --no-audit --no-fund --os=win32 --cpu=x64
  if ($LASTEXITCODE -ne 0) { throw 'npm ci falló' }
} finally { Pop-Location }
Remove-Item (Join-Path $app 'package-lock.json')

# 3) A qué web sube
@{ url = $Url.TrimEnd('/') } | ConvertTo-Json | Set-Content (Join-Path $app 'servidor.json') -Encoding utf8

# Prueba rápida: que node portable cargue sharp
& (Join-Path $app 'node.exe') -e "require('$($app -replace '\\','/')/node_modules/sharp'); console.log('sharp ok')"
if ($LASTEXITCODE -ne 0) { throw 'sharp no carga con el Node portable' }

# 4) Instalador
$iscc = @(
  "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
  "$env:ProgramFiles\Inno Setup 6\ISCC.exe",
  "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) { throw 'No encuentro Inno Setup 6 (ISCC.exe). Instalalo con: winget install JRSoftware.InnoSetup' }
& $iscc "/DVersion=$Version" (Join-Path $aqui 'FotosEnVivo.iss')
if ($LASTEXITCODE -ne 0) { throw 'ISCC falló' }
Write-Host ""
Write-Host "Listo: $(Join-Path $build 'FotosEnVivo-Setup.exe')  (sube a $Url)"
