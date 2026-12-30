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
