/**
 * Curated open-science reference peak positions for plain-language scientific annotations.
 * Sources: Open crystallography (COD / RRUFF standard d-spacings, Cu K-alpha 1.5406 Å)
 * and standard NIST/textbook FTIR functional group wavenumber tables.
 */

export interface ReferencePeak {
  position: number;
  tolerance: number;
  labelZh: string;
  labelEn: string;
}

export const FTIR_GROUPS: ReferencePeak[] = [
  { position: 3420, tolerance: 140, labelZh: 'O–H / N–H 伸缩（羟基/胺基）', labelEn: 'O–H / N–H stretch' },
  { position: 3060, tolerance: 45, labelZh: '芳环 =C–H 伸缩', labelEn: 'Aromatic =C–H stretch' },
  { position: 2955, tolerance: 45, labelZh: '饱和 C–H 伸缩（-CH₃/-CH₂-）', labelEn: 'Aliphatic C–H stretch' },
  { position: 2855, tolerance: 40, labelZh: '对称 C–H 伸缩（-CH₂-）', labelEn: 'Symmetric -CH₂- stretch' },
  { position: 2240, tolerance: 35, labelZh: 'C≡N 氰基 / 炔基伸缩', labelEn: 'C≡N / C≡C stretch' },
  { position: 1730, tolerance: 35, labelZh: 'C=O 酯基/羰基特征强峰', labelEn: 'C=O ester/carbonyl stretch' },
  { position: 1645, tolerance: 35, labelZh: 'C=C 双键 / 酰胺 I 带', labelEn: 'C=C / Amide I' },
  { position: 1580, tolerance: 35, labelZh: '苯环骨架振动', labelEn: 'Aromatic ring stretch' },
  { position: 1455, tolerance: 30, labelZh: '-CH₂-/-CH₃ 弯曲振动', labelEn: 'C–H bending' },
  { position: 1375, tolerance: 25, labelZh: '-CH₃ 对称弯曲', labelEn: '-CH₃ sym. bend' },
  { position: 1245, tolerance: 35, labelZh: 'C–O–C / 酯键不对称伸缩', labelEn: 'C–O–C ester stretch' },
  { position: 1095, tolerance: 45, labelZh: 'C–O / Si–O 伸缩振动', labelEn: 'C–O / Si–O stretch' },
  { position: 870, tolerance: 30, labelZh: 'C–C 骨架 / 芳环面外弯曲', labelEn: 'C–C / Aromatic OOP' },
  { position: 725, tolerance: 25, labelZh: '长链 -(CH₂)ₙ- 摇摆 / 苯环', labelEn: '-(CH₂)ₙ- rock / Aromatic' },
];

export const XRD_COMMON_PEAKS: ReferencePeak[] = [
  // Common polymers & standard inorganic phases (Cu K-alpha 1.5406 Å)
  { position: 14.1, tolerance: 0.45, labelZh: 'iPP α晶 (110) 常见峰', labelEn: 'iPP α(110) ref' },
  { position: 16.7, tolerance: 0.45, labelZh: 'PLA (200)/(110) 或 PP (040)', labelEn: 'PLA (200)/(110) / PP (040)' },
  { position: 18.6, tolerance: 0.45, labelZh: 'iPP α(130) / PLA (203)', labelEn: 'iPP α(130) / PLA (203)' },
  { position: 21.5, tolerance: 0.45, labelZh: 'PE 聚乙烯 (110) 主峰', labelEn: 'PE (110) main peak' },
  { position: 23.9, tolerance: 0.45, labelZh: 'PE 聚乙烯 (200) 特征峰', labelEn: 'PE (200) peak' },
  { position: 25.3, tolerance: 0.4, labelZh: '锐钛矿 TiO₂ (101)', labelEn: 'Anatase TiO₂ (101)' },
  { position: 26.5, tolerance: 0.4, labelZh: '石墨/碳 (002) 或石英', labelEn: 'Graphite (002) / Quartz' },
  { position: 28.44, tolerance: 0.35, labelZh: '单晶硅 Si (111) 标样', labelEn: 'Si (111) standard' },
  { position: 31.77, tolerance: 0.35, labelZh: 'ZnO (100) / NaCl (200)', labelEn: 'ZnO (100) / NaCl (200)' },
  { position: 34.42, tolerance: 0.35, labelZh: 'ZnO (002)', labelEn: 'ZnO (002)' },
  { position: 36.25, tolerance: 0.4, labelZh: 'ZnO (101) / PE (020)', labelEn: 'ZnO (101) / PE (020)' },
  { position: 47.3, tolerance: 0.4, labelZh: 'Si (220) / ZnO (102)', labelEn: 'Si (220) / ZnO (102)' },
];

export function matchFtirGroup(wavenumber: number, lang: 'zh' | 'en'): string | undefined {
  let best: ReferencePeak | undefined;
  let bestDiff = Infinity;
  for (const ref of FTIR_GROUPS) {
    const diff = Math.abs(ref.position - wavenumber);
    if (diff <= ref.tolerance && diff < bestDiff) {
      bestDiff = diff;
      best = ref;
    }
  }
  return best ? (lang === 'zh' ? best.labelZh : best.labelEn) : undefined;
}

export function matchXrdReference(twoTheta: number, lang: 'zh' | 'en'): string | undefined {
  let best: ReferencePeak | undefined;
  let bestDiff = Infinity;
  for (const ref of XRD_COMMON_PEAKS) {
    const diff = Math.abs(ref.position - twoTheta);
    if (diff <= ref.tolerance && diff < bestDiff) {
      bestDiff = diff;
      best = ref;
    }
  }
  return best ? (lang === 'zh' ? best.labelZh : best.labelEn) : undefined;
}
