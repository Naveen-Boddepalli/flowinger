// flowinger/ui, /layout and /devtools in a real browser, on e2e/app/ui.html: what jsdom cannot see of them — a press
// that reaches the right element, capture, native clicks after a drag, and where things land.
import { expect, test, type Page } from '@playwright/test';
import { appUrl, centre, drag, node, view } from './helpers.ts';

const graph = (page: Page) => page.evaluate(() => window.graph);
const ids = async (page: Page) => (await graph(page)).nodes.map((n) => n.id);
const selected = async (page: Page) => (await graph(page)).nodes.filter((n) => n.selected).map((n) => n.id);

async function openUi(page: Page, query = ''): Promise<void> {
  await page.goto(appUrl(`ui.html${query}`));
  await expect(node(page, 'a')).toBeVisible();
}

/** Presses and moves through every point, as a hand draws. */
async function stroke(page: Page, points: [number, number][]): Promise<void> {
  const [first, ...rest] = points;
  await page.mouse.move(first![0], first![1]);
  await page.mouse.down();
  for (const [x, y] of rest) await page.mouse.move(x, y, { steps: 6 });
  await page.mouse.up();
}

test.describe('ContextMenu', () => {
  test('duplicates a node, leaves the copy selected, and the copy can be dragged at once', async ({ page }) => {
    await openUi(page);
    await node(page, 'a').click({ button: 'right' });
    const menu = page.getByRole('menu', { name: 'Context menu' });
    await expect(menu).toBeVisible();
    await menu.getByRole('menuitem', { name: 'Duplicate' }).click();
    await expect(menu).toBeHidden();
    await expect(node(page, 'a-copy')).toBeVisible();
    expect(await selected(page)).toEqual(['a-copy']);

    const from = await centre(node(page, 'a-copy'));
    await drag(page, from, { x: from.x + 100, y: from.y + 60 });
    const moved = (await graph(page)).nodes.find((n) => n.id === 'a-copy')!;
    expect(moved.position.x).toBeCloseTo(420, 0);
    expect(moved.position.y).toBeCloseTo(230, 0);
  });

  test('deletes an edge from its menu, and closes on a press outside', async ({ page }) => {
    await openUi(page);
    const line = page.locator('[data-testid="rf__edge-ac"] .react-flow__edge-interaction');
    const at = await centre(line);
    await page.mouse.click(at.x, at.y, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect.poll(async () => (await graph(page)).edges.map((e) => e.id)).toEqual(['ab']);

    await node(page, 'b').click({ button: 'right' });
    await expect(page.getByRole('menu')).toBeVisible();
    await page.mouse.click(900, 500);
    await expect(page.getByRole('menu')).toBeHidden();
  });

  test('keeps the menu inside the canvas in its corner', async ({ page }) => {
    await openUi(page);
    const size = page.viewportSize()!;
    await page.mouse.click(size.width - 6, size.height / 2, { button: 'right' });
    const menu = (await page.getByRole('menu').boundingBox())!;
    expect(menu.x + menu.width).toBeLessThanOrEqual(size.width);
  });
});

test.describe('NodePalette', () => {
  test('drops a node under the pointer, wherever the view is', async ({ page }) => {
    await openUi(page);
    await drag(page, { x: 850, y: 550 }, { x: 800, y: 520 }); // pan first
    await drag(page, await centre(page.getByRole('button', { name: 'Add Task' })), { x: 750, y: 480 });
    await expect(node(page, 'default-1')).toBeVisible();
    const at = await centre(node(page, 'default-1'));
    // Its middle, give or take what a node is guessed to be before it is measured.
    expect(Math.abs(at.x - 750)).toBeLessThan(40);
    expect(Math.abs(at.y - 480)).toBeLessThan(25);
    expect(await ids(page)).toHaveLength(4); // the click after the drag adds no second one
  });

  test('adds with a click and with Enter, and not when dropped off the canvas or let go with Escape', async ({ page }) => {
    await openUi(page);
    const item = page.getByRole('button', { name: 'Add Task' });
    await item.click();
    await expect.poll(async () => (await ids(page)).length).toBe(4);
    await item.press('Enter');
    await expect.poll(async () => (await ids(page)).length).toBe(5);

    const from = await centre(item);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(700, 500, { steps: 5 });
    await expect(page.locator('.flowinger-ui-palette-ghost')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.flowinger-ui-palette-ghost')).toHaveCount(0);
    await page.mouse.up();
    expect(await ids(page)).toHaveLength(5);
  });
});

test('LassoSelection takes what it is drawn round, and the selection stays', async ({ page }) => {
  await openUi(page, '?tool=lasso');
  await stroke(page, [[280, 130], [440, 130], [440, 470], [280, 470], [280, 140]]);
  await expect.poll(() => selected(page)).toEqual(['a', 'c']);
  expect((await graph(page)).edges.filter((e) => e.selected).map((e) => e.id)).toEqual(['ac']);
  expect((await view(page)).x).toBe(0); // it did not pan
});

test('FreehandDraw makes a stroke a node where it was drawn', async ({ page }) => {
  await openUi(page, '?tool=draw');
  await stroke(page, [[500, 300], [560, 340], [620, 300]]);
  const made = page.locator('.react-flow__node-freehand');
  await expect(made).toHaveCount(1);
  const at = (await made.boundingBox())!;
  expect(Math.abs(at.x + at.width / 2 - 560)).toBeLessThan(6);
  expect(Math.abs(at.y + at.height / 2 - 320)).toBeLessThan(6);
});

test('Eraser deletes the nodes and edges it passes over', async ({ page }) => {
  await openUi(page, '?tool=erase');
  await stroke(page, [[560, 100], [660, 175], [760, 250]]);
  await expect.poll(() => ids(page)).toEqual(['a', 'c']);
  expect((await graph(page)).edges.map((e) => e.id)).toEqual(['ac']);
});

test('NodeSearch goes to a node and selects it, with the keyboard alone', async ({ page }) => {
  await openUi(page);
  const search = page.getByRole('combobox', { name: 'Search nodes' });
  await search.fill('step');
  await expect(page.getByRole('option')).toHaveCount(3);
  await search.press('ArrowDown');
  await search.press('Enter');
  await expect.poll(() => selected(page)).toEqual(['b']);
  const size = page.viewportSize()!;
  await expect.poll(async () => Math.abs((await centre(node(page, 'b'))).x - size.width / 2)).toBeLessThan(5);
  await expect(page.getByRole('option')).toHaveCount(0);
  await search.press('Backspace'); // in the box, not the graph
  expect(await ids(page)).toEqual(['a', 'b', 'c']);
});

test('ZoomSlider zooms by its buttons and slider, and says where it is', async ({ page }) => {
  await openUi(page);
  const slider = page.getByRole('slider', { name: 'Zoom' });
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => (await view(page)).zoom).toBeGreaterThan(1);
  await slider.focus();
  await slider.press('Home');
  await expect.poll(async () => (await view(page)).zoom).toBe(0.5);
  await expect(slider).toHaveAttribute('aria-valuetext', '50%');
  await page.getByRole('button', { name: 'Reset zoom to 100%' }).click();
  await expect.poll(async () => (await view(page)).zoom).toBe(1);
});

test('Rulers follow the view and take no press', async ({ page }) => {
  await openUi(page);
  const rulers = page.locator('.flowinger-ui-rulers');
  const before = await rulers.textContent();
  await drag(page, { x: 850, y: 10 }, { x: 750, y: 60 }); // begun on the top ruler
  expect((await view(page)).x).toBeCloseTo(-100, 0);
  expect(await rulers.textContent()).not.toBe(before);
});

test('useAutoLayout lays out measured nodes, fits them, and tidies up on demand', async ({ page }) => {
  await openUi(page, '?layout');
  const xs = async () => Object.fromEntries((await graph(page)).nodes.map((n) => [n.id, n.position.x]));
  await expect.poll(async () => (await xs()).b === (await xs()).c).toBe(true); // both a rank after a
  const laid = await xs();
  expect(laid.b).toBeGreaterThan(laid.a! + 120);
  // Fitted to where the layout put them, not to where they were: fitting again changes nothing.
  await page.waitForTimeout(300);
  const fitted = await view(page);
  await page.getByRole('button', { name: 'Fit now' }).click();
  await page.waitForTimeout(50);
  expect(await view(page)).toEqual(fitted);

  const from = await centre(node(page, 'b'));
  await drag(page, from, { x: from.x, y: from.y + 80 });
  const moved = (await graph(page)).nodes.find((n) => n.id === 'b')!.position;
  await page.waitForTimeout(100);
  expect((await graph(page)).nodes.find((n) => n.id === 'b')!.position).toEqual(moved); // a hand's move is left alone
  await page.getByRole('button', { name: 'Tidy up' }).click();
  await expect.poll(async () => (await graph(page)).nodes.find((n) => n.id === 'b')!.position).not.toEqual(moved);
});

test('DevTools shows the view, each node and the changes, and lets the canvas be used', async ({ page }) => {
  await openUi(page, '?devtools');
  await expect(page.locator('.flowinger-devtools-viewport')).toHaveText('x 0 · y 0 · zoom 1');
  await expect(page.locator('.flowinger-devtools-node')).toHaveCount(3);
  await expect(page.locator('.flowinger-devtools-node').first()).toContainText('120 × 50');
  const from = await centre(node(page, 'c'));
  await drag(page, from, { x: from.x + 50, y: from.y });
  await expect(page.locator('.flowinger-devtools-changes')).toContainText('node position c');
  await expect(page.locator('.flowinger-devtools-node').nth(2)).toContainText('x 350');
});
