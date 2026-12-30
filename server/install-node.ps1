# Tai va cai Node.js LTS chinh thuc tu nodejs.org (khong can winget).
# Download and install the official Node.js LTS from nodejs.org (no winget needed).
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$idx = Invoke-RestMethod 'https://nodejs.org/dist/index.json'
$ver = ($idx | Where-Object { $_.lts } | Select-Object -First 1).version
$msi = "node-$ver-x64.msi"
$out = Join-Path $env:TEMP $msi

Write-Host "Tai Node.js $ver LTS ... / Downloading Node.js $ver LTS ..."
Invoke-WebRequest "https://nodejs.org/dist/$ver/$msi" -OutFile $out

Write-Host "Dang cai (bam Yes neu hoi quyen admin) ... / Installing (click Yes if asked for admin) ..."
$p = Start-Process msiexec.exe -ArgumentList @('/i', "`"$out`"", '/qn', '/norestart') -Verb RunAs -Wait -PassThru
Remove-Item $out -ErrorAction SilentlyContinue
exit $p.ExitCode
