import { z } from 'zod';
import { embedByteLength, MAX_EMBED_BYTES } from './embed';
import { DEFAULT_LOCALE, t, type Locale } from './i18n';

export const CDN_PREFIX = 'https://dccdngen.avianjay.sbs/';
export const MAX_BODY_BYTES = 64 * 1024;
export const MAX_GALLERY_ITEMS = 10;
export const MAX_COMPONENTS = 40;
export const MAX_ROW_CHILDREN = 5;
export const MAX_SECTION_TEXTS = 3;
export const MAX_COLLAPSIBLE_ITEMS = 10;
// Discord allows 8 groups per menu, and 8 action items across all of its groups.
export const MAX_MENU_GROUPS = 8;
export const MAX_MENU_ITEMS = 8;

// Component Embeds accept a subset of message components. These lists drive both the
// editor (palettes, drop targets) and, through the schemas below, the Worker.
export const ITEM_CHILD_TYPES = [10, 9, 12, 14, 1] as const;
export const CONTAINER_CHILD_TYPES = [...ITEM_CHILD_TYPES, 24] as const;
export const ROW_CHILD_TYPES = [2, 25] as const;
export const THUMBNAIL_SIZES = [0, 1, 2, 3, 4] as const;

export function normalizeMediaUrl(value: string): string {
  const trimmed = value.trim();
  try {
    const url = new URL(trimmed);
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      url.hostname === 'cdn.discordapp.com' &&
      !url.port &&
      url.pathname.startsWith('/attachments/')
    ) {
      return CDN_PREFIX + trimmed;
    }
  } catch {
    /* Validation reports incomplete URLs while editing. */
  }
  return trimmed;
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      ['http:', 'https:'].includes(url.protocol) && !!url.hostname && !url.username && !url.password
    );
  } catch {
    return false;
  }
}

const description = z.string().max(1024).nullable().optional();

// The editor and Worker share one set of field rules in every locale.
function buildComponentSchemas(locale: Locale) {
  const httpUrl = (max: number) =>
    z
      .string()
      .trim()
      .min(1, t(locale, 'validation.urlRequired'))
      .max(max, t(locale, 'validation.urlTooLong', { max }))
      .refine(isHttpUrl, t(locale, 'validation.urlInvalid'));
  const mediaUrl = httpUrl(2048).transform(normalizeMediaUrl).pipe(httpUrl(2048));
  const id = z.number().int().min(0).max(2147483647).optional();
  const media = z.strictObject({ url: mediaUrl });
  const shortText = (max: number) =>
    z
      .string()
      .min(1, t(locale, 'validation.shortTextRequired'))
      .max(max, t(locale, 'validation.shortTextTooLong', { max }));
  const emoji = z
    .strictObject({
      name: z.string().min(1).max(100).optional(),
      id: z
        .string()
        .regex(/^\d{1,20}$/)
        .nullable()
        .optional(),
      animated: z.boolean().optional(),
    })
    .refine((e) => !!e.name || !!e.id, t(locale, 'validation.emojiRequired'));
  // Discriminating on `type` reports illegal nesting at the exact component.
  const placement = {
    error: (issue: { code?: string; input?: unknown; options?: unknown }) => {
      if (issue.code !== 'invalid_union') return undefined;
      const type = (issue.input as { type?: unknown } | null)?.type;
      return t(locale, 'validation.unsupportedComponent', {
        type: type === undefined ? '—' : String(type).slice(0, 20),
        allowed: Array.isArray(issue.options) ? issue.options.join(', ') : '',
      });
    },
  };
  const textSchema = z.strictObject({
    type: z.literal(10),
    id,
    content: z
      .string()
      .min(1, t(locale, 'validation.textRequired'))
      .max(4000, t(locale, 'validation.textTooLong')),
  });
  const buttonSchema = z
    .strictObject({
      type: z.literal(2),
      id,
      style: z.literal(5),
      url: httpUrl(512),
      label: z.string().min(1).max(80).optional(),
      emoji: emoji.optional(),
      disabled: z.boolean().optional(),
    })
    .refine((b) => !!b.label || !!b.emoji, t(locale, 'validation.buttonRequired'));
  // Styles 1 and 2 send an interaction to a bot, so embeds only accept links.
  const menuItemSchema = z.strictObject({
    type: z.literal(26),
    id,
    style: z.literal(3, { error: t(locale, 'validation.menuItemStyle') }),
    url: httpUrl(512),
    label: shortText(80),
    description: shortText(100).optional(),
    emoji: emoji.optional(),
    disabled: z.boolean().optional(),
  });
  const menuGroupSchema = z.strictObject({
    label: shortText(80).optional(),
    components: z
      .array(z.discriminatedUnion('type', [menuItemSchema], placement))
      .min(1, t(locale, 'validation.menuGroupEmpty'))
      .max(MAX_MENU_ITEMS, t(locale, 'validation.menuItemLimit', { max: MAX_MENU_ITEMS })),
  });
  const overflowMenuSchema = z.strictObject({
    type: z.literal(25),
    id,
    groups: z
      .array(menuGroupSchema)
      .min(1, t(locale, 'validation.menuEmpty'))
      .max(MAX_MENU_GROUPS, t(locale, 'validation.menuGroupLimit', { max: MAX_MENU_GROUPS }))
      .refine(
        (groups) =>
          groups.reduce((sum, group) => sum + group.components.length, 0) <= MAX_MENU_ITEMS,
        t(locale, 'validation.menuItemLimit', { max: MAX_MENU_ITEMS }),
      ),
  });
  const thumbnailSchema = z.strictObject({
    type: z.literal(11),
    id,
    media,
    description,
    spoiler: z.boolean().optional(),
    size: z.literal(THUMBNAIL_SIZES, { error: t(locale, 'validation.thumbnailSize') }).optional(),
  });
  const sectionSchema = z.strictObject({
    type: z.literal(9),
    id,
    components: z
      .array(z.discriminatedUnion('type', [textSchema], placement))
      .min(1)
      .max(MAX_SECTION_TEXTS),
    accessory: z.discriminatedUnion(
      'type',
      [buttonSchema, thumbnailSchema, overflowMenuSchema],
      placement,
    ),
  });
  const rowSchema = z.strictObject({
    type: z.literal(1),
    id,
    components: z
      .array(z.discriminatedUnion('type', [buttonSchema, overflowMenuSchema], placement))
      .min(1, t(locale, 'validation.rowEmpty'))
      .max(MAX_ROW_CHILDREN, t(locale, 'validation.rowLimit', { max: MAX_ROW_CHILDREN })),
  });
  const gallerySchema = z.strictObject({
    type: z.literal(12),
    id,
    items: z
      .array(z.strictObject({ media, description, spoiler: z.boolean().optional() }))
      .min(1)
      .max(MAX_GALLERY_ITEMS),
  });
  const separatorSchema = z.strictObject({
    type: z.literal(14),
    id,
    divider: z.boolean().optional(),
    spacing: z.union([z.literal(1), z.literal(2)]).optional(),
  });
  // A Collapsible can't contain a Container or another Collapsible.
  const itemChildSchema = z.discriminatedUnion(
    'type',
    [textSchema, sectionSchema, rowSchema, gallerySchema, separatorSchema],
    placement,
  );
  const collapsibleItemSchema = z.strictObject({
    label: shortText(100),
    description: shortText(100).optional(),
    expanded: z.boolean().optional(),
    components: z.array(itemChildSchema).min(1, t(locale, 'validation.collapsibleItemEmpty')),
  });
  const collapsibleSchema = z.strictObject({
    type: z.literal(24),
    id,
    items: z
      .array(collapsibleItemSchema)
      .min(1, t(locale, 'validation.collapsibleEmpty'))
      .max(
        MAX_COLLAPSIBLE_ITEMS,
        t(locale, 'validation.collapsibleLimit', { max: MAX_COLLAPSIBLE_ITEMS }),
      ),
  });
  const childSchema = z.discriminatedUnion(
    'type',
    [textSchema, sectionSchema, rowSchema, gallerySchema, separatorSchema, collapsibleSchema],
    placement,
  );
  const containerSchema = z.strictObject({
    type: z.literal(17),
    id,
    accent_color: z.number().int().min(0).max(0xffffff).nullable().optional(),
    spoiler: z.boolean().optional(),
    components: z
      .array(childSchema)
      .min(1, t(locale, 'validation.componentRequired'))
      .max(MAX_COMPONENTS - 1),
  });

  const storedDesignSchema = z.strictObject({
    schemaVersion: z.literal(1),
    component: containerSchema,
    title: z.string().trim().min(1, t(locale, 'validation.titleRequired')).max(200),
    description: z.string().max(500),
    image: z.union([z.literal(''), mediaUrl]).optional(),
  });
  return {
    storedDesignSchema,
    textSchema,
    buttonSchema,
    thumbnailSchema,
    sectionSchema,
    rowSchema,
    gallerySchema,
    separatorSchema,
    menuItemSchema,
    menuGroupSchema,
    overflowMenuSchema,
    itemChildSchema,
    collapsibleItemSchema,
    collapsibleSchema,
    childSchema,
    containerSchema,
  };
}

const defaults = buildComponentSchemas(DEFAULT_LOCALE);
export const {
  textSchema,
  buttonSchema,
  thumbnailSchema,
  sectionSchema,
  rowSchema,
  gallerySchema,
  separatorSchema,
  menuItemSchema,
  menuGroupSchema,
  overflowMenuSchema,
  itemChildSchema,
  collapsibleItemSchema,
  collapsibleSchema,
  childSchema,
  containerSchema,
} = defaults;

export type Text = z.infer<typeof textSchema>;
export type Button = z.infer<typeof buttonSchema>;
export type Thumbnail = z.infer<typeof thumbnailSchema>;
export type Section = z.infer<typeof sectionSchema>;
export type Gallery = z.infer<typeof gallerySchema>;
export type Row = z.infer<typeof rowSchema>;
export type Separator = z.infer<typeof separatorSchema>;
export type MenuItem = z.infer<typeof menuItemSchema>;
export type MenuGroup = z.infer<typeof menuGroupSchema>;
export type OverflowMenu = z.infer<typeof overflowMenuSchema>;
export type ItemChild = z.infer<typeof itemChildSchema>;
export type CollapsibleItem = z.infer<typeof collapsibleItemSchema>;
export type Collapsible = z.infer<typeof collapsibleSchema>;
export type Child = z.infer<typeof childSchema>;
export type Container = z.infer<typeof containerSchema>;
export type Component = Container | Child | Button | Thumbnail | OverflowMenu | MenuItem;
// Collapsible items and menu groups are plain structures: they hold components, but have
// no `type` or `id` and never count toward the component limit themselves.
export type ComponentGroup = CollapsibleItem | MenuGroup;

function nestedComponents(node: Component | ComponentGroup): readonly Component[] {
  if (!('type' in node)) return node.components;
  switch (node.type) {
    case 17:
    case 1:
      return node.components;
    case 9:
      return [...node.components, node.accessory];
    case 24:
      return node.items.flatMap(nestedComponents);
    case 25:
      return node.groups.flatMap(nestedComponents);
    default:
      return [];
  }
}

// Every rule that spans the whole card (limits, IDs) reads the tree through this walk.
export function* walkComponents(node: Component | ComponentGroup): Generator<Component> {
  if ('type' in node) yield node;
  for (const child of nestedComponents(node)) yield* walkComponents(child);
}

export function countComponents(node: Component | ComponentGroup): number {
  let count = 0;
  for (const _ of walkComponents(node)) count++;
  return count;
}

export function countGalleryItems(node: Component | ComponentGroup): number {
  let count = 0;
  for (const component of walkComponents(node))
    if (component.type === 12) count += component.items.length;
  return count;
}

export function countMenuItems(menu: OverflowMenu): number {
  return countComponents(menu) - 1;
}

// Copied components need fresh IDs. Keep emoji IDs, which refer to external assets.
export function duplicateNode<T extends Component | ComponentGroup>(node: T): T {
  const copy = structuredClone(node);
  for (const component of walkComponents(copy)) delete component.id;
  return copy;
}

export function embedIssues(component: Container, locale: Locale): Issue[] {
  const issues: Issue[] = [];
  const issue = (message: string) => issues.push({ path: 'component', message });
  if (countComponents(component) > MAX_COMPONENTS)
    issue(t(locale, 'validation.componentLimit', { max: MAX_COMPONENTS }));
  if (countGalleryItems(component) > MAX_GALLERY_ITEMS)
    issue(t(locale, 'validation.galleryLimit', { max: MAX_GALLERY_ITEMS }));

  const ids = new Set<number>();
  for (const { id } of walkComponents(component)) {
    if (!id) continue; // Discord treats 0 as unspecified.
    if (ids.has(id)) {
      issue(t(locale, 'validation.duplicateId', { id }));
      break;
    }
    ids.add(id);
  }

  const bytes = embedByteLength(component);
  if (bytes > MAX_EMBED_BYTES)
    issue(t(locale, 'validation.embedLimit', { bytes, max: MAX_EMBED_BYTES }));

  return issues;
}

function buildLocalizedSchemas(locale: Locale) {
  const { containerSchema, storedDesignSchema } =
    locale === DEFAULT_LOCALE ? defaults : buildComponentSchemas(locale);
  const editablePayloadSchema = z.strictObject({ component: containerSchema });

  function checkEmbed({ component }: { component: Container }, ctx: z.RefinementCtx) {
    for (const issue of embedIssues(component, locale))
      ctx.addIssue({ code: 'custom', path: [issue.path], message: issue.message });
  }

  // Older cards and in-progress edits can exceed the current publication limits.
  return {
    editablePayloadSchema,
    storedDesignSchema,
    payloadSchema: editablePayloadSchema.superRefine(checkEmbed),
    designSchema: storedDesignSchema.superRefine(checkEmbed),
  };
}

const localizedSchemaCache = new Map<Locale, ReturnType<typeof buildLocalizedSchemas>>();
export function getLocalizedSchemas(locale: Locale = DEFAULT_LOCALE) {
  let schemas = localizedSchemaCache.get(locale);
  if (!schemas) {
    schemas = buildLocalizedSchemas(locale);
    localizedSchemaCache.set(locale, schemas);
  }
  return schemas;
}

export const { payloadSchema, designSchema } = getLocalizedSchemas();

export function localizedParseOptions(locale: Locale) {
  return {
    error: (issue: { code?: string; keys?: unknown }) =>
      issue.code === 'unrecognized_keys' && Array.isArray(issue.keys)
        ? t(locale, 'validation.unknownFields', { fields: issue.keys.join(', ').slice(0, 120) })
        : t(locale, 'validation.invalid'),
  };
}
export type Design = z.infer<typeof designSchema>;
export type Issue = { path: string; message: string };

// Drafts may contain incomplete values, but must retain a safe, renderable shape.
// Publication always uses designSchema, never this schema.
const draftMedia = z.strictObject({ url: z.string() });
const draftText = z.strictObject({ ...textSchema.shape, content: z.string() });
const draftEmoji = z.strictObject({
  name: z.string().optional(),
  id: z.string().nullable().optional(),
  animated: z.boolean().optional(),
});
const draftButton = z.strictObject({
  ...buttonSchema.shape,
  url: z.string(),
  label: z.string().optional(),
  emoji: draftEmoji.optional(),
});
const draftMenu = z.strictObject({
  ...overflowMenuSchema.shape,
  groups: z.array(
    z.strictObject({
      label: z.string().optional(),
      components: z.array(
        z.strictObject({
          ...menuItemSchema.shape,
          url: z.string(),
          label: z.string(),
          description: z.string().optional(),
          emoji: draftEmoji.optional(),
        }),
      ),
    }),
  ),
});
const draftThumbnail = z.strictObject({ ...thumbnailSchema.shape, media: draftMedia });
const draftRow = z.strictObject({
  ...rowSchema.shape,
  components: z.array(z.discriminatedUnion('type', [draftButton, draftMenu])),
});
const draftSection = z.strictObject({
  ...sectionSchema.shape,
  components: z.array(draftText),
  accessory: z.discriminatedUnion('type', [draftButton, draftThumbnail, draftMenu]),
});
const draftGallery = z.strictObject({
  ...gallerySchema.shape,
  items: z.array(
    z.strictObject({ media: draftMedia, description, spoiler: z.boolean().optional() }),
  ),
});
const draftCollapsible = z.strictObject({
  ...collapsibleSchema.shape,
  items: z.array(
    z.strictObject({
      ...collapsibleItemSchema.shape,
      label: z.string(),
      description: z.string().optional(),
      components: z.array(
        z.discriminatedUnion('type', [
          draftText,
          separatorSchema,
          draftRow,
          draftSection,
          draftGallery,
        ]),
      ),
    }),
  ),
});
const draftChildren = z.discriminatedUnion('type', [
  draftText,
  separatorSchema,
  draftRow,
  draftSection,
  draftGallery,
  draftCollapsible,
]);
export const draftDesignSchema = z.strictObject({
  ...designSchema.shape,
  title: z.string(),
  description: z.string(),
  image: z.string().optional(),
  component: z.strictObject({ ...containerSchema.shape, components: z.array(draftChildren) }),
});

export function issuesFrom(error: z.ZodError): Issue[] {
  return error.issues.flatMap((issue): Issue[] => {
    // Only the optional cover image is still a plain union ('' or a URL). Report its URL error.
    if (issue.code === 'invalid_union' && issue.errors.length)
      return issue.errors.at(-1)!.map((nested) => ({
        path: [...issue.path, ...nested.path].join('.') || 'design',
        message: nested.message,
      }));
    return [{ path: issue.path.join('.') || 'design', message: issue.message }];
  });
}

export function createInitialDesign(locale: Locale = DEFAULT_LOCALE): Design {
  return {
    schemaVersion: 1,
    title: t(locale, 'starter.title'),
    description: t(locale, 'starter.description'),
    image: '',
    component: {
      type: 17,
      accent_color: 12513892,
      components: [
        { type: 10, content: t(locale, 'starter.hero') },
        { type: 14, divider: true, spacing: 1 },
        { type: 10, content: t(locale, 'starter.body') },
        {
          type: 1,
          components: [
            {
              type: 2,
              style: 5,
              label: t(locale, 'starter.explore'),
              url: 'https://discord.com',
            },
          ],
        },
      ],
    },
  };
}

export const initialDesign: Design = createInitialDesign();

export function childName(type: Child['type'], locale: Locale = DEFAULT_LOCALE): string {
  const keys = {
    10: 'component.text',
    9: 'component.section',
    12: 'component.gallery',
    14: 'component.separator',
    1: 'component.row',
    24: 'component.collapsible',
  } as const;
  return t(locale, keys[type]);
}

export function createButton(locale: Locale = DEFAULT_LOCALE): Button {
  return { type: 2, style: 5, label: t(locale, 'field.openLink'), url: 'https://example.com' };
}

export function createMenuItem(locale: Locale = DEFAULT_LOCALE): MenuItem {
  return { type: 26, style: 3, label: t(locale, 'field.openLink'), url: 'https://example.com' };
}

export function createMenuGroup(locale: Locale = DEFAULT_LOCALE): MenuGroup {
  return { components: [createMenuItem(locale)] };
}

export function createOverflowMenu(locale: Locale = DEFAULT_LOCALE): OverflowMenu {
  return { type: 25, groups: [createMenuGroup(locale)] };
}

export function createCollapsibleItem(locale: Locale = DEFAULT_LOCALE): CollapsibleItem {
  return {
    label: t(locale, 'starter.collapsibleItem'),
    components: [{ type: 10, content: t(locale, 'starter.text') }],
  };
}

export function createChild<T extends Child['type']>(
  type: T,
  locale?: Locale,
): Extract<Child, { type: T }>;
export function createChild(type: Child['type'], locale: Locale = DEFAULT_LOCALE): Child {
  switch (type) {
    case 10:
      return { type: 10, content: t(locale, 'starter.text') };
    case 9:
      return {
        type: 9,
        components: [{ type: 10, content: t(locale, 'starter.section') }],
        accessory: { type: 11, media: { url: '' } },
      };
    case 12:
      return { type: 12, items: [{ media: { url: '' } }] };
    case 14:
      return { type: 14, divider: true, spacing: 1 };
    case 1:
      return { type: 1, components: [createButton(locale)] };
    case 24:
      return { type: 24, items: [{ ...createCollapsibleItem(locale), expanded: true }] };
  }
}
