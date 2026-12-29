<#
.SYNOPSIS
    AI 机加工拆单与参数化 CAD 套件一键部署脚本 (Windows PowerShell)
.DESCRIPTION
    1. 检查 Node.js / npm / Git 与本机 Blender 环境
    2. 在当前仓库目录下安装 sculta-3d@0.5.1 (npm 缓存隔离在本地 .npm-cache，不污染 C 盘)
    3. 备份并合并写入 %USERPROFILE%\.gemini\config\mcp_config.json
    4. 安装机加工拆单技能 (skills) 与长期工作流规则 (rules)
    5. 验收三个样板的实体拓扑与孔位
#>
param(
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$KitRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$ToolsDir = Join-Path $KitRoot "tools"
$NpmCache = Join-Path $KitRoot ".npm-cache"
$ScultaMcp = Join-Path $ToolsDir "node_modules\sculta-3d\bin\sculta-mcp.mjs"
$ScultaCli = Join-Path $ToolsDir "node_modules\sculta-3d\bin\sculta.mjs"

$GeminiCfgDir = Join-Path $env:USERPROFILE ".gemini\config"
$McpCfgPath   = Join-Path $GeminiCfgDir "mcp_config.json"
$SkillsDstDir       = Join-Path $GeminiCfgDir "skills\machining-order-cad"
$EvolveSkillsDstDir = Join-Path $GeminiCfgDir "skills\factory-self-evolve"
$RulesDstPath       = Join-Path $GeminiCfgDir "rules\machining-cad-workflow.md"

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  AI 机加工拆单与参数化 CAD 套件 - 一键部署" -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "部署目录: $KitRoot"
if ($DryRun) {
    Write-Host "[DryRun 模式] 仅演练检测，不会修改系统或下载依赖。" -ForegroundColor Yellow
}

# 1. 环境检查（兼容便携版 Node.js 与 ZIP 解压部署，不强依赖 git）
$PortableNode = Join-Path $KitRoot "runtime\node\node.exe"
$PortableNpm  = Join-Path $KitRoot "runtime\node\npm.cmd"
$NodeExe = if (Test-Path $PortableNode) { $PortableNode } elseif (Get-Command node -ErrorAction SilentlyContinue) { (Get-Command node).Source } else { $null }
$NpmCmd  = if (Test-Path $PortableNpm)  { $PortableNpm }  elseif (Get-Command npm.cmd  -ErrorAction SilentlyContinue) { (Get-Command npm).Source }  else { $null }

if (-not $NodeExe -or -not $NpmCmd) {
    throw "未检测到 Node.js / npm，请先运行 bootstrap.ps1 或安装 Node.js 18+。"
}
$nodeVer = (& $NodeExe -v).Trim()
if ([int]($nodeVer.TrimStart('v').Split('.')[0]) -lt 24) {
    Write-Warning "此版本仅支持独立 CAD 流程。V2 工作台请安装 Node.js 24 LTS 或使用便携包。"
}
Write-Host "[OK] Node.js: $nodeVer ($NodeExe)" -ForegroundColor Green

# 检查可选 Blender 5.1+
$blenderPaths = @(
    "C:\Program Files\Blender Foundation",
    "D:\Program Files\Blender Foundation",
    "G:\Program Files\Blender Foundation"
)
$foundBlender = $false
foreach ($bp in $blenderPaths) {
    if (Test-Path $bp) {
        $dirs = Get-ChildItem -Path $bp -Directory -ErrorAction SilentlyContinue
        foreach ($d in $dirs) {
            Write-Host "[INFO] 检测到本机 Blender: $($d.Name) ($($d.FullName))" -ForegroundColor Gray
            $foundBlender = $true
        }
    }
}
if (-not $foundBlender) {
    Write-Host "[提示] 未在默认目录检测到 Blender；如需复杂装配渲染可安装 Blender 5.1+ 并启用官方 Blender Lab MCP。" -ForegroundColor DarkYellow
}

if ($DryRun) {
    Write-Host "[DryRun] 将安装 sculta-3d@0.5.1 至 $ToolsDir (缓存: $NpmCache)"
    Write-Host "[DryRun] 将配置 MCP: $McpCfgPath"
    Write-Host "[DryRun] 将安装技能: $SkillsDstDir"
    Write-Host "[DryRun] 将安装规则: $RulesDstPath"
    exit 0
}

# 2. 在当前仓库目录安装 sculta-3d@0.5.1（不污染 C 盘缓存）
New-Item -ItemType Directory -Force -Path $ToolsDir, $NpmCache | Out-Null
$PackageJson = Join-Path $ToolsDir "node_modules\sculta-3d\package.json"
if (-not (Test-Path $ScultaCli) -or -not (Test-Path $ScultaMcp) -or -not (Test-Path $PackageJson) -or
    (Get-Content $PackageJson -Encoding UTF8 -Raw | ConvertFrom-Json).version -ne "0.5.1") {
    Write-Host "`n[1/4] 正在安装 sculta-3d@0.5.1 到 $ToolsDir ..." -ForegroundColor Cyan
    Push-Location $ToolsDir
    try {
        if (-not (Test-Path (Join-Path $ToolsDir "package.json"))) {
            & $NpmCmd init -y --cache $NpmCache | Out-Null
            if ($LASTEXITCODE -ne 0) { throw "npm init 失败" }
        }
        & $NpmCmd install sculta-3d@0.5.1 --save-exact --ignore-scripts --no-audit --no-fund --cache $NpmCache
        if ($LASTEXITCODE -ne 0) { throw "npm install sculta-3d@0.5.1 失败" }
    } finally {
        Pop-Location
    }
} else {
    Write-Host "`n[1/4] sculta-3d 已存在，跳过安装。" -ForegroundColor Green
}

# 在写入用户配置前验收，失败时保留原来的设置。
Write-Host "[2/4] 验收三份 CAD 样板与十个孔位 ..." -ForegroundColor Cyan
& $NodeExe (Join-Path $KitRoot "tests\check-bores.mjs")
if ($LASTEXITCODE -ne 0) { throw "样板验收失败，未更新用户配置。" }

$stamp = Get-Date -Format "yyyyMMdd-HHmmss-fff"
# 3. 备份并合并写入 mcp_config.json
Write-Host "[3/4] 正在配置 Antigravity MCP ($McpCfgPath) ..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $GeminiCfgDir | Out-Null
if (Test-Path $McpCfgPath) {
    $bakPath = "$McpCfgPath.$stamp.bak"
    Copy-Item -Path $McpCfgPath -Destination $bakPath -Force
    Write-Host "      已备份原配置至: $bakPath" -ForegroundColor Gray
    $cfgObj = Get-Content -Path $McpCfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
} else {
    $cfgObj = [PSCustomObject]@{ mcpServers = [PSCustomObject]@{} }
}

if (-not ($cfgObj.PSObject.Properties.Name -contains "mcpServers")) {
    $cfgObj | Add-Member -NotePropertyName "mcpServers" -NotePropertyValue ([PSCustomObject]@{})
}

$scultaEntry = [PSCustomObject]@{
    command = $NodeExe
    args    = @($ScultaMcp)
}
if ($cfgObj.mcpServers.PSObject.Properties.Name -contains "sculta") {
    $cfgObj.mcpServers.sculta = $scultaEntry
} else {
    $cfgObj.mcpServers | Add-Member -NotePropertyName "sculta" -NotePropertyValue $scultaEntry
}

$jsonText = $cfgObj | ConvertTo-Json -Depth 100
[System.IO.File]::WriteAllText($McpCfgPath, $jsonText, (New-Object System.Text.UTF8Encoding $false))

# 4. 安装技能与规则
Write-Host "[4/4] 正在安装机加工拆单/自进化技能与工作流规则 ..." -ForegroundColor Cyan
$SkillsSrcDir       = Join-Path $KitRoot "skills\machining-order-cad"
$EvolveSkillsSrcDir = Join-Path $KitRoot "skills\factory-self-evolve"
New-Item -ItemType Directory -Force -Path (Split-Path $SkillsDstDir -Parent), (Split-Path $RulesDstPath -Parent), (Join-Path $KitRoot "custom\templates") | Out-Null
if (Test-Path $SkillsDstDir) {
    $BackupDir = Join-Path $GeminiCfgDir "machining-backups\$stamp"
    New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
    Move-Item -LiteralPath $SkillsDstDir -Destination $BackupDir
}
if (Test-Path $EvolveSkillsDstDir) {
    $BackupDir = Join-Path $GeminiCfgDir "machining-backups\$stamp"
    New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
    Move-Item -LiteralPath $EvolveSkillsDstDir -Destination $BackupDir
}
if (Test-Path $RulesDstPath) {
    Copy-Item -LiteralPath $RulesDstPath -Destination "$RulesDstPath.$stamp.bak"
}
Copy-Item -Path $SkillsSrcDir -Destination $SkillsDstDir -Recurse -Force
if (Test-Path $EvolveSkillsSrcDir) {
    Copy-Item -Path $EvolveSkillsSrcDir -Destination $EvolveSkillsDstDir -Recurse -Force
}
Copy-Item -Path (Join-Path $KitRoot "rules\machining-cad-workflow.md") -Destination $RulesDstPath -Force

Write-Host "`n==================================================" -ForegroundColor Green
Write-Host "  部署成功！请重启或新开 Antigravity 会话窗口生效。" -ForegroundColor Green
Write-Host "==================================================" -ForegroundColor Green
Write-Host "  工作台请运行 start.cmd，试用请运行 demo.cmd（Node.js 24）。" -ForegroundColor Cyan
