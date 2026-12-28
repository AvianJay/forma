// Component Embed samples for the types Discord added on 2026-12-23.
export const button = {
  type: 2 as const,
  style: 5 as const,
  label: 'Store',
  url: 'https://example.com/store',
};
export const menuItem = (extra: Record<string, unknown> = {}) => ({
  type: 26 as const,
  style: 3 as const,
  label: 'Guide',
  url: 'https://example.com/guide',
  ...extra,
});
export const menu = (...groups: unknown[]) => ({
  type: 25 as const,
  groups: groups.length ? groups : [{ components: [menuItem()] }],
});
export const text = (content = 'x') => ({ type: 10 as const, content });
export const image = { media: { url: 'https://example.com/a.png' } };
export const gallery = (length = 1) => ({
  type: 12 as const,
  items: Array.from({ length }, () => image),
});
export const row = (...components: unknown[]) => ({
  type: 1 as const,
  components: components.length ? components : [button],
});
export const section = (accessory: unknown = { type: 11, ...image }) => ({
  type: 9 as const,
  components: [text('Caption')],
  accessory,
});
export const item = (...components: unknown[]) => ({
  label: 'Item',
  components: components.length ? components : [text()],
});
export const collapsible = (...items: unknown[]) => ({
  type: 24 as const,
  items: items.length ? items : [item()],
});
export const payload = (...components: unknown[]) => ({ component: { type: 17, components } });

const attachment = (name: string) => `https://cdn.discordapp.com/attachments/1/${name}?ex=a&hm=b`;
export const nestedUrls = { thumbnail: attachment('t.png'), gallery: attachment('g.png') };
// Uses every new field, and every component a Collapsible item may contain.
export const showcase = {
  type: 17 as const,
  id: 1,
  components: [
    text('# Version 3.5'),
    {
      type: 24,
      id: 2,
      items: [
        {
          label: 'New content',
          description: 'Two heroes and a map',
          expanded: true,
          components: [
            text('**Bort** collects trash'),
            section({ type: 11, media: { url: nestedUrls.thumbnail }, size: 4, spoiler: true }),
            { type: 12, items: [{ media: { url: nestedUrls.gallery } }] },
            { type: 14, spacing: 2 },
            row(
              button,
              menu({
                label: 'More',
                components: [
                  menuItem({
                    id: 3,
                    description: 'Step by step',
                    emoji: { name: '📘' },
                    // Destinations are never rewritten, even for Discord attachments.
                    url: nestedUrls.gallery,
                  }),
                ],
              }),
            ),
          ],
        },
        { label: 'Fixes', components: [text('Hidden fix list')] },
      ],
    },
    section(menu({ components: [menuItem({ label: 'Retired', disabled: true })] })),
    section({ type: 11, ...image, size: 2 }),
  ],
};
