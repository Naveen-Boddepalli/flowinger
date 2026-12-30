// flowinger/vanilla in a real browser, on e2e/app/vanilla.html: the gestures are its own code, not React's.
import { expect, test, type Page } from '@playwright/test';
import { appUrl, centre, drag, edge, node, view } from './helpers.ts';

const position = (page: Page, id: string) => page.evaluate((i) => window.flow.getNode(i)!.position, id);
const edges = (page: Page) => page.evaluate(() => window.flow.getEdges().map((e) => `${e.source}>${e.target}`));
const selected = (page: Page) => page.evaluate(() => window.flow.getNodes().filter((n) => n.selected).map((n) => n.id));
const handle = (page: Page, id: string, type: 'source' | 'target') =>
  page.locator(`[data-handletype="${type}"][data-nodeid="${id}"]`);

test.beforeEach(async ({ page }) => {
  await page.goto(appUrl('vanilla.html'));
  await expect(node(page, 'a')).toBeVisible();
});

test('drags a node with its edge, and the drag is not a click', async ({ page }) => {
  const before = await edge(page, 'ab').locator('.react-flow__edge-path').getAttribute('d');
  const from = await centre(node(page, 'a'));
  await drag(page, from, { x: from.x + 80, y: from.y + 40 });
  const at = await position(page, 'a');
  expect(at.x).toBeCloseTo(380, 0);
  expect(at.y).toBeCloseTo(140, 0);
  expect(await edge(page, 'ab').locator('.react-flow__edge-path').getAttribute('d')).not.toBe(before);
  expect(await page.evaluate(() => window.calls)).toEqual(['nodeDragStop']);
});

test('ends an edge on the handles it joins', async ({ page }) => {
  const from = await centre(handle(page, 'a', 'source'));
  const to = await centre(handle(page, 'b', 'target'));
  const path = await edge(page, 'ab').locator('.react-flow__edge-path').getAttribute('d');
  const numbers = path!.match(/-?[\d.]+/g)!.map(Number);
  expect(Math.abs(numbers[0]! - from.x)).toBeLessThan(6);
  expect(Math.abs(numbers[1]! - from.y)).toBeLessThan(6);
  expect(Math.abs(numbers.at(-2)! - to.x)).toBeLessThan(6);
  expect(Math.abs(numbers.at(-1)! - to.y)).toBeLessThan(6);
});

test('pans, and zooms about the pointer', async ({ page }) => {
  await drag(page, { x: 900, y: 500 }, { x: 850, y: 470 });
  const panned = await view(page);
  expect(panned.x).toBeCloseTo(-50, 0);
  expect(panned.y).toBeCloseTo(-30, 0);
  expect(await page.evaluate(() => window.calls)).toEqual([]); // a pan is not a click on the pane

  const at = { x: 700, y: 400 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.wheel(0, -200);
  await expect.poll(async () => (await view(page)).zoom).toBeGreaterThan(1);
  const v = await view(page);
  expect((at.x - v.x) / v.zoom).toBeCloseTo(at.x - panned.x, 0);
  expect((at.y - v.y) / v.zoom).toBeCloseTo(at.y - panned.y, 0);
});

test('connects by dragging, and by clicking one handle and then another', async ({ page }) => {
  await drag(page, await centre(handle(page, 'a', 'source')), await centre(handle(page, 'c', 'target')));
  await expect.poll(() => edges(page)).toEqual(['a>b', 'a>c']);
  await handle(page, 'c', 'source').click();
  await handle(page, 'b', 'target').click();
  await expect.poll(() => edges(page)).toEqual(['a>b', 'a>c', 'c>b']);
  // Let go over nothing: no edge.
  await drag(page, await centre(handle(page, 'b', 'source')), { x: 900, y: 600 });
  expect(await edges(page)).toHaveLength(3);
});

test('selects by a click, clears on the pane, and deletes a node with its edges', async ({ page }) => {
  await node(page, 'b').click();
  expect(await selected(page)).toEqual(['b']);
  await page.mouse.click(950, 100);
  expect(await selected(page)).toEqual([]);
  await node(page, 'b').click();
  await page.keyboard.press('Delete');
  await expect(node(page, 'b')).toHaveCount(0);
  expect(await edges(page)).toEqual([]);
  expect(await page.evaluate(() => window.calls)).toEqual(['nodeClick', 'paneClick', 'nodeClick', 'delete']);
});

test.describe('createControls and createMiniMap', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(appUrl('vanilla.html?panels'));
    await expect(node(page, 'a')).toBeVisible();
  });

  test('zooms, fits, and locks the canvas', async ({ page }) => {
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect.poll(async () => (await view(page)).zoom).toBeGreaterThan(1.1);
    await page.getByRole('button', { name: 'Fit view' }).click();
    const size = page.viewportSize()!;
    // The graph's middle — x 510, y 300 — in the pane's.
    await expect
      .poll(async () => {
        const v = await view(page);
        return Math.hypot(510 * v.zoom + v.x - size.width / 2, 300 * v.zoom + v.y - size.height / 2);
      })
      .toBeLessThan(2);

    const lock = page.getByRole('button', { name: 'Toggle interactivity' });
    await lock.click();
    await expect(lock).toHaveAttribute('aria-pressed', 'true');
    const was = await position(page, 'a');
    const from = await centre(node(page, 'a'));
    await drag(page, from, { x: from.x + 60, y: from.y });
    await node(page, 'b').click();
    expect(await position(page, 'a')).toEqual(was);
    expect(await selected(page)).toEqual([]);
    await lock.click();
    await node(page, 'b').click();
    expect(await selected(page)).toEqual(['b']);
  });

  test('shows the graph and moves the view to where the overview is pressed', async ({ page }) => {
    const map = page.getByRole('img', { name: 'Minimap' });
    await expect(map.locator('.flowinger-minimap-node')).toHaveCount(3);
    const at = await centre(map.locator('.flowinger-minimap-node').nth(2)); // c
    await page.mouse.click(at.x, at.y);
    const size = page.viewportSize()!;
    await expect
      .poll(async () => {
        const c = await centre(node(page, 'c'));
        return Math.hypot(c.x - size.width / 2, c.y - size.height / 2);
      })
      .toBeLessThan(12); // a pixel of the overview is several of the canvas
    const before = await view(page);
    await page.mouse.move(at.x, at.y);
    await page.mouse.wheel(0, -200);
    await expect.poll(async () => (await view(page)).zoom).toBeGreaterThan(before.zoom);
    expect(await page.evaluate(() => window.calls)).toEqual([]);
  });
});

test('draws a box with Shift held that selects what it holds, and pans without', async ({ page }) => {
  await page.keyboard.down('Shift');
  await page.mouse.move(270, 70);
  await page.mouse.down();
  await page.mouse.move(450, 520, { steps: 6 });
  await expect(page.locator('.react-flow__selection')).toBeVisible();
  const drawn = (await page.locator('.react-flow__selection').boundingBox())!;
  expect(drawn.width).toBeCloseTo(180, 0);
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(page.locator('.react-flow__selection')).toHaveCount(0);
  expect(await selected(page)).toEqual(['a', 'c']); // and the click that ends it does not clear them
  expect((await view(page)).x).toBe(0);
  await page.keyboard.press('Delete'); // the canvas has the keys
  await expect(node(page, 'a')).toHaveCount(0);
  await expect(node(page, 'b')).toBeVisible();
});

test("moves an edge's end to another handle, and leaves it where it was when dropped on nothing", async ({ page }) => {
  const at = await centre(edge(page, 'ab').locator('.react-flow__edge-interaction'));
  await page.mouse.click(at.x, at.y);
  const end = page.locator('.react-flow__edgeupdater-target');
  await expect(end).toBeVisible();
  await expect(page.locator('.react-flow__edgeupdater')).toHaveCount(2);
  await drag(page, await centre(end), await centre(handle(page, 'c', 'target')));
  await expect.poll(() => edges(page)).toEqual(['a>c']);
  expect(await page.evaluate(() => window.flow.getEdges()[0]!.id)).toBe('ab');
  await drag(page, await centre(end), { x: 900, y: 550 });
  expect(await edges(page)).toEqual(['a>c']);
  await page.mouse.click(950, 100);
  await expect(page.locator('.react-flow__edgeupdater')).toHaveCount(0);
});

test('works from the keyboard alone: into the graph, moving a node, and connecting two', async ({ page, browserName }) => {
  const tab = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
  await page.locator('.react-flow').focus();
  for (let i = 0; i < 4 && !(await node(page, 'a').evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press(tab);
  await expect(node(page, 'a')).toBeFocused();
  const was = await position(page, 'a');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  expect((await position(page, 'a')).x).toBeCloseTo(was.x + 5, 1);
  await expect(page.locator('.react-flow [aria-live]')).toContainText('Moved selected node right');
  await handle(page, 'a', 'source').focus();
  await page.keyboard.press('Enter');
  await handle(page, 'c', 'target').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => edges(page)).toEqual(['a>b', 'a>c']);
});

test('draws only what is in view of a thousand nodes, and more as it pans', async ({ page }) => {
  await page.evaluate(() => {
    window.flow.update({
      onlyRenderVisibleElements: true,
      nodes: Array.from({ length: 1000 }, (_, i) => ({
        id: `n${i}`,
        position: { x: (i % 40) * 200, y: Math.floor(i / 40) * 120 },
        width: 120,
        height: 50,
        data: { label: `${i}` },
      })),
      edges: Array.from({ length: 999 }, (_, i) => ({ id: `e${i}`, source: `n${i}`, target: `n${i + 1}` })),
    });
  });
  const count = () => page.locator('.react-flow__node').count();
  await expect.poll(count).toBeLessThan(200);
  await expect(node(page, 'n0')).toBeVisible();
  await expect(node(page, 'n999')).toHaveCount(0);
  await page.evaluate(() => void window.flow.setCenter(39 * 200, 24 * 120, { zoom: 1 }));
  await expect(node(page, 'n999')).toBeVisible();
  await expect(node(page, 'n0')).toHaveCount(0);
  expect(await count()).toBeLessThan(200);
});
