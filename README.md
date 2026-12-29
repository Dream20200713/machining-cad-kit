# AI 机加工全流程操作员套件（Antigravity + Sculta + Blender 5.1+）

一套面向**机械加工厂 / 钣金厂 / 走心机与 CNC 打样车间**的全流程 AI 辅助系统。
覆盖从**客户发单 → 毛坯核价 → 看图拆单与 3D 出图 → 机器排刀与切削参数 → 首件试切刀补调机 → QC 检验与批量落地**的完整闭环。

---

## 1. 全流程 6 阶段能力总览

| 阶段 | 核心产出 | 解决车间什么痛点 |
| :--- | :--- | :--- |
| **1. 接单评审与毛坯核价** | 工艺澄清清单、毛坯选型（棒料/六角料/板材）、单件用料与理论重量 | 防止看漏螺纹/公差做废模，快速报出材料成本 |
| **2. 拆图与参数化建模** | `.step`（CNC 编程）、`.stl`（打印试样）、`.svg`（三视图）、`.png`/`.glb` | 改单改尺寸只需一句话，几百毫秒全套重出 |
| **3. 装夹与机器排刀** | `OP10/OP20` 装夹方案、走心机 `T01–T07` / VMC 刀库排刀表、起手切削参数 | 新手操机手也能快速拿到稳妥排刀与 `S/F` 基准 |
| **4. CAM / G 代码衔接** | 带安全注释的 G 代码参考骨架与避障提醒 | 减少手编遗漏定心钻、啄钻退屑或安全高度出错 |
| **5. 首件试切与调机** | 实测偏差反算 `Wear X / Z` 刀补、振刀/断丝锥/粘刀现场排障 | 拿着卡尺千分尺实测值直接问 AI，秒出调机方向 |
| **6. QC 检验与落地归档** | 可打印的首件/巡检 QC 表、量具选型、去毛刺与包装规范 | 标准化出货检验，减少批量超差返工 |

---

## 2. 基础配置要求

| 组件 | 最低要求（日常拆单、排刀、调机、出 STEP/SVG） | 推荐配置（含 Blender 5.1+ 实时装配渲染） |
| :--- | :--- | :--- |
| **操作系统** | Windows 10 / 11（64 位） | Windows 10 / 11（64 位） |
| **Node.js** | v18.0 或更高版本（含 `npm`） | v20 LTS 或更高版本 |
| **Git** | 任意版本 | 最新版 Git for Windows |
| **AI 宿主** | Google Antigravity | Google Antigravity |
| **显卡 / GPU** | **无要求（零 GPU 也可毫秒级出 STEP/SVG）** | 支持新版驱动的独立显卡 |
| **Blender（可选）** | 无需安装 | **Blender 5.1.0+** + 官方 **Blender Lab MCP** 插件 |

---

## 3. 客户电脑一键部署指南

### 方式 A：全新裸机电脑（未装 Node / Git，真正一条命令搞定）
在全新 Windows 10/11 电脑上打开 PowerShell，直接复制执行这一行：

```powershell
irm https://raw.githubusercontent.com/Dream20200713/machining-cad-kit/main/bootstrap.ps1 | iex
```

该命令会自动完成：**自动选择空间最大的非系统盘** → **缺失时自动安装 Node.js 与 Git（或免安装绿色版）** → **拉取本套件** → **安装 Sculta 引擎、MCP 配置、全流程技能规则与样板验收**。

> **唯一需要人工确认的 1 件事**：确保电脑上已安装并登录 **Antigravity** 客户端（然后用 Antigravity 打开刚部署好的 `machining-cad-kit` 目录即可接单）。

### 方式 B：已装有 Git 和 Node.js 的电脑
```powershell
git clone https://github.com/Dream20200713/machining-cad-kit.git D:\machining-cad-kit
cd D:\machining-cad-kit
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

如需接入 **Blender 5.1+** 做客户汇报渲染，只需运行 `winget install BlenderFoundation.Blender` 安装最新版 Blender 并启用官方 **Blender Lab MCP**（https://www.blender.org/lab/mcp-server/ ）即可。

---

## 4. 目录结构

```text
machining-cad-kit/
├── README.md                                  # 本说明文档
├── PROMPTS.md                                 # 6 阶段机加工实战提示词模板
├── install.ps1                                # Windows PowerShell 一键部署脚本
├── rules/
│   └── machining-cad-workflow.md              # 长期工作流与车间安全红线规则
├── skills/
│   └── machining-order-cad/                   # 全流程机加工核心技能
│       ├── SKILL.md
│       └── references/
│           ├── machining-standards.md         # 材质密度 / 攻丝底孔 / DFM 避坑
│           ├── tooling-and-cutting.md         # 排刀布局 / 切削参数 / 异常排障
│           └── fai-and-qc.md                  # 首件试切 / 刀补反算 / QC 检验单
└── templates/                                 # 工业级标准样板
    ├── 01-rivet-standoff-m3/
    │   ├── sos_m3_20.sculta                   # 304 压铆螺母柱参数化模型
    │   └── process_plan_example.md            # 端到端工艺排刀与首件调机范本
    ├── 02-flange-adapter/flange_dn25.sculta   # 4 孔带止口法兰盘
    └── 03-cnc-bracket/l_bracket_m4.sculta     # 带加强筋 L 型支架
```
