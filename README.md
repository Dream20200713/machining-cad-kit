# AI 机加工拆单与参数化 CAD 套件（Antigravity + Sculta + Blender 5.1+）

一套面向**机械加工厂 / 钣金厂 / 打样车间**的 AI 辅助拆单与三维出图工作流套件：
收到客户图纸或尺寸需求后，由 **Antigravity** 自动完成零件拆解、参数化 3D 建模（毫米级精度）、水密/壁厚校验、理论重量核算，并一键导出可用于 **CNC 报价编程的 `.step`**、**3D 打印试样的 `.stl`**、**车间核对的三视图 `.svg`** 与 **客户确认的四视图 `.png` / `.glb`**。

---

## 1. 基础配置要求

| 组件 | 最低要求（纯 Sculta 拆单出图） | 推荐配置（含 Blender 5.1+ 实时联动） |
| :--- | :--- | :--- |
| **操作系统** | Windows 10 / 11（64 位） | Windows 10 / 11（64 位） |
| **Node.js** | v18.0 或更高版本（含 `npm`） | v20 LTS 或更高版本 |
| **Git** | 任意版本（用于拉取本仓库） | 最新版 Git for Windows |
| **AI 宿主** | Google Antigravity | Google Antigravity |
| **显卡 / GPU** | **无要求（零 GPU 也可毫秒级出 STEP/SVG）** | 支持新版驱动的独立显卡（用于 Blender 5.1+ 视口与渲染） |
| **Blender（可选）** | 无需安装 | **Blender 5.1.0 或更高版本** + 官方 **Blender Lab MCP** 插件 |

> **说明**：Sculta 引擎是纯 Rust / WASM 无头几何内核，日常 90% 的标准机加工件（螺母柱、法兰盘、支架、外壳、轴套、齿轮等）**不需要打开任何 3D 软件、也不需要独立显卡**即可直接输出 `.step` 与 `.svg`。如果客户电脑支持 **Blender 5.1+**，强烈建议加装官方 Blender Lab MCP，用于复杂装配体渲染、材质展示或鼠标交互微调。

---

## 2. 客户电脑一键部署指南

1. **确保前置环境**：客户电脑已安装 **Git**、**Node.js (18+)** 和 **Antigravity**（建议将项目克隆到空间充足的非系统盘，例如 `D:\` 或 `G:\`）。
2. **拉取并执行一键安装脚本**（以 PowerShell 打开）：
   ```powershell
   git clone https://github.com/Dream20200713/machining-cad-kit.git D:\machining-cad-kit
   cd D:\machining-cad-kit
   powershell -ExecutionPolicy Bypass -File .\install.ps1
   ```
   `install.ps1` 会自动完成以下动作（**不污染 C 盘缓存、不覆盖原有 MCP 配置**）：
   - 检测 `node` / `npm` / `git` 与本机 Blender 版本；
   - 在当前目录 `.\tools\` 下安装 `sculta-3d@0.5.1`（缓存强制指向 `.\.npm-cache\`）；
   - 自动备份并更新 `%USERPROFILE%\.gemini\config\mcp_config.json`，注入 `sculta` MCP 服务；
   - 安装机加工专属技能 `machining-order-cad` 与长期规则 `machining-cad-workflow.md`；
   - 自动运行标准样板 `sos_m3_20.sculta` 进行水密校验验收。
3. **生效**：重启或新开一个 **Antigravity** 对话窗口即可开始接单。
4. **（可选）接入 Blender 5.1+ 实时联动**：
   - 从 https://www.blender.org/download/ 安装 Blender 5.1+；
   - 在 Blender 中安装并启用官方 **Blender Lab MCP**（https://www.blender.org/lab/mcp-server/ ）并点击启动服务，Antigravity 会自动连接。

---

## 3. 日常与 Antigravity 的操作配合（4 步接单流）

1. **发需求/发图纸**：在 Antigravity 中打开项目目录（如 `D:\machining-cad-kit`），直接拖入客户发来的图片/PDF 图纸，或用自然语言描述尺寸（常用话术见 [PROMPTS.md](PROMPTS.md)）。
2. **确认工艺反问**：遇到模糊之处（例如“螺母直径 3mm 是指 M3 内螺纹还是外径 Ø3？”、“材质用 304 不锈钢还是 6061 铝？”），Antigravity 会主动弹出选项帮你快速敲定，避免做废模。
3. **自动出图与拆单**：Antigravity 自动编写参数化 `.sculta` 代码、运行 `--strict --critique --profile mechanical` 校验、肉眼复核四视图，并输出到 `orders/<订单号>/`：
   - `*.step`（CNC 编程/报价）
   - `*.stl`（3D 打印试样）
   - `*.glb` + `preview.png`（客户确认外观）
   - `blueprint.svg`（工程三视图）
   - `order_breakdown.md`（尺寸公差表 + 实测体积 + 理论单件/千件重量）
4. **客户改单 / 进 Blender 展示**：
   - 客户临时改尺寸（如“总长从 20mm 改成 25mm，孔改 M4”），直接对话一句话，几百毫秒全套文件同步更新；
   - 需要给大客户做高精度材质渲染或装配动画时，让 Antigravity 通过 Blender 5.1+ MCP 直接导入 `.glb` 布光渲染。

---

## 4. 目录结构

```text
machining-cad-kit/
├── README.md                              # 本说明文档
├── PROMPTS.md                             # 机加工高频接单提示词模板
├── install.ps1                            # Windows PowerShell 一键部署脚本
├── rules/
│   └── machining-cad-workflow.md          # Antigravity 全局机加工工作流规则
├── skills/
│   └── machining-order-cad/               # Antigravity 机加工拆单核心技能
│       ├── SKILL.md
│       └── references/machining-standards.md  # 材质密度/攻丝底孔/公差参考表
└── templates/                             # 3 套已校验通过的工业级样板
    ├── 01-rivet-standoff-m3/sos_m3_20.sculta
    ├── 02-flange-adapter/flange_dn25.sculta
    └── 03-cnc-bracket/l_bracket_m4.sculta
```

---

## 5. 推送到你自己的 GitHub 仓库

在 GitHub 新建一个空仓库（例如 `machining-cad-kit`）后，在本目录执行：
```powershell
git remote add origin https://github.com/Dream20200713/machining-cad-kit.git
git push -u origin main
```
