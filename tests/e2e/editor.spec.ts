import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('homepage has a crawler-readable Components V2 embed and a working editor', async ({
  page,
}) => {
  const response = await page.request.get('/', { headers: { 'User-Agent': 'Discordbot/2.0' } });
  expect(response.status()).toBe(200);
  const body = await response.text();
  const match =
    /<script id="discord:component-embed" type="application\/json">([\s\S]*?)<\/script>/.exec(body);
  expect(match).not.toBeNull();
  const payload = JSON.parse(match![1]);
  expect(payload.component.type).toBe(17);
  expect(payload.component.components.at(-1).components[0].url).toBe('http://127.0.0.1:5173/');
  expect(body).toContain('property="og:type" content="website"');
  await page.goto('/');
  await expect(page.locator('.editor-panel')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Discord 官方文件' })).toHaveAttribute(
    'href',
    'https://docs.discord.com/developers/link-previews/component-embeds',
  );
  await expect(page.getByRole('button', { name: '生成短連結', exact: true })).toBeEnabled();
});

test('English locale persists, preserves authored content, and supports management', async ({
  page,
}) => {
  await page.goto('/?lang=en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(
    page.getByRole('button', { name: 'Generate short link', exact: true }),
  ).toBeEnabled();
  await page.getByLabel('Text content', { exact: true }).first().fill('Do not translate this');

  const language = page.locator('.language-select select');
  await language.selectOption('zh-Hant');
  await expect(page.getByRole('button', { name: '生成短連結', exact: true })).toBeVisible();
  await expect(page.getByLabel('文字內容', { exact: true }).first()).toHaveValue(
    'Do not translate this',
  );
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hant');
  await expect(page.getByLabel('文字內容', { exact: true }).first()).toHaveValue(
    'Do not translate this',
  );

  await page.locator('.language-select select').selectOption('en');
  await page
    .locator('.component-palette')
    .getByRole('button', { name: 'Text', exact: true })
    .click();
  await expect(page.getByLabel('Text content', { exact: true }).last()).toHaveValue(
    'Write your content here…',
  );

  await page.getByRole('button', { name: 'Generate short link', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Card created successfully');
  const managerUrl = await page
    .getByRole('textbox', { name: 'Private management link', exact: true })
    .inputValue();
  const manager = new URL(managerUrl);
  manager.searchParams.set('lang', 'en');
  await page.goto(manager.toString());
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toBeEnabled();
  await expect(page.getByLabel('Text content', { exact: true }).first()).toHaveValue(
    'Do not translate this',
  );
  await page.getByRole('button', { name: 'Delete this link', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm delete', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Short link deleted');
});

test('visual editing, reorder, duplicate, draft restore, JSON roundtrip and invalid import', async ({
  page,
}) => {
  await page.goto('/');
  await page
    .getByLabel('文字內容', { exact: true })
    .fill('## Browser test\n**Bold** and ||secret||');
  await expect(page.locator('.discord-card')).toContainText('Browser test');
  await expect(page.locator('.text-spoiler')).toHaveText('secret');
  await page.getByRole('button', { name: '複製元件 1', exact: true }).click();
  await expect(page.locator('.component-block')).toHaveCount(5);
  await page.getByRole('button', { name: '下移元件 2', exact: true }).click();
  await page.getByRole('button', { name: '刪除元件 3', exact: true }).click();
  await expect(page.locator('.component-block')).toHaveCount(4);
  await page.reload();
  await expect(page.getByLabel('文字內容', { exact: true })).toHaveValue(
    '## Browser test\n**Bold** and ||secret||',
  );
  await page.getByRole('tab', { name: 'JSON', exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Component JSON' });
  const payload = JSON.parse(await editor.inputValue());
  payload.component.components[0].content = '# JSON roundtrip';
  await editor.fill(JSON.stringify(payload));
  await expect(page.locator('.discord-card')).toContainText('JSON roundtrip');
  await page.getByRole('tab', { name: '視覺編輯', exact: true }).click();
  await expect(page.getByLabel('文字內容', { exact: true })).toHaveValue('# JSON roundtrip');
  await page.getByRole('tab', { name: 'JSON', exact: true }).click();
  await editor.fill('{broken');
  await expect(page.getByRole('button', { name: '生成短連結', exact: true })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Component JSON' })).toHaveValue('{broken');
  await expect(page.locator('.validation')).toContainText('JSON 格式有誤');
});

test('all component fields, CDN prefix and JSON export', async ({ page }) => {
  await page.route('https://dccdngen.avianjay.sbs/**', (route) => route.fulfill({ status: 404 }));
  await page.goto('/');
  await page
    .locator('.component-palette')
    .getByRole('button', { name: '圖文區塊', exact: true })
    .click();
  await page
    .getByLabel('縮圖網址', { exact: false })
    .fill('https://cdn.discordapp.com/attachments/test.png?ex=abc');
  await page.getByLabel('圖片替代文字').click();
  await expect(page.getByLabel('縮圖網址', { exact: false })).toHaveValue(
    'https://dccdngen.avianjay.sbs/https://cdn.discordapp.com/attachments/test.png?ex=abc',
  );
  await page.getByLabel('圖片替代文字').fill('Thumbnail');
  await page.getByRole('button', { name: '新增段落' }).click();
  await expect(page.getByLabel('區塊文字 2')).toBeVisible();
  await page
    .locator('.component-palette')
    .getByRole('button', { name: '媒體相簿', exact: true })
    .click();
  await page
    .getByLabel('媒體網址', { exact: false })
    .fill('https://media.discordapp.net/attachments/clip.mp4');
  await page.getByLabel('媒體替代文字').click();
  await expect(page.getByLabel('媒體網址', { exact: false })).toHaveValue(
    'https://media.discordapp.net/attachments/clip.mp4',
  );
  await page.getByLabel('隱藏媒體（Spoiler）').check();
  await page
    .locator('.component-palette')
    .getByRole('button', { name: '分隔線', exact: true })
    .click();
  await page.getByLabel('上下間距').selectOption('2');
  await page
    .locator('.component-palette')
    .getByRole('button', { name: '按鈕列', exact: true })
    .click();
  await page.getByLabel('按鈕文字').fill('My button');
  await page.getByRole('tab', { name: 'JSON', exact: true }).click();
  const payload = JSON.parse(await page.getByLabel('Component JSON').inputValue());
  expect(payload.component.components[4].accessory.media.url).toMatch(
    /^https:\/\/dccdngen\.avianjay\.sbs\/https:\/\/cdn\.discordapp\.com/,
  );
  expect(payload.component.components[5].items[0].media.url).toBe(
    'https://media.discordapp.net/attachments/clip.mp4',
  );
  expect(payload.component.components[6].spacing).toBe(2);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '匯出', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('component-embed.json');
  await page.locator('input[type=file]').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{bad'),
  });
  await expect(page.locator('.validation')).toContainText('JSON 格式有誤');
});

test('copies safe website HTML from the current visual or JSON design without publishing', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.route('https://dccdngen.avianjay.sbs/**', (route) => route.fulfill({ status: 404 }));
  await page.goto('/');
  const content = '中文 ✨ </ScRiPt><script>alert(1)</script><!-- <script> & > "quoted"';
  await page.getByLabel('文字內容', { exact: true }).fill(content);
  const copyButton = page.getByRole('button', { name: '複製網站嵌入碼', exact: true });
  await copyButton.click();
  await expect(page.getByRole('status')).toContainText('已複製');
  const copied = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
  expect(copied).toMatch(
    /^<script id="discord:component-embed" type="application\/json">[\s\S]*<\/script>$/,
  );
  const embedded = await page.evaluate((code) => {
    const doc = new DOMParser().parseFromString(
      `<!doctype html><html><head>${code}</head><body><p>My website</p></body></html>`,
      'text/html',
    );
    return {
      scriptCount: doc.scripts.length,
      payload: JSON.parse(doc.getElementById('discord:component-embed')!.textContent!),
      body: doc.body.innerHTML,
    };
  }, copied);
  expect(embedded.scriptCount).toBe(1);
  expect(embedded.payload.component.components[0].content).toBe(content);
  expect(embedded.body).toBe('<p>My website</p>');
  await page.getByText('查看嵌入碼', { exact: true }).click();
  const codeField = page.getByRole('textbox', { name: '網站嵌入碼', exact: true });
  await expect(codeField).toHaveValue(copied);

  // Self-hosted embeds only require valid components, not short-link metadata.
  await page.locator('.settings-block').first().locator('summary').click();
  await page.getByLabel('預覽標題', { exact: true }).fill('');
  await expect(page.getByRole('button', { name: '生成短連結', exact: true })).toBeDisabled();
  await expect(copyButton).toBeEnabled();
  await page.getByRole('tab', { name: 'JSON', exact: true }).click();
  const editor = page.getByRole('textbox', { name: 'Component JSON' });
  expect(embedded.payload).toEqual(JSON.parse(await editor.inputValue()));
  const payload = {
    component: {
      type: 17,
      components: [
        { type: 10, content: 'Latest JSON design' },
        {
          type: 12,
          items: [{ media: { url: 'https://cdn.discordapp.com/attachments/test.png?ex=a&hm=b' } }],
        },
      ],
    },
  };
  await editor.fill(JSON.stringify(payload));
  await copyButton.click();
  const updated = (await page.evaluate(() => navigator.clipboard.readText())).replace(
    /\r\n/g,
    '\n',
  );
  const match = /<script[^>]*>([\s\S]*)<\/script>/.exec(updated)!;
  expect(JSON.parse(match[1])).toEqual({
    component: {
      ...payload.component,
      components: [
        payload.component.components[0],
        {
          type: 12,
          items: [
            {
              media: {
                url: 'https://dccdngen.avianjay.sbs/https://cdn.discordapp.com/attachments/test.png?ex=a&hm=b',
              },
            },
          ],
        },
      ],
    },
  });
  await expect(codeField).toHaveValue(updated);
  for (const invalid of ['{broken', '{"component":{"type":17,"components":[]}}']) {
    await editor.fill(invalid);
    await expect(copyButton).toBeDisabled();
    await expect(codeField).toHaveValue('');
  }
  await editor.fill(JSON.stringify(payload));
  await page.getByRole('tab', { name: '視覺編輯', exact: true }).click();
  await page.getByLabel('文字內容', { exact: true }).fill('');
  await expect(copyButton).toBeDisabled();
  await expect(codeField).toHaveValue('');
});

test('embed copy failure selects the code for manual copying on mobile in either language', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          throw new Error('Clipboard unavailable');
        },
      },
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: '即時預覽', exact: true }).click();
  await page.getByRole('button', { name: '複製網站嵌入碼', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('已選取嵌入碼');
  await expect(page.getByRole('textbox', { name: '網站嵌入碼', exact: true })).toBeFocused();
  await page.locator('.language-select select').selectOption('en');
  await page.getByRole('button', { name: 'Copy website embed code', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('selected for manual copying');
  const codeField = page.getByRole('textbox', { name: 'Website embed code', exact: true });
  await expect(codeField).toBeFocused();
  expect(
    await codeField.evaluate((el: HTMLTextAreaElement) => ({
      start: el.selectionStart,
      end: el.selectionEnd,
      length: el.value.length,
    })),
  ).toEqual({
    start: 0,
    end: (await codeField.inputValue()).length,
    length: (await codeField.inputValue()).length,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('publish, crawl without JavaScript, copy, save manager link, update and delete', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.getByRole('button', { name: '生成短連結', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Discord Embed Debugger' })).toHaveAttribute(
    'href',
    'https://discord.com/developers/embeds',
  );
  await page.getByRole('button', { name: '複製短連結', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('已複製');
  const shareUrl = await page.getByLabel('公開短連結').inputValue();
  const managerUrl = await page
    .getByRole('textbox', { name: '私人管理連結', exact: true })
    .inputValue();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '保存管理連結', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('forma-management.txt');
  const crawler = await page.request.get(shareUrl, { headers: { 'User-Agent': 'Discordbot/2.0' } });
  expect(crawler.status()).toBe(200);
  expect(await crawler.text()).toContain('id="discord:component-embed" type="application/json"');
  const noJs = await context.browser()!.newContext({ javaScriptEnabled: false });
  const publicPage = await noJs.newPage();
  await publicPage.goto(shareUrl + '?lang=en');
  await expect(publicPage.locator('.user-content-notice')).toHaveText(
    'This page contains user-created content.',
  );
  await expect(publicPage.locator('.discord-card')).toContainText('把好點子，分享出去。');
  await noJs.close();
  await page.goto(managerUrl);
  await expect(page.getByLabel('文字內容', { exact: true })).toBeEnabled();
  await page.getByLabel('文字內容', { exact: true }).fill('## Updated in browser');
  await page.getByRole('button', { name: '儲存變更', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await (await page.request.get(shareUrl)).text()).toContain('Updated in browser');
  await page.getByRole('button', { name: '關閉發布結果' }).click();
  await page.getByRole('button', { name: '刪除此連結', exact: true }).click();
  await page.getByRole('button', { name: '保留連結', exact: true }).click();
  expect((await page.request.get(shareUrl)).status()).toBe(200);
  await page.getByRole('button', { name: '刪除此連結', exact: true }).click();
  await page.getByRole('button', { name: '確認刪除', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('已刪除');
  expect((await page.request.get(shareUrl)).status()).toBe(404);
});

test('mobile workspace switches panels without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.editor-panel')).toBeVisible();
  await expect(page.locator('.preview-panel')).toBeHidden();
  await page.getByRole('button', { name: '即時預覽', exact: true }).click();
  await expect(page.locator('.preview-panel')).toBeVisible();
  await expect(page.locator('.editor-panel')).toBeHidden();
  await expect(page.getByRole('button', { name: '生成短連結', exact: true })).toBeEnabled();
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(fits).toBe(true);
  await page.getByRole('button', { name: '編輯設計', exact: true }).click();
  await expect(page.getByLabel('文字內容', { exact: true })).toBeVisible();
  await page.locator('.language-select select').selectOption('en');
  await expect(page.getByRole('button', { name: 'Edit design', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('unfinished visual drafts survive reload without losing components', async ({ page }) => {
  await page.goto('/');
  await page
    .locator('.component-palette')
    .getByRole('button', { name: '媒體相簿', exact: true })
    .click();
  await page.getByLabel('媒體網址', { exact: true }).fill('https://');
  await expect(page.getByRole('button', { name: '生成短連結', exact: true })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole('tab', { name: '視覺編輯', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.locator('.component-block')).toHaveCount(5);
  await page.locator('.component-block').last().locator('.component-select').click();
  await expect(page.getByLabel('媒體網址', { exact: true })).toHaveValue('https://');
});

test('drag and drop reordering of components', async ({ page }) => {
  await page.goto('/');
  const blocks = page.locator('.component-block');
  await expect(blocks).toHaveCount(4);
  await expect(blocks.nth(0)).toContainText('文字');
  await expect(blocks.nth(1)).toContainText('分隔線');

  // Drag component 1 (Divider) to above component 0 (Text)
  const handle1 = blocks.nth(1).locator('.drag-handle');
  await handle1.dragTo(blocks.nth(0));

  await expect(blocks.nth(0)).toContainText('分隔線');
  await expect(blocks.nth(1)).toContainText('文字');
});

test('measures the final embed and blocks oversized JSON until corrected', async ({ page }) => {
  await page.goto('/?lang=en');
  await page.getByRole('tab', { name: 'JSON', exact: true }).click();
  const input = page.getByLabel('Component JSON');
  const publish = page.getByRole('button', { name: 'Generate short link', exact: true });
  const copy = page.getByRole('button', { name: 'Copy website embed code' });
  const save = page.getByRole('button', { name: 'Export', exact: true });
  const payload = {
    component: { type: 17, components: [{ type: 10, content: '卡'.repeat(1000) }] },
  };
  await input.fill(JSON.stringify(payload));
  await expect(page.locator('.validation')).toContainText('3000 bytes');
  for (const button of [publish, copy, save]) await expect(button).toBeDisabled();
  await page.getByRole('tab', { name: 'Visual editor' }).click();
  const content = page.getByLabel('Text content', { exact: true });
  await expect(content).toHaveValue('卡'.repeat(1000));
  await content.fill('中文 & < > 🌱');
  await expect(copy).toBeEnabled();
  await page.getByRole('tab', { name: 'JSON', exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
  const json = await readFile(await download.path(), 'utf8');
  const bytes = Buffer.byteLength(json);
  expect(JSON.parse(json)).toEqual(JSON.parse(await input.inputValue()));
  await expect(page.locator('.embed-usage')).toContainText(`${bytes} / 3000 bytes`);
  const script = await page.locator('.embed-export textarea').inputValue();
  expect(script).toBe(
    `<script id="discord:component-embed" type="application/json">${json}</script>`,
  );
  await expect(publish).toBeEnabled();
});

test('shares gallery slots between the palette, duplicate and add-media controls', async ({
  page,
}) => {
  await page.route('https://example.com/**', (route) => route.fulfill({ status: 404 }));
  await page.goto('/');
  const gallery = (n: number) => ({
    type: 12,
    items: Array(n).fill({ media: { url: 'https://example.com/p.jpg' } }),
  });
  await page.getByRole('tab', { name: 'JSON', exact: true }).click();
  await page.getByLabel('Component JSON').fill(
    JSON.stringify({
      component: { type: 17, components: [gallery(2), gallery(8)] },
    }),
  );
  await page.getByRole('tab', { name: '視覺編輯' }).click();
  const addGallery = page.locator('.component-palette').getByRole('button', { name: '媒體相簿' });
  const addMedia = page.getByRole('button', { name: /新增圖片或影片/ });
  const duplicate = page.getByRole('button', { name: '複製元件 1', exact: true });
  for (const button of [addGallery, addMedia, duplicate]) await expect(button).toBeDisabled();
  await page.locator('.component-block').first().locator('.remove-nested').last().click();
  await expect(page.locator('.embed-usage')).toContainText('相簿合計 9 / 10');
  for (const button of [addGallery, addMedia, duplicate]) await expect(button).toBeEnabled();
  await duplicate.click();
  await expect(addGallery).toBeDisabled();
  await expect(page.getByRole('button', { name: '生成短連結', exact: true })).toBeEnabled();
});

test('a legacy management link opens with over-limit content intact', async ({ page }) => {
  const text = '舊'.repeat(1000);
  await page.route('**/api/links/OldLink123*', (route) =>
    route.fulfill({
      json: {
        design: {
          schemaVersion: 1,
          title: 'Legacy',
          description: '',
          component: { type: 17, components: [{ type: 10, content: text }] },
        },
      },
    }),
  );
  await page.goto('/manage/OldLink123#token=' + 'a'.repeat(43));
  const content = page.getByLabel('文字內容', { exact: true });
  await expect(content).toHaveValue(text);
  await expect(page.getByRole('button', { name: '刪除此連結' })).toBeEnabled();
  const save = page.getByRole('button', { name: '儲存變更' });
  await expect(save).toBeDisabled();
  await content.fill('修正後');
  await expect(save).toBeEnabled();
});

test('restores newly supported button IDs from the JSON draft instead of a stale preview', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'JSON', exact: true }).click();
  await page.evaluate(() => {
    const key = 'forma:draft:v1';
    const draft = JSON.parse(localStorage.getItem(key)!);
    draft.mode = 'json';
    draft.raw = JSON.stringify({
      component: {
        type: 17,
        components: [
          {
            type: 1,
            components: [
              { type: 2, id: 42, style: 5, label: 'Restored button', url: 'https://example.com' },
            ],
          },
        ],
      },
    });
    localStorage.setItem(key, JSON.stringify(draft));
  });
  await page.reload();
  await expect(page.locator('.discord-card')).toContainText('Restored button');
  await page.getByRole('tab', { name: '視覺編輯' }).click();
  await page.getByRole('button', { name: '複製元件 1', exact: true }).click();
  await page.getByRole('tab', { name: 'JSON', exact: true }).click();
  const { component } = JSON.parse(await page.getByLabel('Component JSON').inputValue());
  expect(component.components[0].components[0].id).toBe(42);
  expect(component.components[1].components[0]).not.toHaveProperty('id');
  await expect(page.getByRole('button', { name: '生成短連結', exact: true })).toBeEnabled();
});
