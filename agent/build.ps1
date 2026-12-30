# Builds HomeHours.exe: one file, about 170 KB, that runs on any Windows 10 or 11 PC without installing anything.
#     build.ps1          builds it and puts it where the server hands it out
#     build.ps1 -Test    builds and runs the tests instead
param([switch]$Test)
$ErrorActionPreference = 'Stop'

$compiler = Get-Item "$env:ProgramFiles*\Microsoft Visual Studio\*\*\MSBuild\Current\Bin\Roslyn\csc.exe" | Select-Object -Last 1
if (-not $compiler) { [Console]::Error.WriteLine('The C# compiler is missing. Install the free "Build Tools for Visual Studio".'); exit 2 }  # 2: no compiler (deploy.mjs then fetches the signed release), not a compile error

$framework = "$env:windir\Microsoft.NET\Framework64\v4.0.30319"
$assemblies = @(
    'mscorlib', 'System', 'System.Core', 'System.Drawing', 'System.Net.Http', 'System.ServiceProcess'
    'System.DirectoryServices.AccountManagement', 'System.Web.Extensions', 'System.Windows.Forms', 'System.Xaml', 'System.Xml'
    'WPF\PresentationCore', 'WPF\PresentationFramework', 'WPF\WindowsBase'
)
$options = @('/nologo', '/noconfig', '/nostdlib', '/langversion:latest', '/optimize+', '/utf8output', '/warnaserror+', '/nowarn:1701,1702,649')   # 649: fields that JSON fills
$options += $assemblies | ForEach-Object { "/reference:$framework\$_.dll" }
$options += Get-ChildItem "$PSScriptRoot\src\*.xaml", "$PSScriptRoot\src\*.wav" | ForEach-Object { "/resource:$($_.FullName),$($_.Name)" }

if ($Test) {
    $output = Join-Path $env:TEMP "HomeHours-tests-$PID.exe"
    & $compiler $options /target:exe /main:HomeHours.Tests.Runner "/out:$output" "$PSScriptRoot\src\*.cs" "$PSScriptRoot\tests\*.cs"
    if ($LASTEXITCODE) { exit $LASTEXITCODE }
    & $output
    $result = $LASTEXITCODE
    Remove-Item $output
    exit $result
}

$output = "$PSScriptRoot\..\server\public\HomeHours.exe"
& $compiler $options /target:winexe /main:HomeHours.Program "/win32icon:$PSScriptRoot\src\HomeHours.ico" "/win32manifest:$PSScriptRoot\src\HomeHours.manifest" `
    "/out:$output" "$PSScriptRoot\src\*.cs"
if ($LASTEXITCODE) { exit $LASTEXITCODE }
Get-Item $output | ForEach-Object { "$($_.Name): $([math]::Round($_.Length / 1KB)) KB" }
