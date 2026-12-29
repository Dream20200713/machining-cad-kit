# 精工台 V2.0 · 机加工订单与工艺工作台

面向精密加工厂的单机试点版。业务、工程和质检人员可在同一台受控电脑上分账号使用。工作台使用本机 Node.js 和 SQLite，不依赖云端模型、显卡或 npm 包。工程师可另装 Antigravity 与 Sculta，延续原有的建模和工艺流程。

> **通过 Antigravity 一句话部署与持续优化**：到客户新电脑上，只需打开 Antigravity 发送部署口令即可全自动安装，后续还能用大白话持续定制本厂规则、样板与报价单格式（零冲突升级）。详见 [客户极简操作手册 (CLIENT_GUIDE.md)](CLIENT_GUIDE.md)。

## 先看一张订单

Windows x64 便携版先完整解压，双击 **`demo.cmd`**。从 GitHub 下载源码的用户请先安装 Node.js 24 LTS。命令行可直接运行以下命令。

```powershell
node workbench/server.mjs --demo
```

打开终端给出的一次性链接。在“定位法兰”里查看图纸要求，切到“成本报价”打印四档报价草稿。再选“连接法兰”，在“质量追溯”里查看一次外径超差及复测入口。演示库含五张虚构订单，退出进程后清空。

## 建立自己的试点库

1. 双击 **`start.cmd`** 或执行 `node workbench/server.mjs`。默认只监听本机 127.0.0.1，正式库使用端口 8787，演示库使用 8788。首次打开终端显示的一次性链接，创建管理员，妥善保存密码。无内置默认密码。
2. 在“员工管理”添加工程、业务、质检账号，按客户代号授权。至少安排两人交叉复核。不同账号在同一台电脑上轮流登录，交接前退出并关闭相关页面。
3. 用脱敏订单试跑，从登记图版、人工复核、阶梯核价、首件和巡检到记录实际成本。点“成本复盘”核对历史偏差。详细步骤见[试点与备份手册](docs/pilot.md)。
4. 用 `backup.cmd` 或 `node workbench/backup.mjs` 备份并校验本机数据库。关闭工作台请在终端按 Ctrl+C。

默认数据文件是项目内的 `.factory-data/factory.sqlite`，含附件、报价、账号和日志。正式试点建议在启动前通过 `KIT_DATA_DIR` 选择受限目录，放在源码、AI 工作区和云同步目录之外。备份命令使用同一变量。不要把整个工作目录发给他人。

| 入口 | 可以处理的工作 |
| --- | --- |
| 订单中心 | 按客户、图号、材质、批次搜索，登记受控来源及可选附件，比较字段变更，撤回旧图版 |
| 工程复核 | 不同账号复核尺寸、孔型、公差、材料和工艺约束，记录依据，提供手动审图提示词 |
| 成本报价 | 材料、机时、人工、刀具、外协、调机费、报废率与目标毛利率，最多八档，打印未税草稿 |
| 质量追溯 | 按图版、机台、量具、批次保存测量值，超差后要求另一人按原界限复测，保留处置记录 |
| 知识与设备 | 管理设备、刀具、材料、工艺、异常和经验，复核后按客户和图号等字段关联 |
| 成本复盘 | 对比归档实际成本与当前图版最后一次估算，按相对误差绝对值排序 |
| 员工与日志 | 账号停用和恢复，查看登录、附件下载、打印草稿、复核和业务变更等事件 |

## 可选的 CAD 与 AI 环境

工作台不会自动上传、解读或执行附件。识图和参数化建模需工程师在获准的环境中另行运行。先核对数据处理授权，再参考 [PROMPTS.md](PROMPTS.md) 和 [机加工技能](skills/machining-order-cad/SKILL.md)。

已装 Git、Node.js 与 npm 的 Windows 电脑可执行以下命令。已有仓库请直接在套件目录执行安装脚本。

```powershell
git clone https://github.com/Dream20200713/machining-cad-kit.git D:\machining-cad-kit
cd D:\machining-cad-kit
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -DryRun
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

全新电脑可先下载和检查 [bootstrap.ps1](bootstrap.ps1)，执行 `powershell -NoProfile -ExecutionPolicy Bypass -File .\bootstrap.ps1 -DryRun` 演练，再去掉 `-DryRun`。启动脚本可安装缺失的 Node.js、Git 或下载 ZIP，已有旧版 Node.js 时请另行升级到 24 LTS。便携工作台只带运行时，另装 CAD 需要 npm。

`install.ps1` 在本地安装 Sculta 0.5.1，通过三个样板测试后备份并更新当前用户的 `~/.gemini/config` 下的 MCP 配置、技能与规则。已有同名技能移到 `machining-backups`。请重启 Antigravity 并实际验证规则、技能和 MCP。可选 Blender 用于展示。

## 运行回归测试

```powershell
node --test tests/workbench.test.mjs
npm.cmd install --prefix tools --ignore-scripts --no-audit --no-fund --save-exact sculta-3d@0.5.1
node tests/check-bores.mjs
```

- [M3 螺母柱](templates/01-rivet-standoff-m3)和 [DN25 法兰](templates/02-flange-adapter)已闭合旋转截面轮廓，消除中心封底。原 S5.5 六角棒与样板对边冲突，选料待确认。
- [支架](templates/03-cnc-bracket)按现有几何标明四个 Ø4.5 直通孔。需要沉头时补充入口侧、大径、角度与深度后再改图。
- 测试检查实体拓扑、机械 lint 和 10 个孔的 STL 贯通与周边材料。未验证 STEP 回读、牙型、公差、毛坯、工装或实际机床。

**使用边界**　工作台是内部记录与决策辅助工具。未接入机床、PLC、机器人、ERP/MES 或自动审图模型。没有网络多机服务、数据库透明加密或防篡改审计。图版复核、尺寸判定、报价草稿和归档均不能替代授权签署、实际仿真或现场放行。
