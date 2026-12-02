/**
 * Export standalone publication-ready vector SVG or high-DPI (600DPI-grade) PNG directly from the plot SVG node.
 */

function serializeSvg(svgElement: SVGSVGElement): string {
  const clone = svgElement.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  // Remove interactive crosshair/selection overlays if present
  clone.querySelectorAll('[data-export-ignore="true"]').forEach((el) => el.remove());
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
}

export function downloadSvg(svgElement: SVGSVGElement, fileBaseName: string): void {
  const svgString = serializeSvg(svgElement);
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileBaseName}.svg`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function svgToHighDpiPngDataUrl(
  svgElement: SVGSVGElement,
  scale = 4,
  bgColor = '#FFFFFF'
): Promise<string> {
  const viewBox = svgElement.viewBox.baseVal;
  const width = viewBox && viewBox.width > 0 ? viewBox.width : svgElement.clientWidth || 960;
  const height = viewBox && viewBox.height > 0 ? viewBox.height : svgElement.clientHeight || 600;

  const svgString = serializeSvg(svgElement);
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (e) => reject(e);
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function downloadHighDpiPng(
  svgElement: SVGSVGElement,
  fileBaseName: string,
  bgColor = '#FFFFFF'
): Promise<void> {
  // 4x scale on ~960px SVG gives ~3840px wide print-ready 600DPI journal figure
  const dataUrl = await svgToHighDpiPngDataUrl(svgElement, 4, bgColor);
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `${fileBaseName}_600dpi.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
