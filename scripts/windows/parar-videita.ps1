$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$RootDir = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $RootDir

$Host.UI.RawUI.WindowTitle = 'VidEita - Encerrar Servidor'

Write-Host '==============================================================' -ForegroundColor Yellow
Write-Host '               Encerrando VidEita e Túnel Cloudflare          ' -ForegroundColor Yellow
Write-Host '==============================================================' -ForegroundColor Yellow

$null = cmd /c "docker info >nul 2>&1"
if ($LASTEXITCODE -ne 0) {
  Write-Host '[AVISO] Docker Desktop não está em execução. Nenhum container ativo para encerrar.' -ForegroundColor Yellow
  exit 0
}

docker compose --profile cloudflare --profile cloudflare-named down

if ($LASTEXITCODE -eq 0) {
  $linkFile = Join-Path $RootDir 'link-publico.txt'
  if (Test-Path $linkFile) { Remove-Item -Path $linkFile -Force -ErrorAction SilentlyContinue }
  Write-Host "`n[OK] VidEita e Cloudflare Tunnel encerrados com segurança." -ForegroundColor Green
  Write-Host '     Os dados do banco MySQL e as imagens do MinIO foram preservados.' -ForegroundColor DarkGray
} else {
  Write-Host "`n[ERRO] Não foi possível encerrar os containers." -ForegroundColor Red
  exit 1
}
