---
name: machining-order-cad
description: 面向机械加工厂、钣金厂与打样车间的全流程 AI 操作员技能。覆盖从订单评审、毛坯核价、看图拆单、Sculta 毫米级参数化建模、工序与机器排刀、安全切削参数、首件试切刀补反算到 QC 检验与 Blender 5.1+ 展示渲染的完整 6 阶段闭环。
---

# 机加工全流程操作员（Machining Full-Lifecycle Operator）

## 1. 六阶段端到端接单闭环（SOP）

### Stage 1：接单评审与毛坯核价
- 提取图纸/需求中的：外形尺寸、材料牌号、螺纹规格、公差等级、批量数量与表面处理。
- **禁止盲猜**：遇到核心歧义（如“直径 3mm”未说明是 M3 内螺纹还是外径、未定材质、未说明压铆还是拉铆），**必须先用 `ask_question` 确认**。
- 给出**毛坯选型建议**（如优先选用对应尺寸冷拉六角棒/光圆以省工序）与材料用量估算。

### Stage 2：拆图与参数化 3D 建模（Sculta）
- 所有订单产物统一写入 `orders/<order-id>/`，使用 `units("mm")`（Z-up），关键尺寸全部参数化在 `.sculta` 顶部。
- 运行 `sculta` 机械严格校验（`--strict --critique --profile mechanical --unit mm`）：
  - 确认 **`WT=ok NM=0 B=0`** 且无严重 `lint` 警告；
  - 导出 **`.step`**（CNC/CAM）、**`.stl`**（3D 打印）、**`.glb`**（3D 预览）、**`blueprint.svg`**（工程三视图）与 **`preview.png`**（`--view quad --size 1024`，含内部孔槽时加出半剖面图 `preview_section.png`）。
- 必须用 `read_file` 肉眼检查渲染图后方可进入下一阶段。
- 参考 [machining-standards.md](references/machining-standards.md) 计算精确体积与单件/千件理论净重，同时提示 CNC 内腔圆角、壁厚、倒角等 DFM 风险。

### Stage 3：工艺路线、装夹与机器排刀（Tooling & Cutting）
- 明确工序划分（`OP10` / `OP20`）、装夹方式（三爪卡盘/弹簧夹头/软爪/平口钳）与定位基准。
- 参考 [tooling-and-cutting.md](references/tooling-and-cutting.md) 输出**机器排刀表**（走心机 `T01–T07` 或 VMC 刀库编号、刀具型号、加工内容）与**安全起手切削参数**（转速 `S`、进给 `F`、切深 `Ap`、冷却方式）及预估单件节拍。
- 完整格式可参考标准范本：[process_plan_example.md](../../templates/01-rivet-standoff-m3/process_plan_example.md)。

### Stage 4：CAM 刀路与 G 代码安全衔接
- 如客户需要手编参考程序，可提供**结构清晰、带注释的 G 代码参考骨架**（如车削 `G71/G70`、啄钻 `G83`、刚性攻丝 `M29/G84`），并明确标注**控制器类型（如 FANUC/三菱/新代）**与**安全起刀点/换刀退刀点**。

### Stage 5：首件试切（FAI）与刀补调机反算
- 当客户发来首件实测数据（例如“目标 `Ø5.40`，实测 `Ø5.43`”）或现场加工异常（振刀、断丝锥、粘刀、拉毛）时：
  - 严格按 [fai-and-qc.md](references/fai-and-qc.md) 反算刀补磨耗值（**必须写明直径编程 vs 半径编程前提**）；
  - 结合 [tooling-and-cutting.md](references/tooling-and-cutting.md) 给出可落地的现场调机排障动作。

### Stage 6：QC 检验与批量交付归档
- 输出可直接打印使用的 **首件/巡检 QC 检验单**（含对应量具与抽检频次）以及清洗、去毛刺、防锈/防潮包装建议。

---

## 2. 配合 Blender 5.1+（可选高级展示）
当客户需要多零件装配爆炸图、阳极氧化/拉丝不锈钢写实渲染图给终端大客户确认时：
- 已连接 `blender_blender`（Blender 5.1+ 官方 MCP）时，直接通过 MCP 导入导出的 `.glb`、配置金属材质与三点布光并截图渲染；
- 未连接时，可通过后台 CLI 调用本地 Blender 完成渲染。
