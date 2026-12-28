import { describe, expect, it } from 'vitest';
import {
  CDN_PREFIX,
  countComponents,
  countGalleryItems,
  designSchema,
  draftDesignSchema,
  duplicateNode,
  getLocalizedSchemas,
  initialDesign,
  issuesFrom,
  localizedParseOptions,
  normalizeMediaUrl,
  payloadSchema,
} from '../src/shared/design';
import {
  embedByteLength,
  renderComponentEmbed,
  serializeComponentEmbed,
} from '../src/shared/embed';
import * as f from './fixtures';

const payload = (components: unknown[]) => ({ component: { type: 17, components } });
describe('Discord payload validation', () => {
  it('accepts the complete supported read-only subset', () => {
    const value = payload([
      { type: 10, content: '# Hello' },
      {
        type: 9,
        components: [{ type: 10, content: 'Caption' }],
        accessory: { type: 11, media: { url: 'https://example.com/a.png' }, spoiler: true },
      },
      {
        type: 9,
        components: [{ type: 10, content: 'Link' }],
        accessory: { type: 2, style: 5, url: 'https://example.com', emoji: { name: '✨' } },
      },
      { type: 12, items: [{ media: { url: 'https://example.com/a.mp4' } }] },
      { type: 14, spacing: 2, divider: false },
      {
        type: 1,
        components: [
          { type: 2, style: 5, label: 'Link', url: 'https://example.com', disabled: true },
        ],
      },
    ]);
    expect(payloadSchema.safeParse(value).success).toBe(true);
  });
  it('counts root, children, row buttons and section accessories (40/41 boundary)', () => {
    const sections = Array.from({ length: 13 }, () => ({
      type: 9,
      components: [{ type: 10, content: 'x' }],
      accessory: { type: 2, style: 5, url: 'https://example.com', label: 'x' },
    }));
    const valid = payloadSchema.parse(payload(sections));
    expect(countComponents(valid.component)).toBe(40);
    expect(
      payloadSchema.safeParse(payload([...sections, { type: 10, content: '41' }])).success,
    ).toBe(false);
  });
  it('preserves link button IDs and only clears component IDs on duplication', () => {
    const button = { type: 2, id: 42, style: 5, emoji: { id: '42' }, url: 'https://example.com' };
    const row = { type: 1, id: 13, components: [button] };
    const section = {
      type: 9,
      components: [{ type: 10, content: 'Link', id: 0 }],
      accessory: { ...button, id: 0 },
    };
    const value = payload([row, section]);
    const parsed = payloadSchema.parse(value);
    expect(parsed).toEqual(value);
    const copy = duplicateNode(parsed.component.components[0]);
    expect(copy).not.toHaveProperty('id');
    expect(copy).not.toHaveProperty('components.0.id');
    expect(copy).toMatchObject({ components: [{ emoji: { id: '42' } }] });
    expect(parsed).toEqual(value);
    expect(payloadSchema.safeParse(payload([row, copy, section])).success).toBe(true);
    expect(payloadSchema.safeParse(payload([row, { ...section, accessory: button }])).success).toBe(
      false,
    );
    expect(
      payloadSchema.safeParse(payload([{ ...section, accessory: { ...button, id: '42' } }]))
        .success,
    ).toBe(false);
  });
  it.each(['custom_id', 'sku_id', 'extra'])('rejects forbidden button field %s', (key) => {
    expect(
      payloadSchema.safeParse(
        payload([
          {
            type: 1,
            components: [{ type: 2, style: 5, label: 'x', url: 'https://example.com', [key]: 123 }],
          },
        ]),
      ).success,
    ).toBe(false);
  });
  it.each([
    [{ type: 11, media: { url: 'https://example.com/a.png' } }],
    [{ type: 17, components: [{ type: 10, content: 'nested' }] }],
    [{ type: 3, custom_id: 'select' }],
    [{ type: 1, components: [{ type: 10, content: 'invalid child' }] }],
    [{ type: 9, components: [{ type: 10, content: 'missing accessory' }] }],
    [{ type: 12, items: [] }],
    [
      {
        type: 12,
        items: Array.from({ length: 11 }, () => ({ media: { url: 'https://example.com/a.png' } })),
      },
    ],
    [
      {
        type: 1,
        components: Array.from({ length: 6 }, () => ({
          type: 2,
          style: 5,
          label: 'x',
          url: 'https://example.com',
        })),
      },
    ],
  ])('rejects invalid structure %j', (...components) => {
    expect(payloadSchema.safeParse(payload(components)).success).toBe(false);
  });
  it.each([
    'javascript:alert(1)',
    'data:image/png;base64,x',
    'attachment://x',
    'ftp://example.com/a',
    'https://user:pass@example.com/a',
    'not a URL',
  ])('rejects unsafe media URL %s', (url) => {
    expect(
      payloadSchema.safeParse(payload([{ type: 12, items: [{ media: { url } }] }])).success,
    ).toBe(false);
  });
  it('enforces button label and URL bounds and media URL limit', () => {
    const row = {
      type: 1,
      components: [{ type: 2, style: 5, label: 'x'.repeat(81), url: 'https://example.com' }],
    };
    expect(payloadSchema.safeParse(payload([row])).success).toBe(false);
    row.components[0].label = 'x';
    row.components[0].url += '/' + 'a'.repeat(512);
    expect(payloadSchema.safeParse(payload([row])).success).toBe(false);
    expect(
      payloadSchema.safeParse(
        payload([
          {
            type: 12,
            items: [
              {
                media: {
                  url: 'https://cdn.discordapp.com/attachments/' + 'a'.repeat(1980),
                },
              },
            ],
          },
        ]),
      ).success,
    ).toBe(false);
  });
});

describe('Discord CDN normalization', () => {
  it('prefixes Discord attachment URLs exactly once and preserves signed queries', () => {
    const url = 'https://cdn.discordapp.com/attachments/123/test.png?ex=abc&is=def&hm=ghi';
    expect(normalizeMediaUrl(url)).toBe(CDN_PREFIX + url);
    expect(normalizeMediaUrl(normalizeMediaUrl(url))).toBe(CDN_PREFIX + url);
  });
  it('leaves every URL outside the Discord HTTPS attachment path unchanged', () => {
    for (const url of [
      'http://cdn.discordapp.com/attachments/a.png',
      'https://cdn.discordapp.com/a.png',
      'https://cdn.discordapp.com/attachments-not/a.png',
      'https://media.discordapp.net/attachments/a.png',
      'https://cdn.discordapp.net/attachments/a.png',
      'https://cdn.discord.com/attachments/a.png',
      'https://images-ext-1.discordapp.net/attachments/a.png',
      'https://cdn.discordapp.com.evil.test/attachments/a.png',
      'https://example.com/cdn.discordapp.com/attachments/a.png',
      'https://example.com/a',
      'ftp://cdn.discordapp.com/attachments/a.png',
      'https://user:pass@cdn.discordapp.com/attachments/a.png',
      'https://cdn.discordapp.com:8443/attachments/a.png',
    ])
      expect(normalizeMediaUrl(url)).toBe(url);
  });
  it('normalizes gallery, thumbnail, and OG image but leaves navigation buttons alone', () => {
    const url = 'https://cdn.discordapp.com/attachments/a.png';
    const design = designSchema.parse({
      ...initialDesign,
      image: url,
      component: {
        type: 17,
        components: [
          {
            type: 9,
            components: [{ type: 10, content: 'x' }],
            accessory: { type: 11, media: { url } },
          },
          { type: 12, items: [{ media: { url } }] },
          { type: 1, components: [{ type: 2, style: 5, label: 'x', url }] },
        ],
      },
    });
    expect(design.image).toBe(CDN_PREFIX + url);
    expect(JSON.stringify(design.component).split(CDN_PREFIX)).toHaveLength(3);
    expect(design.component.components[2]).toMatchObject({ components: [{ url }] });
  });
});

describe('Component Embed limits', () => {
  it.each(['zh-Hant', 'en'] as const)(
    'counts all galleries together but excludes thumbnails (%s)',
    (locale) => {
      const media = { url: 'https://example.com/a.png' };
      const gallery = (length: number) => ({
        type: 12,
        items: Array.from({ length }, () => ({ media })),
      });
      const section = {
        type: 9,
        components: [{ type: 10, content: 'x' }],
        accessory: { type: 11, media },
      };
      const schemas = getLocalizedSchemas(locale);
      const valid = payload([gallery(6), section, gallery(4)]);
      const over = payload([gallery(6), section, gallery(5)]);
      expect(schemas.payloadSchema.safeParse(valid).success).toBe(true);
      expect(schemas.designSchema.safeParse({ ...initialDesign, ...valid }).success).toBe(true);
      expect(schemas.payloadSchema.safeParse(over).success).toBe(false);
      const result = schemas.designSchema.safeParse({ ...initialDesign, ...over });
      expect(result.error?.issues[0].message).toContain(
        locale === 'en' ? 'across all galleries' : '所有相簿',
      );
    },
  );

  it('counts the exact escaped UTF-8 script body at 3000 and 3001 bytes, excluding metadata', () => {
    const content = '測試🌱</script>&';
    const make = (text: string) => ({
      type: 17 as const,
      components: [{ type: 10 as const, content: text }],
    });
    const prefix = serializeComponentEmbed(make(content));
    expect(prefix).toContain('測試🌱\\u003c/script\\u003e\\u0026');
    const fit = content + 'a'.repeat(3000 - Buffer.byteLength(prefix));
    const component = make(fit);
    const html = renderComponentEmbed(component);
    const body = html.slice(html.indexOf('>') + 1, html.lastIndexOf('<'));
    expect(body).toBe(serializeComponentEmbed(component));
    expect(Buffer.byteLength(body)).toBe(3000);
    expect(embedByteLength(component)).toBe(3000);
    expect(JSON.parse(body)).toEqual({ component });
    const design = { ...initialDesign, description: '大'.repeat(500), component };
    expect(designSchema.safeParse(design).success).toBe(true);
    expect(payloadSchema.safeParse({ component }).success).toBe(true);
    const over = make(fit + 'a');
    expect(designSchema.safeParse({ ...design, component: over }).success).toBe(false);
    expect(payloadSchema.safeParse({ component: over }).error?.issues[0].message).toContain('3001');
    expect(
      getLocalizedSchemas().storedDesignSchema.safeParse({ ...design, component: over }).success,
    ).toBe(true);
  });

  it('includes the Discord attachment prefix when checking the byte limit', () => {
    const url = 'https://cdn.discordapp.com/attachments/1/a.png';
    const make = (content: string) =>
      payload([
        { type: 10, content },
        { type: 12, items: [{ media: { url } }] },
      ]);
    const value = make('a'.repeat(3000 - Buffer.byteLength(JSON.stringify(make('')))));
    expect(Buffer.byteLength(JSON.stringify(value))).toBe(3000);
    expect(payloadSchema.safeParse(value).success).toBe(false);
  });
});

describe('Collapsibles, Overflow Menus and thumbnail sizes', () => {
  const accepts = (...components: unknown[]) =>
    payloadSchema.safeParse(f.payload(...components)).success;
  const issues = (component: unknown, locale: 'zh-Hant' | 'en' = 'en') => {
    const result = getLocalizedSchemas(locale).payloadSchema.safeParse(
      f.payload(component),
      localizedParseOptions(locale),
    );
    return result.success ? [] : issuesFrom(result.error);
  };

  it('accepts every new component and field, and keeps them intact', () => {
    const { component } = payloadSchema.parse({ component: f.showcase });
    const prefixed = JSON.stringify(f.showcase)
      .replace(f.nestedUrls.thumbnail, CDN_PREFIX + f.nestedUrls.thumbnail)
      .replace(f.nestedUrls.gallery, CDN_PREFIX + f.nestedUrls.gallery);
    // Nested media gets the CDN prefix; the menu destination with the same URL does not.
    expect(component).toEqual(JSON.parse(prefixed));
    expect(JSON.stringify(component).split(CDN_PREFIX)).toHaveLength(3);
    expect(payloadSchema.parse({ component })).toEqual({ component });
    expect(draftDesignSchema.parse({ ...initialDesign, component }).component).toEqual(component);
  });

  it('accepts minimal shapes and each thumbnail size', () => {
    expect(accepts(f.collapsible(), f.row(f.menu()), f.section(f.menu()))).toBe(true);
    for (const size of [0, 1, 2, 3, 4, undefined])
      expect(accepts(f.section({ type: 11, ...f.image, size }))).toBe(true);
    for (const size of [-1, 5, 1.5, '1', null])
      expect(accepts(f.section({ type: 11, ...f.image, size }))).toBe(false);
  });

  it.each([
    ['a Collapsible inside a Collapsible', f.collapsible(f.item(f.collapsible()))],
    [
      'a Container inside a Collapsible',
      f.collapsible(f.item({ type: 17, components: [f.text()] })),
    ],
    ['a File inside a Collapsible', f.collapsible(f.item({ type: 13, file: {} }))],
    ['a bare Button inside a Collapsible', f.collapsible(f.item(f.button))],
    ['a bare Thumbnail inside a Collapsible', f.collapsible(f.item({ type: 11, ...f.image }))],
    ['a Collapsible inside an Action Row', f.row(f.collapsible())],
    ['a Collapsible as an accessory', f.section(f.collapsible())],
    ['a top-level Overflow Menu', f.menu()],
    ['a top-level Menu Action Item', f.menuItem()],
    ['a Menu Action Item inside an Action Row', f.row(f.menuItem())],
    ['a Menu Action Item as an accessory', f.section(f.menuItem())],
    ['a Button inside a menu group', f.row(f.menu({ components: [f.button] }))],
    ['an Overflow Menu inside a menu group', f.row(f.menu({ components: [f.menu()] }))],
    ['a String Select', f.row({ type: 3, custom_id: 'x', options: [] })],
    ['a File', { type: 13, file: { url: 'attachment://a.txt' } }],
    ['a Color Picker', { type: 28, custom_id: 'x' }],
  ])('rejects %s', (_, component) => expect(accepts(component)).toBe(false));

  it.each([
    ['a missing label', { components: [f.text()] }],
    ['an empty label', { ...f.item(), label: '' }],
    ['a 101-character label', { ...f.item(), label: 'x'.repeat(101) }],
    ['an empty description', { ...f.item(), description: '' }],
    ['a 101-character description', { ...f.item(), description: 'x'.repeat(101) }],
    ['a non-boolean expanded', { ...f.item(), expanded: 1 }],
    ['no components', { label: 'x', components: [] }],
    ['an unknown field', { ...f.item(), emoji: { name: 'x' } }],
  ])('rejects a collapsible item with %s', (_, item) =>
    expect(accepts(f.collapsible(item))).toBe(false),
  );

  it.each([
    ['the default style', { style: 1 }],
    ['the danger style', { style: 2 }],
    ['no style', { style: undefined }],
    ['a custom_id', { custom_id: 'x' }],
    ['no URL', { url: undefined }],
    ['an unsafe URL', { url: 'javascript:alert(1)' }],
    ['a 513-character URL', { url: 'https://example.com/'.padEnd(513, 'a') }],
    ['no label', { label: undefined }],
    ['only an emoji', { label: undefined, emoji: { name: 'x' } }],
    ['an 81-character label', { label: 'x'.repeat(81) }],
    ['a 101-character description', { description: 'x'.repeat(101) }],
  ])('rejects a Menu Action Item with %s', (_, extra) =>
    expect(accepts(f.row(f.menu({ components: [f.menuItem(extra)] })))).toBe(false),
  );

  it('enforces item, group and row limits at their boundaries', () => {
    const times = <T>(length: number, value: T) => Array.from({ length }, () => value);
    const group = (n: number, label?: string) => ({ label, components: times(n, f.menuItem()) });
    expect(accepts(f.collapsible(...times(10, f.item())))).toBe(true);
    expect(accepts(f.collapsible(...times(11, f.item())))).toBe(false);
    expect(accepts({ type: 24, items: [] })).toBe(false);
    expect(accepts(f.row(f.menu(group(8, 'x'.repeat(80)))))).toBe(true);
    expect(accepts(f.row(f.menu(...times(8, group(1)))))).toBe(true);
    expect(accepts(f.row(f.menu(group(5), group(3))))).toBe(true);
    expect(accepts(f.row(f.menu(group(5), group(4))))).toBe(false);
    expect(accepts(f.row(f.menu(group(9))))).toBe(false);
    expect(accepts(f.row(f.menu(group(1, ''))))).toBe(false);
    expect(accepts(f.row(f.menu(group(1, 'x'.repeat(81)))))).toBe(false);
    expect(accepts(f.row(f.menu(group(0))))).toBe(false);
    expect(accepts(f.row({ type: 25, groups: [] }))).toBe(false);
    expect(accepts(f.row(...times(3, f.button), ...times(2, f.menu())))).toBe(true);
    expect(accepts(f.row(...times(3, f.button), ...times(3, f.menu())))).toBe(false);
  });

  it('counts nested components, menu items and accessories, but not items or groups', () => {
    const count = (...components: unknown[]) =>
      countComponents(payloadSchema.parse(f.payload(...components)).component);
    expect(count(f.collapsible(f.item(), f.item(f.text(), f.text())))).toBe(5);
    expect(count(f.row(f.menu({ components: [f.menuItem(), f.menuItem()] })))).toBe(5);
    expect(count(f.section(f.menu()))).toBe(5);
    expect(count(f.collapsible(f.item(f.section(f.menu()), f.row(f.button, f.menu()))))).toBe(10);
    const full = f.collapsible(f.item(...Array.from({ length: 38 }, () => f.text())));
    expect(count(full)).toBe(40);
    expect(accepts(full, f.text())).toBe(false);
  });

  it('applies the gallery limit and unique IDs across nesting levels', () => {
    const nested = f.collapsible(f.item(f.gallery(3)), f.item(f.gallery(3)));
    const { component } = payloadSchema.parse(f.payload(f.gallery(4), nested, f.section()));
    expect(countGalleryItems(component)).toBe(10);
    expect(issues(f.collapsible(f.item(f.gallery(6)), f.item(f.gallery(5))))[0].message).toContain(
      'across all galleries',
    );
    const id = (value: number) => f.menu({ components: [f.menuItem({ id: value })] });
    expect(accepts({ ...f.text(), id: 7 }, f.collapsible(f.item(f.row(id(8)))))).toBe(true);
    expect(accepts({ ...f.text(), id: 7 }, f.collapsible(f.item(f.row(id(7)))))).toBe(false);
    expect(accepts({ ...f.text(), id: 7 }, f.section(id(7)))).toBe(false);
  });

  it('counts nested content toward the 3,000-byte limit', () => {
    const make = (content: string) => f.payload(f.collapsible(f.item(f.text(content))));
    const base = Buffer.byteLength(JSON.stringify(make('')));
    expect(payloadSchema.safeParse(make('a'.repeat(3000 - base))).success).toBe(true);
    const over = payloadSchema.safeParse(make('a'.repeat(3001 - base)));
    expect(over.error?.issues[0].message).toContain('3001');
  });

  it('reports illegal nesting and fields at the exact location in both languages', () => {
    const path = 'component.components.0.items.0.components.0';
    const nested = f.collapsible(f.item(f.collapsible()));
    expect(issues(nested)).toEqual([
      {
        path: `${path}.type`,
        message: 'Type 24 is not allowed here. Allowed types: 10, 9, 1, 12, 14',
      },
    ]);
    expect(issues(nested, 'zh-Hant')[0].message).toContain('此位置不支援 type 24');
    const action = f.row(f.menu({ components: [f.menuItem({ style: 1, custom_id: 'x' })] }));
    expect(issues(action)).toEqual([
      {
        path: 'component.components.0.components.0.groups.0.components.0.style',
        message: 'Menu items in a Component Embed must use the link style (style: 3)',
      },
      {
        path: 'component.components.0.components.0.groups.0.components.0',
        message: 'Unsupported fields: custom_id',
      },
    ]);
  });

  it('clears nested component IDs on duplication without touching the original', () => {
    const { component } = payloadSchema.parse({ component: f.showcase });
    const before = structuredClone(component);
    const [, original] = component.components;
    const copy = duplicateNode(original);
    expect(JSON.stringify(copy)).not.toContain('"id"');
    expect(component).toEqual(before);
    if (original.type !== 24) throw new Error('Expected a Collapsible');
    expect(duplicateNode(original.items[0])).toEqual(copy.type === 24 ? copy.items[0] : undefined);
  });

  it('keeps unfinished nested content in drafts but blocks publishing it', () => {
    const component = f.payload(
      f.collapsible({ label: '', components: [] }),
      f.row(f.menu({ label: '', components: [f.menuItem({ label: '', url: 'https://' })] })),
    ).component;
    const draft = { ...initialDesign, component };
    expect(draftDesignSchema.parse(draft).component).toEqual(component);
    expect(designSchema.safeParse(draft).success).toBe(false);
    // Drafts are lenient about values, never about structure.
    const illegal = f.payload(f.collapsible(f.item(f.collapsible()))).component;
    expect(draftDesignSchema.safeParse({ ...draft, component: illegal }).success).toBe(false);
  });
});
