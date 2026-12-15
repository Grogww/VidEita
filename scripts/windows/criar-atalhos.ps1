$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$RootDir = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Desktop = [Environment]::GetFolderPath('Desktop')
$WshShell = New-Object -ComObject WScript.Shell

function New-Shortcut($name, $targetBat, $description, $iconIndex) {
  $shortcutPath = Join-Path $Desktop "$name.lnk"
  $shortcut = $WshShell.CreateShortcut($shortcutPath)
  $shortcut.TargetPath = $targetBat
  $shortcut.WorkingDirectory = $RootDir
  $shortcut.Description = $description
  $shortcut.IconLocation = "shell32.dll,$iconIndex"
  $shortcut.Save()
  Write-Host "[OK] Atalho criado na Área de Trabalho: $shortcutPath" -ForegroundColor Green
}

New-Shortcut 'Iniciar VidEita' (Join-Path $RootDir 'Iniciar-VidEita.bat') 'Inicia o VidEita e gera o link público via Cloudflare' 13
New-Shortcut 'Parar VidEita' (Join-Path $RootDir 'Parar-VidEita.bat') 'Encerra o servidor VidEita e o túnel Cloudflare' 27

Write-Host "`nPronto! Agora você pode iniciar ou parar o VidEita direto pela Área de Trabalho." -ForegroundColor Cyan
