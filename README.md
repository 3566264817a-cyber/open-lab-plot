<div align="center">

<img src="./docs/assets/cover.jpg" alt="OpenLabPlot Cover Banner" width="100%" />

# 科研画图神器 · 免费网页版 Origin v2.0（OpenLabPlot）

**把 Excel 数据 `Ctrl+V` 粘进浏览器，3 秒出论文级矢量图、分峰残差/画中画拼图、导师能直接改的 PPT 与 Python 复现代码**  
**100% 浏览器本地运行 · 实验数据绝不上传云端 · 永久免费开源**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![SciPy Verified](https://img.shields.io/badge/Math_Kernel-12%2F12_SciPy_Cross--Validated-10b981.svg)](#数值精度校验对齐-python-scipy)
[![Local First](https://img.shields.io/badge/Privacy-100%25_Local_No_Upload-6366f1.svg)](#为什么做这个项目)

[🚀 在线免安装体验（点开即用）](https://3566264817a-cyber.github.io/open-lab-plot/) · [✨ v2.0 旗舰升级](#-v20-旗舰级核心能力全部说人话) · [📊 SciPy 12 项精度校验](#-数值精度校验对齐-python-scipy) · [🛠️ 本地运行](#-快速开始)

</div>

---

## 💡 为什么做这个项目？

写论文、做毕设、开组会时，几乎所有材料、化学、物理、机械专业的同学都踩过这些坑：
- **Origin 正版太贵**，网上找的破解版满屏弹窗、换台 Mac 电脑直接用不了；
- **好不容易调好一张图**，换组数据又得重新点半小时鼠标，过两周自己都忘了怎么画的；
- **组会前夜赶 PPT**：导出成死图片贴进 PPT，导师一句“把横轴字体调大、换个颜色”，只能重新回去画图截图；
- **未发表的一手实验数据**，绝对不敢随便传到第三方云端网站。

**OpenLabPlot v2.0（科研画图神器）**就是为了解决这些痛点而生的：**打开网页就能用，所有计算全部在你自己的电脑浏览器里本地完成，零安装、零账号、零 API Key、零数据上传。**

---

## ✨ v2.0 旗舰级核心能力（全部说人话）

| 科研痛点场景 | OpenLabPlot v2.0 一键帮你搞定 |
| :--- | :--- |
| **Excel / WPS 数据直接画图 & 修改** | 在页面直接按 **`Ctrl+V`** 或点击「粘贴 Excel 数据」即可解析两列/多列实验表（支持表头、单位、Origin 多行表头）；点开右侧 **「表格改数据」工作簿抽屉**，双击任意 X/Y 单元格实时改数重算，还能一键增删行、按 X 排序或复制 TSV 回 Excel |
| **XRD 分峰粘连、肩峰找不到** | 开启 **「点图手动加峰」** 后直接在画布肩峰处点一下即可补加拟合峰（带 `★` 标识），峰表展示 **面积占比 %** 与 **局部 R²** 并支持点击垃圾桶一键删峰重拟合；自动按谢乐公式算晶粒尺寸 `D (nm)`、晶面间距 `d (Å)` 与估算结晶度 |
| **审稿人要看残差与局部细节** | 一键开启 **「拟合误差残差图」**（底部对齐 X 轴的 `y - 拟合` 残差子图，显示标准差 `σ` 与 `max|Δ|`）；一键开启 **「画中画局部放大（Inset）」**（自动聚焦最强主峰并智能避让图例，支持在画布上拖选任意放大区间与四角切换） |
| **论文需要 `(a)(b)(c)(d)` 多图拼板** | 一键在 **「单图对比 / 瀑布堆叠 / 2×1 竖排 / 1×2 横排 / 2×2 论文拼图 (a)-(d)」** 间无缝切换，直接导出高清矢量 SVG 或 600DPI PNG |
| **曲线精修、结果导出与工程复用** | 每条曲线支持单独微调颜色、线型（实线/虚线/点线）与散点符号（圆点/方块/三角）；支持导出 **拟合曲线与残差 CSV**、**特征峰参数表 CSV**，以及保存/打开完整可还原的 **`.olp.json` 工程文件** |
| **拉伸力学 & DSC 热分析** | **拉伸曲线**：自动识别弹性段拟合杨氏模量 `E`、0.2% 屈服点、抗拉强度 UTS、断裂伸长率与积分韧性；**DSC 曲线**：一键标出玻璃化转变 `Tg`、冷结晶 `Tc`、熔点 `Tm` 与吸/放热焓 `ΔH` |
| **FTIR 红外 & 组会 PPT & Python 代码** | 自动倒置波数轴（`4000 → 400 cm⁻¹`）、支持 `%T` 转吸光度 `Abs` 与常见官能团大白话提示；一键生成 **2 页 16:9 原生可编辑 `.pptx`**（PowerPoint 双击直接改图表数据）与完整 **`numpy + scipy + matplotlib` 复现脚本** |

---

## 📸 实机界面预览

> 网页打开即内置 5 套真实感实验示例数据（HDPE/TiO₂ XRD 分峰、PLA/PBAT 拉伸力学、PET DSC 热分析、聚乳酸 FTIR 红外、4 组退火温度多曲线对比），不准备数据也能点一下直接体验全部功能。

### v2.0 核心升级亮点
- **Excel `Ctrl+V` 直接粘贴 + 像 Excel 一样改数据抽屉**（双击改单元格实时重算、增删行、复制 TSV 回 Excel）
- **点图手动加峰 / 删峰 + 底部对齐误差残差图 + 画中画局部放大（Inset Zoom）**
- **一键 2×1 / 1×2 / 2×2 `(a)(b)(c)(d)` 论文组图拼板**，直接导出高清矢量 SVG / 600DPI PNG
- **支持 `.olp.json` 项目工程保存与还原 + 拟合曲线/峰表 CSV 导出 + 12/12 Python SciPy 精度全绿校验**

![XRD 分峰拟合 + 残差图 + 画中画局部放大](./docs/assets/demo-xrd.png)

![2x2 论文组合拼图 (a)(b)(c)(d)](./docs/assets/demo-grid-2x2.png)

![Excel 数据表格抽屉](./docs/assets/demo-excel-drawer.png)

---

## 📊 数值精度校验（对齐 Python SciPy）

为了杜绝“前端工具算不准”的担忧，仓库内置自动化交叉验证脚本 [`verification/verify_against_scipy.py`](./verification/verify_against_scipy.py)，将浏览器 TypeScript 数学内核与 Python `scipy`（`savgol_filter`、`spsolve` AsLS、`curve_fit`、`trapezoid`、`linregress`）逐项对比实测，**12 项核心校验全部 PASS**：

| 核心算法模块 | 对比基准（Python SciPy / NumPy） | 实测误差 | 结果 |
| :--- | :--- | :--- | :---: |
| Savitzky-Golay 去毛刺平滑（win=11, ord=3） | `scipy.signal.savgol_filter(..., mode='interp')` | `max \|Δ\| = 7.731e-12` | ✅ PASS |
| AsLS 自动拉平底线（O(N) 五对角直接求解） | `scipy.sparse.linalg.spsolve` | `max \|Δ\| = 4.090e-08` | ✅ PASS |
| 梯形数值积分（峰面积） | `scipy.integrate.trapezoid` | `rel Δ = 2.879e-15` | ✅ PASS |
| 弹性段最小二乘线性回归（杨氏模量） | `scipy.stats.linregress` | `rel Δ = 1.480e-16` | ✅ PASS |
| 多峰 LM 非线性拟合（峰位 #1 / FWHM #1 / 峰位 #2） | `scipy.optimize.curve_fit` | `\|Δ 2θ\| = 0.00000°` / `\|Δ FWHM\| = 0.00000°` | ✅ PASS |
| 拉伸断裂韧性计算（MJ/m³） | `scipy.integrate.trapezoid(sigma, eps/100)` | `rel Δ = 1.811e-16` | ✅ PASS |
| v2 残差恒等式与标准差 `σ` | `yRaw - fittedCurve` & `np.std` | `id=0.00e+00, Δσ=0.0000` | ✅ PASS |
| v2 手动肩峰反卷积拟合 | `scipy.optimize.curve_fit` | `\|Δc\|=0.00000°, \|Δw\|=0.00000°` | ✅ PASS |
| v2 单峰局部拟合优度 `r2Local` | NumPy 局部窗口 `1 - SS_res/SS_tot` | `\|Δ R²_loc\| = 0.000e+00` | ✅ PASS |
| v2 峰面积与面积占比总和校验 | `scipy.integrate.trapezoid` & `Σ% == 100` | `rel=2.05e-16, Σ%Δ=0.00e+00` | ✅ PASS |

> ⚠️ **学术严谨声明**：本工具内置的 XRD 常见相与 FTIR 官能团提示仅作快速辅助参考，发表论文时请结合标准卡片库（如 PDF/COD/NIST）复核；OpenLabPlot 专注于开放文本与 JCAMP-DX 格式（`.csv / .txt / .xy / .tsv / .dat / .jdx`）及本地 `.olp.json` 工程文件，不逆向仪器厂商加密私有二进制格式。

---

## 🚀 快速开始

### 方式一：本地运行（需 Node.js ≥ 20）

```bash
git clone https://github.com/3566264817a-cyber/open-lab-plot.git
cd open-lab-plot
npm install
npm run dev
```

浏览器打开终端提示的本地地址即可使用！

### 方式二：运行全套测试与 SciPy 精度自检

```bash
# TypeScript 类型检查 + 28 条 Vitest 单元测试 + 生产构建
npm run typecheck && npm test && npm run build:ci

# 与本地 Python SciPy 做 12 项数值精度交叉校验
python verification/verify_against_scipy.py
```

---

## 🛠️ 技术栈

- **前端框架**：React 19 + TypeScript + Vite + Tailwind CSS v4
- **数值内核**：纯 TypeScript 零后端依赖实现（O(N) 五对角 LDLᵀ AsLS 基线、Levenberg-Marquardt 多峰与手动肩峰拟合、Savitzky-Golay 边界插值平滑）
- **矢量出图与办公导出**：原生高精度 SVG 渲染引擎（含残差子图、画中画 Inset、多子图拼板）+ 600DPI Canvas PNG 导出 + `PptxGenJS` 原生可编辑 OOXML `.pptx` 导出 + CSV / `.olp.json` 工程持久化
- **自动部署**：内置 GitHub Actions Workflow，推送 `main` 分支自动构建并发布到 GitHub Pages

---

## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 开源——欢迎所有高校同学、课题组和科研爱好者免费使用、Star、提 Issue 或 PR 共建！
