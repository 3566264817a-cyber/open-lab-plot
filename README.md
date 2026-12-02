<div align="center">

<img src="./docs/assets/cover.jpg" alt="OpenLabPlot Cover Banner" width="100%" />

# 科研画图神器 · 免费网页版 Origin（OpenLabPlot）

**把实验数据拖进浏览器，3 秒出论文级高清矢量图、导师能直接改的 PPT，以及可复现的 Python 代码**  
**100% 浏览器本地运行 · 实验数据绝不上传云端 · 永久免费开源**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![SciPy Verified](https://img.shields.io/badge/Math_Kernel-SciPy_Cross--Validated-10b981.svg)](#数值精度校验对齐-python-scipy)
[![Local First](https://img.shields.io/badge/Privacy-100%25_Local_No_Upload-6366f1.svg)](#为什么做这个项目)

[🚀 在线免安装体验（点开即用）](https://3566264817a-cyber.github.io/open-lab-plot/) · [📸 真实界面预览](#-实机界面预览) · [🔬 核心功能（全部说人话）](#-能干什么全部说人话) · [📊 SciPy 精度校验报告](#数值精度校验对齐-python-scipy)

</div>

---

## 💡 为什么做这个项目？

写论文、做毕设、开组会时，几乎所有材料、化学、物理、机械专业的同学都踩过这些坑：
- **Origin 正版太贵**，网上找的破解版满屏弹窗、换台 Mac 电脑直接用不了；
- **好不容易调好一张图**，换组数据又得重新点半小时鼠标，过两周自己都忘了怎么画的；
- **组会前夜赶 PPT**：导出成死图片贴进 PPT，导师一句“把横轴字体调大、换个颜色”，只能重新回去画图截图；
- **未发表的一手实验数据**，绝对不敢随便传到第三方云端网站。

**OpenLabPlot（科研画图神器）**就是为了解决这些痛点而生的：**打开网页就能用，所有计算全部在你自己的电脑浏览器里本地完成，零安装、零账号、零 API Key、零数据上传。**

---

## 🔬 能干什么？（全部说人话）

| 你平时的实验痛点 | OpenLabPlot 一键帮你搞定 |
| :--- | :--- |
| **XRD 晶体衍射**（底线歪斜、峰粘在一起） | **一键拉平底线（AsLS）+ 自动多峰拆分拟合**（高斯 / 洛伦兹 / 混合 Voigt），自动按**谢乐公式**算出晶粒尺寸 `D (nm)`、布拉格晶面间距 `d (Å)` 与估算结晶度 |
| **拉伸力学曲线**（找弹性段算模量全靠肉眼） | 自动锁定最直的弹性线性段算**杨氏模量 E（带拟合 R²）**、自动画 **0.2% 偏移屈服点**、标出最高抗拉强度 UTS、断裂伸长率与积分韧性（`MJ/m³`） |
| **DSC 热分析曲线**（找 Tg / Tm 费眼睛） | 一键识别并标出**玻璃化转变温度 Tg**、**冷结晶峰 Tc**、**熔点 Tm** 以及对应吸/放热焓 `ΔH (J/g)`，支持吸热向上/向下切换 |
| **FTIR 红外光谱**（波数轴要倒着画、官能团背不住） | 自动按论文规范**倒置横轴（4000 → 400 cm⁻¹）**，支持透过率 `%T` 一键转吸光度 `Abs`，自动标出特征峰并用大白话提示常见官能团（如 `C=O 酯基`、`O–H 羟基`、`C–O–C`） |
| **多组数据对比**（不同温度/配比叠一起看不清） | 支持一次拖入多份 `.csv / .txt / .xy / .tsv / .dat / .jdx` 文件，滑块一键拉成**上下错位瀑布堆叠图** |
| **组会/答辩交 PPT**（导师要直接改图改数） | 点击 **「一键出导师能改的 PPT」**，直接生成 2 页 16:9 `.pptx`：**第 1 页内嵌 PowerPoint 原生可编辑 XY 散点图和结论表格**（双击直接改数字和字体！），第 2 页附带 600DPI 级分峰精图 |
| **审稿人/课题组要求代码可复现** | 点击 **「Python 复现代码」**，一键复制与当前画布参数完全一致的 `numpy + scipy + matplotlib` 脚本 |
| **论文排版换皮肤** | 内置 4 套一键切换模板：**Nature 顶刊风（色盲友好）**、**ACS/RSC 化学材料风（四边框内刻度）**、**中文毕业论文国标风**、**组会深色大屏风** |

---

## 📸 实机界面预览

> 网页打开即内置 5 套真实感实验示例数据（HDPE 复合 XRD、PLA 拉伸、PET DSC、PLA 红外、多温度退火瀑布图），不准备数据也能点一下直接体验。

![XRD 分峰拟合实机界面](./docs/assets/demo-xrd.png)

---

## 📊 数值精度校验（对齐 Python SciPy）

为了杜绝“前端工具算不准”的担忧，仓库内置了自动化交叉验证脚本 [`verification/verify_against_scipy.py`](./verification/verify_against_scipy.py)，将浏览器 TypeScript 数学内核与 Python `scipy 1.18`（`savgol_filter`、`spsolve` AsLS、`curve_fit`、`trapezoid`、`linregress`）逐项对比实测：

| 核心算法模块 | 对比基准（Python SciPy） | 实测最大误差 | 结果 |
| :--- | :--- | :--- | :---: |
| Savitzky-Golay 去毛刺平滑（win=11, ord=3） | `scipy.signal.savgol_filter(..., mode='interp')` | `max \|Δ\| = 7.731e-12` | ✅ PASS |
| AsLS 自动拉平底线（O(N) 五对角直接求解） | `scipy.sparse.linalg.spsolve` | `max \|Δ\| = 4.090e-08` | ✅ PASS |
| 梯形数值积分（韧性 / 峰面积） | `scipy.integrate.trapezoid` | `rel Δ = 2.879e-15` | ✅ PASS |
| 弹性段最小二乘线性回归（杨氏模量） | `scipy.stats.linregress` | `rel Δ = 1.480e-16` | ✅ PASS |
| 多峰非线性最小二乘拟合（峰位 & 半高宽） | `scipy.optimize.curve_fit` | `\|Δ 2θ\| = 0.00000°` | ✅ PASS |
| 拉伸断裂韧性计算（MJ/m³） | `scipy.integrate.trapezoid(sigma, eps/100)` | `rel Δ = 1.811e-16` | ✅ PASS |

> ⚠️ **学术严谨声明**：本工具内置的 XRD 常见相与 FTIR 官能团提示仅作快速辅助参考，发表论文时请结合标准卡片库（如 PDF/COD/NIST）复核；v1.0 专注于开放文本及 JCAMP-DX 格式（`.csv / .txt / .xy / .tsv / .dat / .jdx`），不逆向仪器厂商加密私有二进制格式。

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
# TypeScript 类型检查 + Vitest 单元测试
npm run typecheck && npm test

# 与本地 Python SciPy 做 8 项数值精度交叉校验
python verification/verify_against_scipy.py
```

---

## 🛠️ 技术栈

- **前端框架**：React 19 + TypeScript + Vite 8 + Tailwind CSS v4
- **数值内核**：纯 TypeScript 零后端依赖实现（O(N) 五对角 LDLᵀ AsLS 基线、Levenberg-Marquardt 多峰拟合、Savitzky-Golay 边界插值平滑）
- **矢量出图与办公导出**：原生高精度 SVG 渲染引擎 + 600DPI Canvas 导出 + `PptxGenJS` 原生可编辑 OOXML `.pptx` 导出
- **自动部署**：内置 GitHub Actions Workflow，推送 `main` 分支自动构建并发布到 GitHub Pages

---

## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 开源——欢迎所有高校同学、课题组和科研爱好者免费使用、Star、提 Issue 或 PR 共建！
