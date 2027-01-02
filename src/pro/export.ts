export interface ExportOptions {
  /** Background color to render behind canvas. Default 'transparent'. */
  backgroundColor?: string;
  /** Padding in pixels around exported diagram bounds. Default 20. */
  padding?: number;
  /** Scale factor for high-resolution rendering (PNG and other raster formats). Default 2. */
  pixelRatio?: number;
  /**
   * Export width in pixels. By default the image is as wide as the whole diagram plus `padding`, at the
   * scale it is drawn at 1:1; give a `width` and/or `height` and the diagram is scaled to fit inside.
   */
  width?: number;
  /** Export height in pixels. See `width`. */
  height?: number;
  /**
   * Which elements to keep: return true to include. Default: all but panels, controls and anything with the class
   * `flowinger-no-export` (the dev tools' cards and the eraser's outlines have it; give it to an overlay of yours).
   */
  filter?: (element: HTMLElement | SVGElement) => boolean;
  /**
   * Copy the page's style sheets into the image, so nodes styled by class — not inline — are drawn the way
   * they are on the page. An image cannot load a page's stylesheets itself. Cross-origin sheets the browser
   * will not let a script read are skipped. Default true.
   */
  includeStyles?: boolean;
}

export interface ExportPngOptions extends ExportOptions {
  /** Output image format mime-type. Default 'image/png'. */
  mimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
  /** Quality between 0 and 1 (applies to jpeg/webp). Default 1.0. */
  quality?: number;
}

/** The custom properties the library's own components read; a theme sets them on an ancestor. */
const THEME_VARIABLES = [
  '--flowinger-border',
  '--flowinger-edge',
  '--flowinger-mask',
  '--flowinger-radius',
  '--flowinger-selected',
  '--flowinger-surface',
  '--flowinger-surface-raised',
  '--flowinger-text',
  '--flowinger-text-dim',
];

/** What the viewport layer is scaled by: `translate(Xpx, Ypx) scale(Z)`, or the matrix the browser rewrites it to. */
function scaleOf(el: HTMLElement): number {
  const inline = /scale\(\s*(-?[\d.]+(?:e-?\d+)?)/.exec(el.style.transform);
  if (inline) return Number(inline[1]) || 1;
  const matrix = /matrix\(\s*(-?[\d.]+(?:e-?\d+)?)/.exec(getComputedStyle(el).transform);
  return matrix ? Number(matrix[1]) || 1 : 1;
}

/**
 * What is drawn, as a box in graph units: the union of its nodes, edges and edge labels, read back from where the
 * browser put them through the viewport's own pan and zoom. Null when nothing is drawn.
 */
function drawnBounds(viewport: HTMLElement): { x: number; y: number; width: number; height: number } | null {
  const origin = viewport.getBoundingClientRect();
  const zoom = scaleOf(viewport);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const parts = viewport.querySelectorAll('.react-flow__node, .react-flow__edge, .react-flow__edgelabel-renderer > *');
  for (const part of Array.from(parts)) {
    const r = part.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue; // not drawn: hidden, or not laid out
    minX = Math.min(minX, (r.left - origin.left) / zoom);
    minY = Math.min(minY, (r.top - origin.top) / zoom);
    maxX = Math.max(maxX, (r.right - origin.left) / zoom);
    maxY = Math.max(maxY, (r.bottom - origin.top) / zoom);
  }
  return Number.isFinite(minX) ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : null;
}

/**
 * What the export and print keep by default: not panels or controls, and not what is marked
 * `flowinger-no-export` — the dev tools' cards, the eraser's outlines, an overlay of your own.
 */
function keepInExport(el: HTMLElement | SVGElement): boolean {
  return !el.classList.contains('react-flow__panel') && !el.classList.contains('flowinger-controls') && !el.classList.contains('flowinger-no-export');
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** CSS as a `<style>`'s text: nothing in it, a string or a comment say, ends the element. */
const inStyle = (css: string) => css.replace(/<\/(?=style)/gi, '<\\/');

/** The `--flowinger-*` variables as the container resolves them, as declarations to set on a copy elsewhere. */
function themeOf(container: HTMLElement): string {
  const computed = getComputedStyle(container);
  return THEME_VARIABLES.flatMap((name) => {
    const value = computed.getPropertyValue(name).trim();
    return value === '' ? [] : [`${name}: ${value};`];
  }).join(' ');
}

/** The page's style rules as text, for the image to carry; sheets a script may not read are left out. */
function pageStyles(): string {
  let css = '';
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) css += `${rule.cssText}\n`;
    } catch {
      // A cross-origin sheet: the browser does not let a script read its rules.
    }
  }
  return css.replaceAll(']]>', ']]]]><![CDATA[>');
}

/**
 * Serializes the diagram of a Flowinger or React Flow canvas into a standalone SVG string: *all* of it, whatever
 * the pan and zoom show, at 1:1 unless `width` / `height` say otherwise. Zero dependencies.
 *
 * It is the page's own DOM drawn into the image (an SVG `<foreignObject>`), so what an image cannot load — a
 * `<img>`, a web font — is not there: use a `data:` URL for an image you need in the export.
 */
export async function exportCanvasToSvg(
  container: HTMLElement | null,
  options: ExportOptions = {},
): Promise<string> {
  if (!container) throw new Error('flowinger export: container element is null');

  const {
    backgroundColor = 'transparent',
    padding = 20,
    includeStyles = true,
    filter = keepInExport,
  } = options;

  const viewport = container.querySelector<HTMLElement>('.flowinger-viewport, .react-flow__viewport');
  if (!viewport) throw new Error('flowinger export: no canvas inside the container');

  const bounds = drawnBounds(viewport) ?? { x: 0, y: 0, width: 1, height: 1 };
  const bw = Math.max(1, bounds.width);
  const bh = Math.max(1, bounds.height);

  // At 1:1 the image is the diagram and its padding; given a size, the diagram is scaled to fit inside it.
  let width = Math.ceil(bw + padding * 2);
  let height = Math.ceil(bh + padding * 2);
  let scale = 1;
  if (options.width !== undefined || options.height !== undefined) {
    // Numbers, whatever plain JavaScript passes: they are written into the image.
    width = Number(options.width ?? width) || width;
    height = Number(options.height ?? height) || height;
    scale = Math.min(Math.max(1, width - padding * 2) / bw, Math.max(1, height - padding * 2) / bh);
  }
  // Where the diagram's top-left goes: centred in the image.
  const tx = (width - bw * scale) / 2 - bounds.x * scale;
  const ty = (height - bh * scale) / 2 - bounds.y * scale;

  const clone = viewport.cloneNode(true) as HTMLElement;
  clone.style.transform = `translate(${String(tx)}px, ${String(ty)}px) scale(${String(scale)})`;
  clone.style.pointerEvents = 'auto';
  clone.querySelectorAll<HTMLElement | SVGElement>('*').forEach((el) => {
    if (!filter(el)) el.remove();
  });

  // The theme is set on an ancestor of the canvas, which the image does not have: carry what it resolves to.
  const theme = escapeHtml(themeOf(container));

  const html = new XMLSerializer().serializeToString(clone);
  const styles = includeStyles ? `<style><![CDATA[${inStyle(pageStyles())}]]></style>` : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}">
    <rect width="100%" height="100%" fill="${escapeHtml(backgroundColor)}" />
    <foreignObject x="0" y="0" width="${String(width)}" height="${String(height)}">
      <div xmlns="http://www.w3.org/1999/xhtml" style="position: relative; width: ${String(width)}px; height: ${String(height)}px; overflow: hidden; ${theme}">
        ${styles}
        ${html}
      </div>
    </foreignObject>
  </svg>`;
}

/**
 * Exports a Flowinger or React Flow canvas to a PNG Data URL using HTML5 Canvas rasterization.
 */
export async function exportCanvasToPng(
  container: HTMLElement | null,
  options: ExportPngOptions = {},
): Promise<string> {
  const svgString = await exportCanvasToSvg(container, options);
  const { pixelRatio = 2, mimeType = 'image/png', quality = 1.0 } = options;

  return new Promise<string>((resolve, reject) => {
    if (typeof window === 'undefined' || typeof Image === 'undefined') {
      return reject(new Error('flowinger export: PNG export requires browser DOM environment'));
    }

    const img = new Image();
    // A data: URL, not a blob: URL — a canvas drawn from an SVG with a foreignObject is tainted by some
    // browsers when it comes from a blob, which makes `toDataURL` throw.
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width * pixelRatio;
        canvas.height = img.height * pixelRatio;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          return reject(new Error('flowinger export: failed to get 2d canvas context'));
        }

        ctx.scale(pixelRatio, pixelRatio);
        if (options.backgroundColor && options.backgroundColor !== 'transparent') {
          ctx.fillStyle = options.backgroundColor;
          ctx.fillRect(0, 0, img.width, img.height);
        }
        ctx.drawImage(img, 0, 0);

        const dataUrl = canvas.toDataURL(mimeType, quality);
        resolve(dataUrl);
      } catch (err) {
        reject(err);
      }
    };

    img.onerror = (err) => {
      reject(new Error(`flowinger export: failed to rasterize SVG to image: ${String(err)}`));
    };

    img.src = url;
  });
}

/**
 * Helper to download an exported SVG or PNG data URL directly to the user's browser.
 */
export function downloadFile(dataUrl: string, filename: string): void {
  if (typeof document === 'undefined') return;

  const a = document.createElement('a');
  a.download = filename;
  a.href = dataUrl;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/** Paper sizes in millimetres, portrait. */
const PAPER = {
  A4: { width: 210, height: 297 },
  A3: { width: 297, height: 420 },
  Letter: { width: 215.9, height: 279.4 },
  Legal: { width: 215.9, height: 355.6 },
} as const;

const PX_PER_MM = 96 / 25.4;

export interface PrintOptions {
  /** `'A4'` (default), `'A3'`, `'Letter'`, `'Legal'`, or `{ width, height }` in millimetres. */
  paper?: keyof typeof PAPER | { width: number; height: number };
  /** `'auto'` (default) turns the paper to the diagram's shape. */
  orientation?: 'auto' | 'portrait' | 'landscape';
  /** The page's margin, in millimetres. Default 10. */
  margin?: number;
  /**
   * Spread the diagram over pages, `[columns, rows]`, to print it large and tape it together — a poster. Default
   * `[1, 1]`: one page.
   */
  pages?: [number, number];
  /** Room round the diagram, in pixels of the diagram. Default 20. */
  padding?: number;
  /** The printout's title: what the print dialog and a saved PDF are called. Default the page's title. */
  title?: string;
  /** Default `'transparent'`: the paper. */
  backgroundColor?: string;
  /** As for `exportCanvasToSvg`. */
  filter?: (element: HTMLElement | SVGElement) => boolean;
  includeStyles?: boolean;
}

/** One printed page: what part of the scaled diagram it shows. */
export interface PrintPage {
  column: number;
  row: number;
  /** The diagram's transform on this page: `translate(x, y) scale(scale)`, in CSS pixels. */
  x: number;
  y: number;
}

export interface PrintLayout {
  /** The paper, turned, in millimetres. */
  paper: { width: number; height: number };
  orientation: 'portrait' | 'landscape';
  /** The printable area of one page, in CSS pixels. */
  page: { width: number; height: number };
  /** How the diagram is scaled to fill the pages, kept in proportion. */
  scale: number;
  pages: PrintPage[];
}

/**
 * Where a diagram of these bounds goes on paper: the paper turned to it, the scale that fits it to the pages
 * (in proportion, centred), and what each page shows. What `printCanvas` prints; yours, to preview a printout.
 */
export function printLayout(
  bounds: { x: number; y: number; width: number; height: number },
  options: Pick<PrintOptions, 'paper' | 'orientation' | 'margin' | 'pages' | 'padding'> = {},
): PrintLayout {
  const { paper = 'A4', orientation = 'auto', margin = 10, pages = [1, 1], padding = 20 } = options;
  const base = typeof paper === 'string' ? PAPER[paper] : paper;
  const [columns, rows] = [Math.max(1, Math.floor(pages[0])), Math.max(1, Math.floor(pages[1]))];
  const w = Math.max(1, bounds.width) + padding * 2;
  const h = Math.max(1, bounds.height) + padding * 2;
  const wide = Math.max(base.width, base.height);
  const tall = Math.min(base.width, base.height);
  const turned =
    orientation === 'landscape' || (orientation === 'auto' && w / columns > h / rows)
      ? { width: wide, height: tall }
      : { width: tall, height: wide };
  const page = {
    width: (turned.width - margin * 2) * PX_PER_MM,
    height: (turned.height - margin * 2) * PX_PER_MM,
  };
  const scale = Math.min((page.width * columns) / w, (page.height * rows) / h);
  // The diagram's top-left on the whole sheet, centred.
  const left = (page.width * columns - w * scale) / 2 + (padding - bounds.x) * scale;
  const top = (page.height * rows - h * scale) / 2 + (padding - bounds.y) * scale;
  const out: PrintPage[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      out.push({ column, row, x: left - column * page.width, y: top - row * page.height });
    }
  }
  return {
    paper: turned,
    orientation: turned.width > turned.height ? 'landscape' : 'portrait',
    page,
    scale,
    pages: out,
  };
}

/** A colour as the browser reads it, so that it is only ever a colour; transparent if it is not one. */
function colorOf(value: string): string {
  const { style } = document.createElement('div');
  style.backgroundColor = value;
  return style.backgroundColor || 'transparent';
}

/**
 * The document `printCanvas` prints: the whole diagram (wherever the view is) laid out on paper, a page per
 * `<section>`. For a print preview of your own, or to print some other way.
 */
export function printDocument(container: HTMLElement | null, options: PrintOptions = {}): string {
  if (!container) throw new Error('flowinger print: container element is null');
  const {
    padding = 20,
    backgroundColor = 'transparent',
    includeStyles = true,
    filter = keepInExport,
  } = options;
  const margin = Number(options.margin ?? 10) || 0; // a number, whatever plain JavaScript passes
  const viewport = container.querySelector<HTMLElement>('.flowinger-viewport, .react-flow__viewport');
  if (!viewport) throw new Error('flowinger print: no canvas inside the container');

  const bounds = drawnBounds(viewport) ?? { x: 0, y: 0, width: 1, height: 1 };
  const layout = printLayout(bounds, { ...options, margin, padding });
  const clone = viewport.cloneNode(true) as HTMLElement;
  clone.querySelectorAll<HTMLElement | SVGElement>('*').forEach((el) => {
    if (!filter(el)) el.remove();
  });
  // The view's own pan and zoom come off: each page sets where the diagram is on it.
  clone.style.transform = 'none';
  clone.style.pointerEvents = 'none';
  const html = new XMLSerializer().serializeToString(clone);
  const { width, height } = layout.page;
  // As much room as the canvas gave the diagram, or as it reaches: a node sized by its content lays out as it
  // does on screen, not squeezed to the copy's edge.
  const room = {
    width: String(Math.ceil(Math.max(container.clientWidth, bounds.x + bounds.width + padding, 1))),
    height: String(Math.ceil(Math.max(container.clientHeight, bounds.y + bounds.height + padding, 1))),
  };
  const sections = layout.pages
    .map((p) => {
      const transform = `translate(${String(p.x)}px, ${String(p.y)}px) scale(${String(layout.scale)})`;
      return `<section class="flowinger-print-page" data-column="${String(p.column)}" data-row="${String(p.row)}"><div class="flowinger-print-diagram" style="width: ${room.width}px; height: ${room.height}px; transform: ${transform}">${html}</div></section>`;
    })
    .join('\n');
  const title = escapeHtml(options.title ?? document.title);
  const styles = includeStyles ? inStyle(pageStyles()) : '';
  const sheet = `
  @page { size: ${String(layout.paper.width)}mm ${String(layout.paper.height)}mm; margin: ${String(margin)}mm; }
  html, body { margin: 0; padding: 0; background: ${colorOf(backgroundColor)}; }
  body { ${themeOf(container)} -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .flowinger-print-page { position: relative; overflow: hidden; width: ${String(width)}px; height: ${String(height)}px;
    break-after: page; page-break-after: always; }
  .flowinger-print-page:last-child { break-after: auto; page-break-after: auto; }
  .flowinger-print-diagram { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
`.replace(/</g, '\\3c '); // CSS's own escape: only a string given to it could hold one
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${title}</title>
<style>${styles}</style>
<style>${sheet}</style></head>
<body>${sections}</body></html>`;
}

/**
 * Prints the whole diagram — not just what is in view — fitted to the paper, or spread over `pages` as a poster.
 * Opens the browser's print dialog (where it can also be saved as a PDF) on a copy, so the canvas is not
 * disturbed; resolves when the dialog closes.
 *
 * ```ts
 * await printCanvas(wrapperEl, { paper: 'A4', title: 'Order pipeline' });
 * await printCanvas(wrapperEl, { paper: 'A4', pages: [2, 2] }); // a poster on four sheets
 * ```
 *
 * As for the export, a copy of the page's DOM is printed: style sheets come with it, and the theme set on an
 * ancestor of the canvas.
 */
export async function printCanvas(container: HTMLElement | null, options: PrintOptions = {}): Promise<void> {
  const doc = printDocument(container, options);
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position: fixed; right: 0; bottom: 0; width: 0; height: 0; border: 0; visibility: hidden;';
  document.body.appendChild(frame);
  try {
    const win = frame.contentWindow;
    const target = frame.contentDocument;
    if (!win || !target) throw new Error('flowinger print: the browser gave no frame to print from');
    target.open();
    target.write(doc);
    target.close();
    // Whatever the copy loads — a web font, an image — before it is printed.
    await Promise.race([
      Promise.all([
        target.fonts?.ready,
        ...Array.from(target.images, (img) =>
          img.complete
            ? null
            : new Promise((done) => {
                img.addEventListener('load', done);
                img.addEventListener('error', done);
              }),
        ),
      ]),
      new Promise((done) => setTimeout(done, 2000)),
    ]);
    win.focus();
    win.print();
  } finally {
    // print() returns once the dialog is closed; some browsers return at once and print what is there.
    setTimeout(() => frame.remove(), 1000);
  }
}
