import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { FlowingerCanvas } from '../FlowingerCanvas.tsx';
import { exportCanvasToSvg, printCanvas, printDocument, printLayout } from '../pro/export.ts';
import { ViewportPortal } from '../ViewportPortal.tsx';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const MM = 96 / 25.4;

describe('printLayout', () => {
  it('turns A4 to a wide diagram, fits it in proportion, and centres it', () => {
    const l = printLayout({ x: 100, y: 50, width: 960, height: 400 }, { padding: 20 });
    expect(l.orientation).toBe('landscape');
    expect(l.paper).toEqual({ width: 297, height: 210 });
    expect(l.page.width).toBeCloseTo(277 * MM);
    expect(l.page.height).toBeCloseTo(190 * MM);
    // 1000 × 440 with its padding; the width is what limits it.
    expect(l.scale).toBeCloseTo(l.page.width / 1000);
    expect(l.pages).toHaveLength(1);
    const [p] = l.pages;
    // The diagram's left edge (x 100, less 20 of padding) lands at the page's left.
    expect(p!.x + 80 * l.scale).toBeCloseTo(0);
    // And it is centred top to bottom.
    expect(p!.y + 30 * l.scale).toBeCloseTo((l.page.height - 440 * l.scale) / 2);
  });

  it('keeps a tall diagram portrait, and takes a paper size, orientation and margin', () => {
    expect(printLayout({ x: 0, y: 0, width: 300, height: 900 }).orientation).toBe('portrait');
    const forced = printLayout({ x: 0, y: 0, width: 300, height: 900 }, { paper: 'Letter', orientation: 'landscape', margin: 0 });
    expect(forced.paper).toEqual({ width: 279.4, height: 215.9 });
    expect(forced.page.width).toBeCloseTo(279.4 * MM);
    expect(printLayout({ x: 0, y: 0, width: 10, height: 10 }, { paper: { width: 100, height: 100 }, margin: 5 }).page.width).toBeCloseTo(90 * MM);
  });

  it('spreads a poster over pages, each showing its own part of one scaled diagram', () => {
    const one = printLayout({ x: 0, y: 0, width: 2000, height: 1400 }, { orientation: 'landscape' });
    const four = printLayout({ x: 0, y: 0, width: 2000, height: 1400 }, { orientation: 'landscape', pages: [2, 2] });
    expect(four.pages.map((p) => [p.column, p.row])).toEqual([[0, 0], [1, 0], [0, 1], [1, 1]]);
    expect(four.scale).toBeCloseTo(one.scale * 2);
    expect(four.pages[1]!.x).toBeCloseTo(four.pages[0]!.x - four.page.width);
    expect(four.pages[2]!.y).toBeCloseTo(four.pages[0]!.y - four.page.height);
  });
});

describe('printDocument and printCanvas', () => {
  const draw = () =>
    render(
      <div style={{ ['--flowinger-text' as string]: 'rgb(1, 2, 3)' }}>
        <FlowingerCanvas nodes={[{ id: 'a', position: { x: 0, y: 0 }, data: { label: 'Hello <b>' } }]} />
      </div>,
    );

  it('lays the diagram on paper, a section a page, with the theme and its title', () => {
    const { container } = draw();
    const html = printDocument(container.firstElementChild as HTMLElement, { pages: [3, 1], title: 'Plan & <draft>', margin: 12 });
    expect(html).toContain('<title>Plan &amp; &lt;draft&gt;</title>');
    expect(html).toMatch(/@page \{ size: \d+(\.\d+)?mm \d+(\.\d+)?mm; margin: 12mm; \}/);
    expect(html).toContain('--flowinger-text: rgb(1, 2, 3);');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const pages = doc.querySelectorAll('.flowinger-print-page');
    expect(pages).toHaveLength(3);
    // Every page holds the diagram, untransformed, under its own transform.
    for (const page of pages) {
      expect(page.querySelector('.flowinger-print-diagram')?.getAttribute('style')).toMatch(/translate\(.+\) scale\(.+\)/);
      expect(page.querySelector('.react-flow__node')?.textContent).toContain('Hello <b>');
    }
  });

  it('lets nothing it is given, nor the page\'s own styles, out of its style sheets', () => {
    const out = '</STYLE><script>bad()</script>';
    const sheet = document.createElement('style');
    sheet.textContent = `.x::after { content: "${out}"; }`;
    document.head.append(sheet);
    try {
      const { container } = draw();
      const root = container.firstElementChild as HTMLElement;
      const computed = window.getComputedStyle.bind(window);
      vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
        const style = computed(el, pseudo);
        const read = style.getPropertyValue.bind(style);
        style.getPropertyValue = (name) => (name === '--flowinger-text' ? `"${out}"` : read(name));
        return style;
      });
      const html = printDocument(root, {
        backgroundColor: `red; } ${out}`,
        margin: `5mm; } ${out}` as unknown as number, // plain JavaScript can
      });
      expect(html).toContain('bad()'); // the page's own rule is there, as text
      const doc = new DOMParser().parseFromString(html, 'text/html');
      expect(doc.querySelectorAll('script')).toHaveLength(0);
      expect(doc.querySelectorAll('style')).toHaveLength(2);
      expect(doc.body.children).toHaveLength(1);
      expect(html).toContain('background: transparent;'); // not a colour
    } finally {
      sheet.remove();
    }
  });

  it('exports an SVG that nothing it is given adds markup to, as a file or put in a page', async () => {
    const out = '"/></STYLE><script>bad()</script><rect fill="red';
    const sheet = document.createElement('style');
    sheet.textContent = `.x::after { content: '${out}'; }`;
    document.head.append(sheet);
    try {
      const { container } = draw();
      const computed = window.getComputedStyle.bind(window);
      vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
        const style = computed(el, pseudo);
        const read = style.getPropertyValue.bind(style);
        style.getPropertyValue = (name) => (name === '--flowinger-text' ? `'${out}'` : read(name));
        return style;
      });
      const svg = await exportCanvasToSvg(container.firstElementChild as HTMLElement, {
        backgroundColor: out,
        width: `300${out}` as unknown as number, // plain JavaScript can
      });
      for (const type of ['image/svg+xml', 'text/html'] as const) {
        const doc = new DOMParser().parseFromString(svg, type);
        expect(doc.querySelector('parsererror')).toBeNull();
        expect(doc.querySelectorAll('script')).toHaveLength(0);
        expect(doc.querySelector('rect')?.getAttribute('fill')).toBe(out);
        expect(doc.querySelector('.react-flow__node')?.textContent).toContain('Hello <b>');
      }
    } finally {
      sheet.remove();
    }
  });

  it('prints on the background it is given', () => {
    const { container } = draw();
    const root = container.firstElementChild as HTMLElement;
    expect(printDocument(root, { backgroundColor: 'rgb(4, 5, 6)' })).toContain('background: rgb(4, 5, 6);');
    expect(printDocument(root)).toContain('background: transparent;');
  });

  it('leaves out what is marked flowinger-no-export, as the export does', async () => {
    const { container } = render(
      <FlowingerCanvas nodes={[{ id: 'a', position: { x: 0, y: 0 }, data: { label: 'Kept' } }]}>
        <ViewportPortal>
          <div className="flowinger-no-export">Overlay</div>
        </ViewportPortal>
      </FlowingerCanvas>,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.textContent).toContain('Overlay');
    const printed = printDocument(root);
    expect(printed).toContain('Kept');
    expect(printed).not.toContain('Overlay');
    const svg = await exportCanvasToSvg(root, { includeStyles: false });
    expect(svg).toContain('Kept');
    expect(svg).not.toContain('Overlay');
  });

  it('is an error without a canvas', () => {
    expect(() => printDocument(null)).toThrow(/container element is null/);
    expect(() => printDocument(document.createElement('div'))).toThrow(/no canvas/);
  });

  it('prints from a hidden frame, then takes the frame away', async () => {
    vi.useFakeTimers();
    const { container } = draw();
    const printed = vi.fn();
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string, opts?: ElementCreationOptions) => {
      const el = create(tag, opts);
      if (tag === 'iframe') {
        // jsdom has no print: stand one in once the frame has a window.
        queueMicrotask(() => {
          if ((el as HTMLIFrameElement).contentWindow) (el as HTMLIFrameElement).contentWindow!.print = printed;
        });
      }
      return el;
    });
    const done = printCanvas(container.firstElementChild as HTMLElement);
    // Nothing to load, so it prints at once.
    await vi.advanceTimersByTimeAsync(10);
    await done;
    expect(printed).toHaveBeenCalledTimes(1);
    const frame = document.querySelector('iframe');
    expect(frame?.getAttribute('aria-hidden')).toBe('true');
    expect(frame?.contentDocument?.querySelectorAll('.flowinger-print-page')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(document.querySelector('iframe')).toBeNull();
  });
});
