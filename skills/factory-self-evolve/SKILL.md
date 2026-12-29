---
name: factory-self-evolve
description: 客户电脑专属“以 Antigravity 为平台持续优化与定制”技能。当客户在自己的电脑上用大白话要求修改本厂规则、录入本厂设备/材料/工艺经验、沉淀本厂常做零件模板、定制精工台报价单/字段或同步主干升级时调用。
---

# 工厂持续优化与安全定制技能（Factory Self-Evolve）

核心原则：**主干代码保通用升级，客户定制进隔离区，任何改代码动作前先备份数据库并跑通测试。**

## 1. 收到客户定制需求时的 4 类安全路由

### A. 业务数据类（改设备、改材料单价、改毛利率、加员工）
- **做法**：不改任何代码或规则文件。直接引导用户在精工台网页（`start.cmd`）的“知识与设备 / 员工管理 / 成本报价”中维护；或经用户明确确认后，操作当前 `KIT_DATA_DIR` 下的 SQLite 数据库。

### B. 厂规与经验沉淀类（不改系统代码，永久记忆）
- **适用场景**：
  - 客户说：“以后我们只做 6061 铝和 304 不锈钢，报价默认含 13% 增值税”、“我们车间是西门子系统，不是 FANUC”、“记住这个坑：壁厚小于 1.5mm 的铝件必须提醒做软爪”、“帮我把这个常做的法兰存成我们厂自己的样板”。
- **做法（严格隔离，不改主干 `skills/` 或 `rules/machining-cad-workflow.md`）**：
  1. 写入客户专属长期规则：`%USERPROFILE%\.gemini\config\rules\factory-custom.md`（若不存在则创建，追加前先读取已有内容避免覆盖）；
  2. 写入本厂经验库：`custom/knowledge.md`；
  3. 写入本厂私有零件样板：`custom/templates/<part-name>.sculta`。
  - *注：`custom/` 与 `factory-custom.md` 均不会被 `git pull` 覆盖，升级主干零冲突。*

### C. 工作台界面或公式定制类（改 `workbench/` 源码）
- **适用场景**：客户要求“在报价单打印页加上我们公司抬头和 Logo”、“加一个表面氧化面积估算字段”。
- **强制安全步骤（缺一不可）**：
  1. **先备份数据库**：如存在正式库，先运行 `node workbench/backup.mjs`；
  2. **本地分支隔离**：若当前在 `main` 分支，先创建或切换到 `local-custom` 分支（`git checkout -B local-custom`）；
  3. **最小化修改**：修改 `workbench/` 代码；
  4. **强制回归验收**：运行 `node --test tests/workbench.test.mjs`，全部通过后方可交付用户刷新使用。

### D. 同步官方主干升级
- 当用户说“同步最新功能 / 更新精工台”时：
  1. 先运行 `node workbench/backup.mjs` 备份当前数据库（若有）；
  2. 检查 `git status` 是否有未提交的本地定制；
  3. 执行 `git fetch origin` 并合并 `origin/main`（`main` 分支用 `git pull --ff-only`，`local-custom` 分支用 `git merge origin/main`）；
  4. 重新运行 `powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1` 与 `node --test tests/workbench.test.mjs`，确认全部通过后提示用户重启 Antigravity。
