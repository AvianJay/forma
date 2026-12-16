import { describe, expect, it } from 'vitest';
import {
  CDN_PREFIX,
  countComponents,
  designSchema,
  duplicateChild,
  getLocalizedSchemas,
  initialDesign,
  normalizeMediaUrl,
  payloadSchema,
} from '../src/shared/design';
import {
  embedByteLength,
  renderComponentEmbed,
  serializeComponentEmbed,
} from '../src/shared/embed';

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
    const copy = duplicateChild(parsed.component.components[0]);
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
