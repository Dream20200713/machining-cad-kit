<#
.SYNOPSIS
    全新 Windows 电脑零前提一条命令自动部署脚本 (AI 机加工全流程操作员套件)
.USAGE
    irm https://raw.githubusercontent.com/Dream20200713/machining-cad-kit/main/bootstrap.ps1 | iex
#>
param(
    [string]$InstallDir = "",
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$RepoOwner = "Dream20200713"
$RepoName  = "machining-cad-kit"
$RepoGit   = "https://github.com/$RepoOwner/$RepoName.git"
$RepoZip   = "https://github.com/$RepoOwner/$RepoName/archive/refs/heads/main.zip"

function Refresh-SessionPath {
    $machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
    $userPath    = [Environment]::GetEnvironmentVariable("Path", "User")
    $env:Path    = "$machinePath;$userPath"
}

function Add-UserPath([string]$Dir) {
    $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
    if ($userPath -notlike "*$Dir*") {
        $newPath = if ([string]::IsNullOrWhiteSpace($userPath)) { $Dir } else { "$userPath;$Dir" }
        [Environment]::SetEnvironmentVariable("Path", $newPath, "User")
    }
    if ($env:Path -notlike "*$Dir*") {
        $env:Path = "$Dir;$env:Path"
    }
}

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  AI 机加工全流程操作员套件 - 新电脑一条命令自动部署" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan

# 1. 自动选择安装目录（优先空间最大的非 C 盘固定磁盘）
if ([string]::IsNullOrWhiteSpace($InstallDir)) {
    $nonSysDrive = Get-PSDrive -PSProvider FileSystem |
        Where-Object { $_.Root -match "^[D-Z]:\\$" -and $null -ne $_.Free } |
        Sort-Object Free -Descending |
        Select-Object -First 1
    if ($nonSysDrive) {
        $InstallDir = Join-Path $nonSysDrive.Root $RepoName
    } else {
        $InstallDir = "C:\$RepoName"
    }
}
Write-Host "[1/5] 目标安装目录: $InstallDir" -ForegroundColor Green

if ($DryRun) {
    Write-Host "[DryRun 模式] 仅演练检测，不会下载或修改本机环境。" -ForegroundColor Yellow
    $hasNode = [bool](Get-Command node -ErrorAction SilentlyContinue)
    $hasGit  = [bool](Get-Command git -ErrorAction SilentlyContinue)
    $hasWin  = [bool](Get-Command winget -ErrorAction SilentlyContinue)
    Write-Host "      Node.js 就绪: $hasNode | Git 就绪: $hasGit | winget 可用: $hasWin"
    Write-Host "      若缺失 Node.js，将自动通过 winget 或官方免安装 ZIP 补齐。"
    Write-Host "      若缺失 Git，将自动通过 winget 安装或直接下载仓库 ZIP 解压。"
    Write-Host "      随后自动执行 $InstallDir\install.ps1 完成全部配置。"
    exit 0
}

New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null

# 2. 自动检测并补齐 Node.js（工作台推荐 24 LTS）
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
$portableNodeExe = Join-Path $InstallDir "runtime\node\node.exe"
if (-not $nodeCmd -and -not (Test-Path $portableNodeExe)) {
    Write-Host "[2/5] 未检测到 Node.js，正在自动安装..." -ForegroundColor Yellow
    $installed = $false
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        try {
            & winget install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements
            Refresh-SessionPath
            if (Get-Command node -ErrorAction SilentlyContinue) { $installed = $true }
        } catch {
            Write-Host "      winget 安装 Node.js 未成功，切换官方免安装 ZIP 方式..." -ForegroundColor DarkYellow
        }
    }
    if (-not $installed) {
        $nodeVer = "v24.24.0"
        $nodeZipUrl = "https://nodejs.org/dist/$nodeVer/node-$nodeVer-win-x64.zip"
        $tmpNodeZip = Join-Path $env:TEMP "node-$nodeVer-win-x64.zip"
        $runtimeDir = Join-Path $InstallDir "runtime"
        $targetNodeDir = Join-Path $runtimeDir "node"
        Write-Host "      正在下载 Node.js $nodeVer 免安装包..." -ForegroundColor Cyan
        Invoke-WebRequest -UseBasicParsing -Uri $nodeZipUrl -OutFile $tmpNodeZip
        if ((Get-FileHash -LiteralPath $tmpNodeZip -Algorithm SHA256).Hash -ne "97CDE0E6F2BFC44422CDB37EA507CA06F257B8BD70852EE532D44684E46561FC") {
            throw "Node.js 压缩包校验失败，安装中止。"
        }
        New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null
        Expand-Archive -Path $tmpNodeZip -DestinationPath $runtimeDir -Force
        Remove-Item $tmpNodeZip -Force
        if (Test-Path $targetNodeDir) { throw "已有 runtime\node 目录，请核对安装路径。" }
        Rename-Item -Path (Join-Path $runtimeDir "node-$nodeVer-win-x64") -NewName "node"
        Add-UserPath $targetNodeDir
    }
}
$activeNode = if (Test-Path $portableNodeExe) { $portableNodeExe } else { (Get-Command node).Source }
Write-Host "[2/5] Node.js 已就绪: $(& $activeNode -v) ($activeNode)" -ForegroundColor Green

# 3. 自动获取仓库代码（优先 git，无 git 时尝试 winget 或直接下载 ZIP）
$gitCmd = Get-Command git -ErrorAction SilentlyContinue
if (-not $gitCmd -and (Get-Command winget -ErrorAction SilentlyContinue)) {
    Write-Host "[3/5] 未检测到 Git，尝试自动安装 Git..." -ForegroundColor Yellow
    try {
        & winget install --id Git.Git -e --silent --accept-package-agreements --accept-source-agreements | Out-Null
        Refresh-SessionPath
        $gitCmd = Get-Command git -ErrorAction SilentlyContinue
    } catch {}
}

if ($gitCmd) {
    if (Test-Path (Join-Path $InstallDir ".git")) {
        Write-Host "[3/5] 检测到已有仓库，正在拉取最新更新..." -ForegroundColor Cyan
        Push-Location $InstallDir
        try {
            & git pull --ff-only
            if ($LASTEXITCODE -ne 0) { throw "无法快进更新，请检查本地修改与网络。" }
        } finally { Pop-Location }
    } else {
        Write-Host "[3/5] 正在从 GitHub 克隆仓库..." -ForegroundColor Cyan
        # 若目录内已有 runtime/，先克隆到临时目录再合并
        $tmpClone = Join-Path $env:TEMP ([guid]::NewGuid().ToString())
        & git clone $RepoGit $tmpClone
        if ($LASTEXITCODE -ne 0) { throw "git clone 失败，请检查网络连接。" }
        Get-ChildItem -LiteralPath $tmpClone -Force | Copy-Item -Destination $InstallDir -Recurse -Force
        Remove-Item -LiteralPath $tmpClone -Recurse -Force
    }
} else {
    Write-Host "[3/5] 直接下载 GitHub 仓库压缩包解压..." -ForegroundColor Cyan
    $tmpZip = Join-Path $env:TEMP "$RepoName-main.zip"
    $tmpExtract = Join-Path $env:TEMP ([guid]::NewGuid().ToString())
    Invoke-WebRequest -UseBasicParsing -Uri $RepoZip -OutFile $tmpZip
    Expand-Archive -Path $tmpZip -DestinationPath $tmpExtract -Force
    $innerDir = Join-Path $tmpExtract "$RepoName-main"
    Copy-Item -Path "$innerDir\*" -Destination $InstallDir -Recurse -Force
    Copy-Item -Path "$innerDir\.gitignore" -Destination $InstallDir -Force -ErrorAction SilentlyContinue
    Remove-Item $tmpZip, $tmpExtract -Recurse -Force
}

# 4. 执行 install.ps1 完成 Sculta、MCP、技能与规则安装
Write-Host "[4/5] 正在执行本地安装与样板验收..." -ForegroundColor Cyan
& powershell -ExecutionPolicy Bypass -File (Join-Path $InstallDir "install.ps1")
if ($LASTEXITCODE -ne 0) { throw "install.ps1 执行失败。" }

# 5. 检查 Antigravity 与可选 Blender
Write-Host "`n[5/5] 环境收尾检查：" -ForegroundColor Cyan
$agyInstalled = (Test-Path "$env:LOCALAPPDATA\Programs\Antigravity") -or (Get-Command agy -ErrorAction SilentlyContinue)
if ($agyInstalled) {
    Write-Host "  [OK] 检测到 Antigravity，请重启或新开会话即可开始接单！" -ForegroundColor Green
} else {
    Write-Host "  [待办] 未检测到 Antigravity 客户端，请前往官网安装并登录 Google 账号后，打开目录: $InstallDir" -ForegroundColor Yellow
}
Write-Host "  [可选] 如需 Blender 5.1+ 渲染联动，可在 PowerShell 运行: winget install BlenderFoundation.Blender" -ForegroundColor Gray
