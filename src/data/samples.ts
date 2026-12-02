import { DataSeries, ExperimentMode } from '../types';

export interface BuiltinSample {
  id: string;
  mode: ExperimentMode;
  nameZh: string;
  nameEn: string;
  descZh: string;
  descEn: string;
  series: DataSeries[];
}

/** Deterministic PRNG (Mulberry32) so sample data and screenshots are 100% reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(x: number, amp: number, cen: number, fwhm: number): number {
  const dx = x - cen;
  return amp * Math.exp(-4 * Math.LN2 * (dx * dx) / (fwhm * fwhm));
}

function lorentz(x: number, amp: number, cen: number, fwhm: number): number {
  const half = fwhm * 0.5;
  return amp / (1 + ((x - cen) / half) ** 2);
}

function pseudoVoigt(x: number, amp: number, cen: number, fwhm: number, eta = 0.35): number {
  return eta * lorentz(x, amp, cen, fwhm) + (1 - eta) * gauss(x, amp, cen, fwhm);
}

/** Sample 1: Semi-crystalline HDPE / Polymer composite XRD (2θ = 10° to 50°) */
function makeXrdSample(): DataSeries[] {
  const rand = mulberry32(20261202);
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i <= 400; i++) {
    const t = 10 + i * 0.1;
    // Amorphous halo + slow background drift
    const bg = 240 + 480 * Math.exp(-((t - 19.6) ** 2) / 36) + 120 * Math.exp(-(t - 10) / 14);
    // HDPE (110) 21.52°, (200) 23.91°, (020) 36.24° + minor TiO2 filler (101) 25.32°
    const peaks =
      pseudoVoigt(t, 4250, 21.52, 0.78, 0.32) +
      pseudoVoigt(t, 1680, 23.91, 0.92, 0.35) +
      pseudoVoigt(t, 760, 25.32, 0.65, 0.25) +
      pseudoVoigt(t, 610, 36.24, 1.05, 0.3);
    const noise = (rand() - 0.5) * 78;
    x.push(Number(t.toFixed(2)));
    y.push(Math.max(0, Number((bg + peaks + noise).toFixed(2))));
  }
  return [
    {
      id: 'sample-xrd-hdpe',
      name: 'HDPE / TiO₂ 复合材料 XRD',
      x,
      y,
      visible: true,
      sourceFile: 'hdpe_tio2_xrd.xy',
    },
  ];
}

/** Sample 2: Polymer Tensile Stress-Strain (Neat PLA vs Toughened PLA/PBAT Blend) */
function makeTensileSample(): DataSeries[] {
  const rand = mulberry32(424242);
  const x1: number[] = [];
  const y1: number[] = [];
  // Toughened polymer: E ~ 2250 MPa, yield ~ 52 MPa around 2.8%, necking & strain hardening to 28%
  for (let i = 0; i <= 280; i++) {
    const eps = i * 0.1; // 0 to 28%
    let sigma = 0;
    if (eps <= 2.1) {
      sigma = 22.5 * eps; // E = 2250 MPa
    } else if (eps <= 4.2) {
      const u = (eps - 2.1) / 2.1;
      sigma = 47.25 + 11.4 * Math.sin(u * Math.PI * 0.72) - 2.2 * u * u;
    } else if (eps <= 26.5) {
      const u = (eps - 4.2) / 22.3;
      sigma = 53.8 - 6.8 * (1 - Math.exp(-u * 4.5)) + 9.6 * Math.pow(u, 1.85);
    } else {
      const drop = (eps - 26.5) / 1.5;
      sigma = Math.max(0, 56.6 * (1 - drop * drop));
    }
    const noise = i === 0 ? 0 : (rand() - 0.5) * 0.32;
    x1.push(Number(eps.toFixed(2)));
    y1.push(Math.max(0, Number((sigma + noise).toFixed(3))));
  }

  // Neat brittle PLA comparison curve
  const x2: number[] = [];
  const y2: number[] = [];
  for (let i = 0; i <= 54; i++) {
    const eps = i * 0.1;
    let sigma = eps <= 1.8 ? 31.0 * eps : 55.8 + 12.2 * Math.sin(((eps - 1.8) / 3.4) * Math.PI * 0.55);
    if (eps > 5.1) sigma = Math.max(0, sigma * (1 - (eps - 5.1) * 3.2));
    const noise = i === 0 ? 0 : (rand() - 0.5) * 0.28;
    x2.push(Number(eps.toFixed(2)));
    y2.push(Math.max(0, Number((sigma + noise).toFixed(3))));
  }

  return [
    {
      id: 'sample-tensile-toughened',
      name: '增韧 PLA/PBAT 共混物',
      x: x1,
      y: y1,
      visible: true,
      sourceFile: 'pla_pbat_tensile.csv',
    },
    {
      id: 'sample-tensile-neat',
      name: '纯 PLA 对照样',
      x: x2,
      y: y2,
      visible: true,
      sourceFile: 'neat_pla_tensile.csv',
    },
  ];
}

/** Sample 3: PET Polymer DSC Curve (30°C to 290°C, Endo Up: Tg ~78°C, Tc ~132°C, Tm ~249°C) */
function makeDscSample(): DataSeries[] {
  const rand = mulberry32(990011);
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i <= 260; i++) {
    const T = 30 + i * 1.0;
    // Slight baseline slope + endothermic step at Tg = 78°C
    const base = -0.15 + 0.0005 * (T - 30);
    const tgStep = 0.24 / (1 + Math.exp(-(T - 78.2) / 2.6));
    // Cold crystallization exothermic peak (downward) at 132°C
    const tcPeak = -gauss(T, 1.38, 132.4, 13.5);
    // Melting endothermic peak (upward) at 249.5°C
    const tmPeak = gauss(T, 2.65, 249.5, 11.2);
    const noise = (rand() - 0.5) * 0.018;
    x.push(Number(T.toFixed(1)));
    y.push(Number((base + tgStep + tcPeak + tmPeak + noise).toFixed(4)));
  }
  return [
    {
      id: 'sample-dsc-pet',
      name: '非晶态 PET 升温 DSC (10 °C/min)',
      x,
      y,
      visible: true,
      sourceFile: 'pet_dsc_10cmin.txt',
    },
  ];
}

/** Sample 4: PLA Polyester FTIR Transmittance Spectrum (400 to 4000 cm⁻¹) */
function makeFtirSample(): DataSeries[] {
  const rand = mulberry32(778899);
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i <= 450; i++) {
    const wn = 400 + i * 8;
    // Baseline near 94-98% transmittance with slight slope
    let T = 95.5 - 0.0006 * (4000 - wn);
    // Authentic PLA absorption bands (downward dips in %T)
    T -= lorentz(wn, 14, 3495, 160); // trace O-H end group
    T -= lorentz(wn, 29, 2995, 42); // C-H stretch
    T -= lorentz(wn, 22, 2945, 45); // C-H sym stretch
    T -= lorentz(wn, 74, 1752, 38); // strong C=O ester carbonyl!
    T -= lorentz(wn, 33, 1454, 34); // -CH3 bend
    T -= lorentz(wn, 26, 1382, 32); // -CH3 sym bend
    T -= lorentz(wn, 64, 1185, 58); // C-O-C stretch
    T -= lorentz(wn, 69, 1088, 52); // C-O stretch
    T -= lorentz(wn, 28, 871, 36); // C-C amorphous
    T -= lorentz(wn, 24, 756, 30); // crystalline band
    const noise = (rand() - 0.5) * 0.7;
    x.push(wn);
    y.push(Math.max(4, Math.min(100, Number((T + noise).toFixed(2)))));
  }
  return [
    {
      id: 'sample-ftir-pla',
      name: '聚乳酸 (PLA) 薄膜 FTIR 红外光谱',
      x,
      y,
      visible: true,
      sourceFile: 'pla_film_ftir.csv',
    },
  ];
}

/** Sample 5: Multi-Annealing Temperature Stacked XRD Comparison (Waterfall & 2x2 Panel demo!) */
function makeStackedXrdSample(): DataSeries[] {
  const temps = [
    { label: '未退火 (25 °C)', shift: 0, widthScale: 1.55, ampScale: 0.42, seed: 101 },
    { label: '退火 80 °C · 30 min', shift: 0.05, widthScale: 1.15, ampScale: 0.72, seed: 202 },
    { label: '退火 120 °C · 30 min', shift: 0.1, widthScale: 0.88, ampScale: 0.94, seed: 303 },
    { label: '退火 160 °C · 30 min', shift: 0.14, widthScale: 0.72, ampScale: 1.12, seed: 404 },
  ];

  return temps.map((cfg, idx) => {
    const rand = mulberry32(cfg.seed);
    const x: number[] = [];
    const y: number[] = [];
    for (let i = 0; i <= 320; i++) {
      const t = 10 + i * 0.1;
      const halo = 420 * (1.2 - 0.45 * cfg.ampScale) * Math.exp(-((t - 18.2) ** 2) / 38);
      const p1 = pseudoVoigt(t, 3600 * cfg.ampScale, 16.72 + cfg.shift, 0.75 * cfg.widthScale, 0.3);
      const p2 = pseudoVoigt(t, 1250 * cfg.ampScale, 19.08 + cfg.shift, 0.85 * cfg.widthScale, 0.3);
      const p3 = pseudoVoigt(t, 680 * cfg.ampScale, 22.35 + cfg.shift, 0.95 * cfg.widthScale, 0.3);
      const noise = (rand() - 0.5) * 45;
      x.push(Number(t.toFixed(2)));
      y.push(Math.max(0, Number((180 + halo + p1 + p2 + p3 + noise).toFixed(2))));
    }
    return {
      id: `sample-stack-${idx}`,
      name: cfg.label,
      x,
      y,
      visible: true,
      sourceFile: `pla_anneal_${idx}.xy`,
    };
  });
}

export const BUILTIN_SAMPLES: BuiltinSample[] = [
  {
    id: 'xrd-hdpe',
    mode: 'xrd',
    nameZh: '高分子 XRD 分峰算结晶度',
    nameEn: 'Polymer XRD Deconvolution',
    descZh: '自动去无定形底线 + 4 峰精准拟合 + 晶粒尺寸与结晶度',
    descEn: 'Amorphous halo removal + 4-peak Voigt fit + Scherrer size',
    series: makeXrdSample(),
  },
  {
    id: 'tensile-pla',
    mode: 'tensile',
    nameZh: '塑料拉伸测杨氏模量',
    nameEn: 'Polymer Stress–Strain',
    descZh: '自动拟合弹性段直线、0.2% 屈服点、抗拉强度与韧性面积',
    descEn: "Automatic elastic Young's modulus, 0.2% yield, UTS & toughness",
    series: makeTensileSample(),
  },
  {
    id: 'dsc-pet',
    mode: 'dsc',
    nameZh: 'PET 热分析找 Tg / Tm',
    nameEn: 'PET DSC (Tg / Tc / Tm)',
    descZh: '一键标出玻璃化转变 Tg、冷结晶 Tc、熔点 Tm 与焓变 ΔH',
    descEn: 'Auto-detect glass transition Tg, cold crystallization Tc & Tm',
    series: makeDscSample(),
  },
  {
    id: 'ftir-pla',
    mode: 'ftir',
    nameZh: '聚乳酸 FTIR 认官能团',
    nameEn: 'PLA FTIR Functional Groups',
    descZh: '自动 4000→400 倒置波数轴，大白话标出 C=O、C-O-C 等特征峰',
    descEn: 'Reversed wavenumber axis + auto functional group annotations',
    series: makeFtirSample(),
  },
  {
    id: 'stack-xrd',
    mode: 'xy',
    nameZh: '不同退火温度多曲线对比',
    nameEn: 'Multi-Curve Stack & 2×2 Panel',
    descZh: '演示四组退火温度数据，一键切换瀑布堆叠或 (a)(b)(c)(d) 2×2 论文组图',
    descEn: 'Compare 4 annealing temperatures in waterfall or (a)(b)(c)(d) 2×2 publication layout',
    series: makeStackedXrdSample(),
  },
];
