import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import * as f from '../fixtures';

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#5865f2"/></svg>';
test.beforeEach(async ({ context }) => {
  for (const host of ['https://example.com/**', 'https://dccdngen.avianjay.sbs/**'])
    await context.route(host, (route) =>
      route.fulfill({ contentType: 'image/svg+xml', body: svg }),
    );
});

const card = (page: Page) => page.locator('.discord-card');
const button = (scope: Page | Locator, name: string | RegExp) =>
  scope.getByRole('button', { name, exact: true });
async function load(page: Page, ...components: unknown[]) {
  await page.getByRole('tab', { name: 'JSON', exact: true }).click();
  await page.getByLabel('Component JSON').fill(JSON.stringify(f.payload(...components)));
  await page.getByRole('tab', { name: '視覺編輯' }).click();
}
async function readComponents(page: Page) {
  await page.getByRole('tab', { name: 'JSON', exact: true }).click();
  const { component } = JSON.parse(await page.getByLabel('Component JSON').inputValue());
  await page.getByRole('tab', { name: '視覺編輯' }).click();
  return component.components;
}

test('builds a Collapsible visually with every legal child type', async ({ page }) => {
  await page.goto('/');
  await load(page, f.text('Intro'));
  await button(page, '折疊區塊').click();
  await page.getByLabel('折疊標題').fill('更新內容');
  await page.getByLabel('折疊描述').fill('兩位新英雄');
  await expect(page.getByLabel('預設展開')).toBeChecked();

  const palette = page.getByRole('group', { name: '新增元件到折疊項目 2.1' });
  await expect(palette.getByRole('button')).toHaveText([
    '文字',
    '圖文區塊',
    '媒體相簿',
    '分隔線',
    '按鈕列',
  ]);
  for (const name of ['圖文區塊', '媒體相簿', '分隔線', '按鈕列'])
    await button(palette, name).click();
  await expect(page.getByLabel('按鈕文字')).toHaveValue('開啟連結');

  await button(page, /^新增折疊項目/).click();
  await page.getByLabel('折疊標題').last().fill('修正項目');
  await button(page, '上移折疊項目 2.2').click();
  await button(page, '複製折疊項目 2.1').click();
  await button(page, '刪除折疊項目 2.1').click();
  await button(page, '上移元件 2.2.5').click();
  await button(page, '刪除元件 2.2.3').click();
  await button(page, '複製元件 2.2.1').click();

  const [, collapsible] = await readComponents(page);
  expect(collapsible.items.map((item: { label: string }) => item.label)).toEqual([
    '修正項目',
    '更新內容',
  ]);
  expect(collapsible.items[1]).toMatchObject({ description: '兩位新英雄', expanded: true });
  expect(collapsible.items[1].components.map((c: { type: number }) => c.type)).toEqual([
    10, 10, 9, 1, 14,
  ]);
  // The empty thumbnail URL blocks publishing and is marked on every block that contains it.
  await expect(button(page, '生成短連結')).toBeDisabled();
  await expect(page.locator('.component-issue')).toHaveCount(3);
});

test('preview items expand independently and ignore Markdown in titles', async ({ page }) => {
  await page.goto('/');
  await load(
    page,
    f.collapsible(
      { ...f.item(f.text('First body')), label: '**One**', expanded: true },
      { ...f.item(f.text('Second body')), label: 'Two' },
    ),
  );
  const items = card(page).locator('.discord-collapsible > details');
  await expect(items.first().locator('.collapsible-label')).toHaveText('**One**');
  await expect(page.getByText('First body', { exact: true })).toBeVisible();
  await expect(card(page).getByText('Second body')).toBeHidden();
  await items.nth(1).locator('summary').click();
  await expect(card(page).getByText('Second body')).toBeVisible();
  await expect(card(page).getByText('First body')).toBeVisible();
  await items.first().locator('summary').press('Enter');
  await expect(card(page).getByText('First body')).toBeHidden();
  await expect(card(page).getByText('Second body')).toBeVisible();
  // Typing in the editor re-renders the preview without resetting what the author toggled.
  await button(page, /^折疊項目 02/).click();
  await page.getByLabel('折疊標題').fill('Second title');
  await expect(card(page).getByText('Second body')).toBeVisible();
  await expect(card(page).getByText('First body')).toBeHidden();
  // What the reader toggled follows the item, not its position.
  await button(page, '上移折疊項目 1.2').click();
  await expect(card(page).locator('.collapsible-label').first()).toHaveText('Second title');
  await expect(card(page).getByText('Second body')).toBeVisible();
  await expect(card(page).getByText('First body')).toBeHidden();
});

test('drags across levels, opens closed targets and refuses illegal nesting', async ({ page }) => {
  // Synthetic drags don't scroll, so keep every target inside the viewport.
  await page.setViewportSize({ width: 1440, height: 1800 });
  await page.goto('/');
  await load(
    page,
    f.text('Alpha'),
    f.collapsible({ ...f.item(f.text('Beta')), label: 'Target' }),
    f.collapsible(),
  );
  const top = page.locator('.component-list').first().locator('> .component-block');
  const handle = (block: Locator) => block.locator('.drag-handle').first();
  const types = async () =>
    (await readComponents(page)).map((c: { type: number }) => c.type).join();

  // Real drags fire dragover continuously, so approach each target in small steps.
  const dragOver = async (block: Locator) => {
    const box = (await block.locator('.component-toolbar').first().boundingBox())!;
    await page.mouse.move(box.x + 90, box.y + 24, { steps: 4 });
    await page.mouse.move(box.x + 94, box.y + 18, { steps: 4 });
  };

  // Hovering a closed Collapsible opens it, so its items become reachable mid-drag.
  await handle(top.nth(0)).hover();
  await page.mouse.down();
  await dragOver(top.nth(1));
  const target = page.locator('.nested-block', { hasText: 'Target' }).first();
  await expect(target).toBeVisible();
  await dragOver(target);
  await expect(target).toHaveClass(/drop-into/);
  await page.mouse.up();
  let components = await readComponents(page);
  expect(components.map((c: { type: number }) => c.type)).toEqual([24, 24]);
  expect(components[0].items[0].components).toEqual([f.text('Beta'), f.text('Alpha')]);

  // Dragging back out to the card.
  const nested = page.locator('.nested-block .nested-block', { hasText: 'Alpha' });
  await handle(nested).dragTo(top.nth(0), { targetPosition: { x: 90, y: 4 } });
  components = await readComponents(page);
  expect(components[0]).toEqual(f.text('Alpha'));
  expect(await types()).toBe('10,24,24');

  // A Collapsible dropped on an item never lands inside it.
  await expect(target).toBeVisible();
  await handle(top.nth(2)).hover();
  await page.mouse.down();
  await dragOver(target);
  await expect(page.locator('.drop-into')).toHaveCount(0);
  await expect(top.nth(1)).toHaveClass(/drop-above/);
  await page.mouse.up();
  components = await readComponents(page);
  expect(JSON.stringify(components[1])).not.toContain('Target');
  expect(components[2].items[0].components).toEqual([f.text('Beta')]);
  await expect(button(page, '生成短連結')).toBeEnabled();
});

test('merges a row by dropping its only button before the first one of the next row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1800 });
  await page.goto('/');
  await load(page, f.row({ ...f.button, label: 'Only' }), f.row({ ...f.button, label: 'First' }));
  const toolbar = (text: string) =>
    page.locator('.nested-block', { hasText: text }).locator('.component-toolbar');
  await toolbar('Only').locator('.drag-handle').hover();
  await page.mouse.down();
  const next = (await button(page, /^按鈕列 02/).boundingBox())!;
  await page.mouse.move(next.x + 60, next.y + 12, { steps: 4 });
  await page.mouse.move(next.x + 64, next.y + 14, { steps: 4 });
  await expect(toolbar('First')).toBeVisible();
  const first = (await toolbar('First').boundingBox())!;
  await page.mouse.move(first.x + 60, first.y + 10, { steps: 4 });
  await page.mouse.move(first.x + 64, first.y + 4, { steps: 4 });
  await expect(page.locator('.nested-block', { hasText: 'First' })).toHaveClass(/drop-above/);
  await page.mouse.up();
  const rows = await readComponents(page);
  expect(rows).toHaveLength(1);
  expect(rows[0].components.map((b: { label: string }) => b.label)).toEqual(['Only', 'First']);
});

test('edits an Overflow Menu in a row and opens it in the preview', async ({ page }) => {
  await page.goto('/');
  await load(page, f.row());
  await button(page, /^新增更多選單/).click();
  await page.getByLabel('群組標題').fill('更多操作');
  await page.getByLabel('項目名稱').fill('安裝教學');
  await page.getByLabel('項目描述').fill('五分鐘完成');
  await page.getByLabel('目的網址').fill('https://example.com/guide');
  await page.getByText('Emoji 與狀態').click();
  await page.getByLabel('Emoji', { exact: true }).fill('📘');

  await button(page, '新增群組').click();
  await page.getByLabel('項目名稱').last().fill('已下架');
  await page.getByText('Emoji 與狀態').last().click();
  await page.getByLabel('停用選單項目').last().check();
  const [row] = await readComponents(page);
  expect(row.components[1]).toEqual({
    type: 25,
    groups: [
      {
        label: '更多操作',
        components: [
          {
            type: 26,
            style: 3,
            label: '安裝教學',
            description: '五分鐘完成',
            url: 'https://example.com/guide',
            emoji: { name: '📘' },
          },
        ],
      },
      {
        components: [
          {
            type: 26,
            style: 3,
            label: '已下架',
            url: 'https://example.com',
            disabled: true,
          },
        ],
      },
    ],
  });

  const trigger = button(card(page), '開啟更多選單');
  const menu = page.locator('.discord-menu');
  await expect(menu).toBeHidden();
  await trigger.click();
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('group', { name: '更多操作' })).toContainText('五分鐘完成');
  const link = menu.getByRole('link', { name: /安裝教學/ });
  await expect(link).toHaveAttribute('href', 'https://example.com/guide');
  await expect(link).toHaveAttribute('rel', 'noreferrer');
  const disabled = menu.getByRole('link', { name: /已下架/ });
  await expect(disabled).toHaveAttribute('aria-disabled', 'true');
  await expect(disabled).not.toHaveAttribute('href');
  // It sits next to its button and escapes the clipped preview frame.
  const [from, to] = [(await trigger.boundingBox())!, (await menu.boundingBox())!];
  expect(Math.abs(to.x - from.x)).toBeLessThan(4);
  expect(Math.abs(to.y - from.y - from.height)).toBeLessThan(12);
  await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('uses a menu as a Section accessory, moves items between groups and caps them at 8', async ({
  page,
}) => {
  await page.goto('/');
  await load(page, f.section());
  await page.getByLabel('旁側配件').selectOption({ label: '更多選單' });
  const add = button(page, '新增選單項目');
  for (let i = 0; i < 6; i++) await add.first().click();
  await button(page, '新增群組').click();
  await expect(page.getByText('選單項目 8/8')).toBeVisible();
  for (const control of [add.first(), add.last(), button(page, '新增群組')])
    await expect(control).toBeDisabled();
  for (const name of ['複製選單群組 1.1', '複製選單項目 1.1.1', '複製選單項目 1.2.1'])
    await expect(button(page, name)).toBeDisabled();
  await expect(button(page, '刪除選單項目 1.2.1')).toBeDisabled();
  await expect(button(page, '生成短連結')).toBeEnabled();

  await page.getByLabel('項目名稱').last().fill('Moved');
  await page.getByLabel('移動到').last().selectOption({ label: '選單群組 1.1' });
  let [section] = await readComponents(page);
  expect(section.accessory.groups).toHaveLength(1);
  expect(section.accessory.groups[0].components.at(-1).label).toBe('Moved');
  await button(page, '上移選單項目 1.1.8').click();
  [section] = await readComponents(page);
  expect(section.accessory.groups[0].components[6].label).toBe('Moved');
  await button(page, '刪除選單項目 1.1.7').click();
  await expect(add).toBeEnabled();
  await button(card(page), '開啟更多選單').click();
  await expect(page.locator('.discord-menu').getByRole('link')).toHaveCount(7);
});

test('renders every thumbnail size and shrinks only responsive ones', async ({ page }) => {
  await page.goto('/');
  await load(page, f.section(), f.section({ type: 11, ...f.image, size: 2 }));
  const select = page.getByLabel('縮圖尺寸');
  const width = (index: number) =>
    card(page)
      .locator('.discord-thumbnail img')
      .nth(index)
      .evaluate((el) => el.getBoundingClientRect().width);
  const wide: number[] = [];
  const narrow: number[] = [];
  for (const size of ['0', '1', '2', '3', '4']) {
    await select.selectOption(size);
    await button(page, '寬版').click();
    wide.push(await width(0));
    await button(page, '窄版').click();
    narrow.push(await width(0));
  }
  expect(wide).toEqual([85, 85, 60, 60, 40]);
  expect(narrow).toEqual([60, 85, 40, 60, 40]);
  expect(await width(1)).toBe(40);
  let [section] = await readComponents(page);
  expect(section.accessory.size).toBe(4);
  await select.selectOption('0');
  [section] = await readComponents(page);
  expect(section.accessory).not.toHaveProperty('size');
});

test('keyboard reordering keeps focus on the moved component', async ({ page }) => {
  await page.goto('/');
  await load(page, ...['A', 'B', 'C', 'D'].map((content) => f.text(content)));
  await button(page, '下移元件 1').focus();
  await page.keyboard.press('Enter');
  await expect(button(page, '下移元件 2')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(button(page, '下移元件 3')).toBeFocused();
  await page.keyboard.press('Enter');
  // The arrow is disabled at the end of the list, so focus moves to the component itself.
  await expect(button(page, /^文字 04/)).toBeFocused();
  expect(await readComponents(page)).toEqual(['B', 'C', 'D', 'A'].map((c) => f.text(c)));
  await button(page, '刪除元件 4').click();
  await expect(button(page, /^文字 03/)).toBeFocused();
});

test('organizes nested content on a phone without dragging or overflowing', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/');
  await load(page, f.text('Alpha'), f.collapsible({ ...f.item(f.row(f.menu())), label: 'Target' }));
  await page.getByLabel('移動到').selectOption({ label: '折疊項目 2.1 · Target' });
  const moved = button(page, /^文字 02/);
  await expect(moved).toBeFocused();
  await expect(moved).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[aria-live="polite"]')).toHaveText('已將元件移動到位置 1.1.2');
  await button(page, '上移元件 1.1.2').click();
  await button(page, '刪除元件 1.1.1').click();
  await button(page, /^按鈕列 01/).click();
  await expect(page.getByLabel('項目名稱')).toBeVisible();
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(await fits()).toBe(true);
  // Every control in the deepest visible toolbar stays at least 24px wide.
  const sizes = await page
    .locator('.component-block .icon-button')
    .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().width));
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(24);

  await page.getByRole('button', { name: '即時預覽', exact: true }).click();
  await card(page).locator('summary').click();
  await button(card(page), '開啟更多選單').click();
  const box = (await page.locator('.discord-menu').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(await fits()).toBe(true);
});

test('nested designs survive drafts, export, publishing, no-JavaScript pages and management', async ({
  page,
  context,
}) => {
  await page.goto('/?lang=en');
  await page.locator('input[type=file]').setInputFiles({
    name: 'component-embed.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ component: f.showcase })),
  });
  await page.getByRole('tab', { name: 'Visual editor' }).click();
  await button(page, /^Collapsible 02/).click();
  await button(page, /^Collapsible item 01/).click();
  await page.getByLabel('Item title').fill('Restored <item>');
  await page.reload();
  await expect(card(page).locator('.collapsible-label').first()).toHaveText('Restored <item>');

  await page.getByRole('tab', { name: 'JSON', exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    button(page, 'Export').click(),
  ]);
  const exported = await readFile(await download.path(), 'utf8');
  expect(await page.locator('.embed-export textarea').inputValue()).toBe(
    `<script id="discord:component-embed" type="application/json">${exported}</script>`,
  );
  await button(page, 'Generate short link').click();
  const shareUrl = await page.getByLabel('Public short link').inputValue();
  const managerUrl = await page
    .getByRole('textbox', { name: 'Private management link', exact: true })
    .inputValue();
  const crawled = async () =>
    (
      await (
        await page.request.get(shareUrl, { headers: { 'User-Agent': 'Discordbot/2.0' } })
      ).text()
    ).match(/<script id="discord:component-embed"[^>]*>([\s\S]*?)<\/script>/)![1];
  expect(await crawled()).toBe(exported);
  expect(JSON.parse(exported).component.components[1].items[0]).toMatchObject({
    label: 'Restored <item>',
    expanded: true,
  });

  const noJs = await context.browser()!.newContext({ javaScriptEnabled: false });
  const publicPage = await noJs.newPage();
  await publicPage.goto(shareUrl + '?lang=en');
  await expect(publicPage.getByText('Bort', { exact: true })).toBeVisible();
  await expect(publicPage.getByText('Hidden fix list')).toBeHidden();
  await publicPage.locator('.discord-collapsible > details').nth(1).locator('summary').click();
  await expect(publicPage.getByText('Hidden fix list')).toBeVisible();
  await button(publicPage, 'Open overflow menu').first().click();
  await expect(publicPage.getByRole('link', { name: /Guide/ })).toHaveAttribute(
    'href',
    f.nestedUrls.gallery,
  );
  await publicPage.keyboard.press('Escape');
  await expect(publicPage.getByRole('link', { name: /Guide/ })).toBeHidden();
  await noJs.close();

  await page.goto(managerUrl);
  await button(page, /^Collapsible 02/).click();
  await button(page, /^Collapsible item 02/).click();
  await page.getByLabel('Item title').fill('Updated fixes');
  await button(page, 'Save changes').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(JSON.parse(await crawled()).component.components[1].items[1].label).toBe('Updated fixes');
  await button(page, 'Close publishing result').click();
  // Saving re-parses the design; the panel being edited stays open.
  await expect(page.getByLabel('Item title')).toHaveValue('Updated fixes');
  await button(page, 'Delete this link').click();
  await button(page, 'Confirm delete').click();
  await expect(page.getByRole('status')).toContainText('Short link deleted');
});

test('explains illegal JSON nesting and keeps the last valid preview', async ({ page }) => {
  await page.goto('/?lang=en');
  await page.getByRole('tab', { name: 'JSON', exact: true }).click();
  const input = page.getByLabel('Component JSON');
  await input.fill(JSON.stringify(f.payload(f.collapsible({ ...f.item(), label: 'Valid' }))));
  await expect(card(page)).toContainText('Valid');
  const cases: [unknown, string][] = [
    [f.collapsible(f.item(f.collapsible())), 'Type 24 is not allowed here'],
    [f.row(f.menu({ components: [f.menuItem({ style: 1 })] })), 'must use the link style'],
    [f.row(f.menu({ components: [f.menuItem({ custom_id: 'x' })] })), 'custom_id'],
    [{ type: 28, custom_id: 'x' }, 'Type 28 is not allowed here'],
  ];
  for (const [component, message] of cases) {
    await input.fill(JSON.stringify(f.payload(component)));
    await expect(page.locator('.validation')).toContainText(message);
    await expect(button(page, 'Generate short link')).toBeDisabled();
    await expect(button(page, 'Copy website embed code')).toBeDisabled();
    await expect(card(page)).toContainText('Valid');
  }
});
