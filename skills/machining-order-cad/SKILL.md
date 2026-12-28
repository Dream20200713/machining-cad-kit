---
name: machining-order-cad
description: 面向机械加工厂、钣金厂与打样车间的 AI 拆单与参数化 CAD 技能。收到客户图纸、草图或加工需求时，完成尺寸澄清、Sculta 毫米级建模、水密与 DFM 工艺校验、多格式生产文件导出（.step/.stl/.glb/.svg/.png）及理论重量/拆单工艺表输出，并支持衔接 Blender 5.1+ 官方 MCP 做装配展示渲染。
---

# 机加工拆单与参数化 CAD 工作流（Machining Order CAD）

## 1. 标准接单 SOP（5 步闭环）

1. **读图与意图澄清（禁止盲猜尺寸）**：
   - 仔细提取客户图纸或文字描述中的：外形尺寸、壁厚、孔径/沉孔、螺纹规格、倒角/圆角、材质与加工工艺。
   - 若存在关键歧义（例如“直径 3mm”未说明是 M3 内螺纹还是外径 Ø3mm、“螺母带铆钉”未说明是压铆螺母柱还是拉铆螺母、材质未定），**必须先用 `ask_question` 向用户确认**后再建模。
2. **建立独立订单目录 & 参数化建模**：
   - 所有生产文件统一写入订单目录（如 `orders/<order-id>/`），切勿写入 C 盘系统目录。
   - 使用 `units("mm")`（Z-up），将所有关键尺寸（长、宽、高、孔径、壁厚、倒角）定义为脚本顶部可随时修改的变量，便于客户改单秒级重出。
   - 参考 [machining-standards.md](references/machining-standards.md) 预留标准攻丝底孔、沉头尺寸与安全壁厚。
3. **机械工艺校验与多格式导出**：
   - 使用 `sculta` MCP（或 CLI `sculta eval --strict --critique --profile mechanical --unit mm`）运行严格校验：
     - 确认全部零件 **`WT=ok NM=0 B=0`** 且无严重 `lint` 警告；
     - 一次性导出 **`.step`**（CNC 报价/编程）、**`.stl`**（3D 打印试样）、**`.glb`**（客户 3D 预览）、**`blueprint.svg`**（工程三视图）与 **`preview.png`**（`--view quad --size 1024`）。
   - 对于含内部台阶孔、退刀槽、盲孔的零件，额外渲染一张半剖面检查图（`preview_section.png`）核验内腔壁厚。
4. **肉眼看图复核**：
   - 必须调用 `read_file` 查看 `preview.png`（及剖面图），检查比例、孔位、倒角、方向与装配干涉，禁止只看 `WT=ok` 就直接交付。
5. **输出拆单工艺表（`order_breakdown.md`）**：
   - 根据 Sculta 输出的精确体积 `vol`（`mm³`）与 [machining-standards.md](references/machining-standards.md) 中的材料密度，计算单件理论净重（`g`）与千件净重（`kg`）。
   - 列出关键尺寸与建议加工公差表、DFM 工艺提醒，以及**下厂前必须人工复核的项目**（如螺纹精度等级、形位公差 GD&T、表面处理）。

## 2. 配合 Blender 5.1+（可选高级展示）

当客户需要多零件装配爆炸图、金属拉丝/阳极氧化写实渲染或动画演示时：
- 若当前环境已连接 `blender_blender`（Blender 5.1+ 官方 MCP），直接调用 MCP 导入导出的 `.glb`，配置金属材质与三点布光并截图/渲染确认；
- 若未连接 Blender MCP，则通过命令行后台调用本地 Blender 完成渲染。
