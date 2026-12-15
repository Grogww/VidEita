param(
  [switch]$Rebuild,
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$RootDir = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $RootDir

$Host.UI.RawUI.WindowTitle = 'VidEita - Servidor & Link Público Cloudflare'

function Write-Step($msg) {
  Write-Host "`n==> $msg" -ForegroundColor Cyan
}

function Write-Ok($msg) {
  Write-Host "[OK] $msg" -ForegroundColor Green
}

function Write-Warn($msg) {
  Write-Host "[AVISO] $msg" -ForegroundColor Yellow
}

function Write-Err($msg) {
  Write-Host "[ERRO] $msg" -ForegroundColor Red
}

function Read-EnvFile($path) {
  $map = @{}
  if (-not (Test-Path $path)) { return $map }
  foreach ($rawLine in Get-Content -Path $path -Encoding UTF8) {
    $line = $rawLine.Trim()
    if (-not $line -or $line.StartsWith('#')) { continue }
    $idx = $line.IndexOf('=')
    if ($idx -le 0) { continue }
    $key = $line.Substring(0, $idx).Trim()
    $val = $line.Substring($idx + 1).Trim()
    if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
      $val = $val.Substring(1, $val.Length - 2)
    }
    $map[$key] = $val
  }
  return $map
}

function Ensure-DockerReady {
  if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Err 'Docker não encontrado neste computador.'
    Write-Host 'Instale o Docker Desktop para Windows em: https://www.docker.com/products/docker-desktop/'
    exit 1
  }

  $null = cmd /c "docker info >nul 2>&1"
  if ($LASTEXITCODE -eq 0) {
    Write-Ok 'Docker já está ativo.'
    return
  }

  $dockerDesktopExe = @(
    "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe",
    "$env:LOCALAPPDATA\Docker\Docker Desktop.exe"
  ) | Where-Object { Test-Path $_ } | Select-Object -First 1

  if ($dockerDesktopExe) {
    Write-Step 'Docker Desktop está fechado. Iniciando automaticamente...'
    Start-Process -FilePath $dockerDesktopExe | Out-Null
  } else {
    Write-Warn 'Docker Desktop não está rodando. Abra o Docker Desktop para continuar.'
  }

  $maxWaitSec = 120
  $elapsed = 0
  while ($elapsed -lt $maxWaitSec) {
    Start-Sleep -Seconds 2
    $elapsed += 2
    $null = cmd /c "docker info >nul 2>&1"
    if ($LASTEXITCODE -eq 0) {
      Write-Ok "Docker pronto após ${elapsed}s."
      return
    }
    Write-Host -NoNewline '.'
  }

  Write-Host ''
  Write-Err 'Tempo esgotado aguardando o Docker Desktop iniciar. Verifique se ele abriu corretamente e tente novamente.'
  exit 1
}

function Wait-LocalReady($url, $timeoutSec = 45) {
  $elapsed = 0
  while ($elapsed -lt $timeoutSec) {
    try {
      $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
      if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 500) {
        return $true
      }
    } catch {
      # Ainda inicializando
    }
    Start-Sleep -Seconds 2
    $elapsed += 2
  }
  return $false
}

function Wait-CloudflareQuickUrl($timeoutSec = 45) {
  $pattern = 'https://[a-z0-9-]+\.trycloudflare\.com'
  $elapsed = 0
  while ($elapsed -lt $timeoutSec) {
    $logs = cmd /c "docker compose --profile cloudflare logs --no-color --tail 100 cloudflared 2>&1"
    $joined = ($logs -join "`n")
    $matches = [regex]::Matches($joined, $pattern, [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    if ($matches.Count -gt 0) {
      return $matches[$matches.Count - 1].Value
    }
    Start-Sleep -Seconds 2
    $elapsed += 2
  }
  return $null
}

Write-Host '==============================================================' -ForegroundColor Magenta
Write-Host '                 VidEita - Inicialização Rápida               ' -ForegroundColor Magenta
Write-Host '==============================================================' -ForegroundColor Magenta

Ensure-DockerReady

# Carrega variáveis opcionais de .env e .env.cloudflare
$envConfig = Read-EnvFile (Join-Path $RootDir '.env')
$cfConfig = Read-EnvFile (Join-Path $RootDir '.env.cloudflare')
foreach ($k in $cfConfig.Keys) { $envConfig[$k] = $cfConfig[$k] }

foreach ($k in @('CLOUDFLARE_TUNNEL_TOKEN', 'CLOUDFLARE_PUBLIC_URL', 'CLOUDFLARE_PROTOCOL')) {
  if ($envConfig.ContainsKey($k) -and $envConfig[$k]) {
    Set-Item -Path "Env:$k" -Value $envConfig[$k]
  }
}

$cfToken = [string]$env:CLOUDFLARE_TUNNEL_TOKEN
$useNamedTunnel = (-not [string]::IsNullOrWhiteSpace($cfToken)) -and ($cfToken -ne 'SEU_TOKEN_AQUI')
$profileName = if ($useNamedTunnel) { 'cloudflare-named' } else { 'cloudflare' }

if ($Rebuild) {
  Write-Step "Recompilando e subindo VidEita (perfil: $profileName)..."
  docker compose --profile $profileName up --build -d
} else {
  Write-Step "Subindo VidEita rapidamente (perfil: $profileName)..."
  docker compose --profile $profileName up -d
}

if ($LASTEXITCODE -ne 0) {
  Write-Err 'Falha ao subir os containers via Docker Compose.'
  exit 1
}

Write-Step 'Verificando servidor local (http://localhost:8080)...'
if (Wait-LocalReady 'http://localhost:8080' 45) {
  Write-Ok 'Servidor local respondendo em http://localhost:8080'
} else {
  Write-Warn 'Servidor local ainda está inicializando. Pode levar alguns segundos extras na primeira vez.'
}

$publicUrl = $null
if ($useNamedTunnel) {
  $publicUrl = $env:CLOUDFLARE_PUBLIC_URL
  Write-Ok 'Cloudflare Named Tunnel (domínio fixo) iniciado.'
} else {
  Write-Step 'Obtendo link público HTTPS da Cloudflare...'
  $publicUrl = Wait-CloudflareQuickUrl 45
}

Write-Host ''
Write-Host '==============================================================' -ForegroundColor Green
Write-Host '                 VidEita ONLINE E PRONTO!                     ' -ForegroundColor Green
Write-Host '==============================================================' -ForegroundColor Green
Write-Host '  Acesso Local   : http://localhost:8080' -ForegroundColor White

if ($publicUrl) {
  Write-Host "  Link Público   : $publicUrl" -ForegroundColor Yellow
  try {
    Set-Clipboard -Value $publicUrl
    Write-Host '  (Link público copiado automaticamente para a área de transferência!)' -ForegroundColor Cyan
  } catch {}
  Set-Content -Path (Join-Path $RootDir 'link-publico.txt') -Value $publicUrl -Encoding UTF8
  Write-Host '  Salvo também em: link-publico.txt' -ForegroundColor DarkGray
} elseif ($useNamedTunnel) {
  Write-Host '  Link Público   : acesse pelo domínio configurado no Cloudflare Zero Trust' -ForegroundColor Yellow
} else {
  Write-Warn 'Não foi possível capturar a URL da Cloudflare a tempo.'
  Write-Host '  Veja o link manualmente com: docker compose --profile cloudflare logs -f cloudflared'
}

Write-Host '==============================================================' -ForegroundColor Green
Write-Host '  Você pode fechar esta janela: o VidEita continuará rodando' -ForegroundColor DarkGray
Write-Host '  em segundo plano até você executar Parar-VidEita.bat.' -ForegroundColor DarkGray
Write-Host ''

if (-not $NoBrowser) {
  $openUrl = if ($publicUrl) { $publicUrl } else { 'http://localhost:8080' }
  try { Start-Process $openUrl | Out-Null } catch {}
}
