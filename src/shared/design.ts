import { z } from 'zod';
import { embedByteLength, MAX_EMBED_BYTES } from './embed';
import { DEFAULT_LOCALE, t, type Locale } from './i18n';

export const CDN_PREFIX = 'https://dccdngen.avianjay.sbs/';
export const MAX_BODY_BYTES = 64 * 1024;
export const MAX_GALLERY_ITEMS = 10;
export const MAX_COMPONENTS = 40;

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
      emoji: z
        .strictObject({
          name: z.string().min(1).max(100).optional(),
          id: z
            .string()
            .regex(/^\d{1,20}$/)
            .nullable()
            .optional(),
          animated: z.boolean().optional(),
        })
        .refine((e) => !!e.name || !!e.id, t(locale, 'validation.emojiRequired'))
        .optional(),
      disabled: z.boolean().optional(),
    })
    .refine((b) => !!b.label || !!b.emoji, t(locale, 'validation.buttonRequired'));
  const thumbnailSchema = z.strictObject({
    type: z.literal(11),
    id,
    media,
    description,
    spoiler: z.boolean().optional(),
  });
  const sectionSchema = z.strictObject({
    type: z.literal(9),
    id,
    components: z.array(textSchema).min(1).max(3),
    accessory: z.union([buttonSchema, thumbnailSchema]),
  });
  const rowSchema = z.strictObject({
    type: z.literal(1),
    id,
    components: z.array(buttonSchema).min(1).max(5),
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
  const childSchema = z.union([
    textSchema,
    sectionSchema,
    rowSchema,
    gallerySchema,
    separatorSchema,
  ]);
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
  childSchema,
  containerSchema,
} = defaults;

export type Text = z.infer<typeof textSchema>;
export type Button = z.infer<typeof buttonSchema>;
export type Thumbnail = z.infer<typeof thumbnailSchema>;
export type Section = z.infer<typeof sectionSchema>;
export type Gallery = z.infer<typeof gallerySchema>;
export type Row = z.infer<typeof rowSchema>;
export type Child = z.infer<typeof childSchema>;
export type Container = z.infer<typeof containerSchema>;

function childComponents(child: Child): (Child | Button | Thumbnail)[] {
  if (child.type === 9) return [child, ...child.components, child.accessory];
  if (child.type === 1) return [child, ...child.components];
  return [child];
}

export function childSize(child: Child): number {
  return childComponents(child).length;
}

export function countComponents(container: Container): number {
  return 1 + container.components.reduce((sum, child) => sum + childSize(child), 0);
}

export function countGalleryItems(container: Container): number {
  return container.components.reduce(
    (sum, child) => sum + (child.type === 12 ? child.items.length : 0),
    0,
  );
}

// Copied components need fresh IDs. Keep emoji IDs, which refer to external assets.
export function duplicateChild(child: Child): Child {
  const copy = structuredClone(child);
  for (const part of childComponents(copy)) delete part.id;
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
  for (const { id } of [component, ...component.components.flatMap(childComponents)]) {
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
  return { error: () => t(locale, 'validation.invalid') };
}
export type Design = z.infer<typeof designSchema>;
export type Issue = { path: string; message: string };

// Drafts may contain incomplete values, but must retain a safe, renderable shape.
// Publication always uses designSchema, never this schema.
const draftMedia = z.strictObject({ url: z.string() });
const draftText = z.strictObject({ ...textSchema.shape, content: z.string() });
const draftButton = z.strictObject({
  ...buttonSchema.shape,
  url: z.string(),
  label: z.string().optional(),
  emoji: z
    .strictObject({
      name: z.string().optional(),
      id: z.string().nullable().optional(),
      animated: z.boolean().optional(),
    })
    .optional(),
});
const draftThumbnail = z.strictObject({ ...thumbnailSchema.shape, media: draftMedia });
const draftChildren = z.union([
  draftText,
  separatorSchema,
  z.strictObject({ ...rowSchema.shape, components: z.array(draftButton) }),
  z.strictObject({
    ...sectionSchema.shape,
    components: z.array(draftText),
    accessory: z.union([draftButton, draftThumbnail]),
  }),
  z.strictObject({
    ...gallerySchema.shape,
    items: z.array(
      z.strictObject({ media: draftMedia, description, spoiler: z.boolean().optional() }),
    ),
  }),
]);
export const draftDesignSchema = z.strictObject({
  ...designSchema.shape,
  title: z.string(),
  description: z.string(),
  image: z.string().optional(),
  component: z.strictObject({ ...containerSchema.shape, components: z.array(draftChildren) }),
});

export function issuesFrom(error: z.ZodError): Issue[] {
  const walk = (issues: z.core.$ZodIssue[]): Issue[] =>
    issues.flatMap((issue) => {
      if (issue.code === 'invalid_union') {
        // Choose the closest component shape so errors point at the real field, not every union branch.
        const alternatives = issue.errors.filter(
          (group) => !group.some((i) => i.code === 'invalid_value' && i.path.at(-1) === 'type'),
        );
        if (alternatives.length) return walk(alternatives.sort((a, b) => a.length - b.length)[0]);
      }
      return [{ path: issue.path.join('.') || 'design', message: issue.message }];
    });
  return walk(error.issues);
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

export const childNames: Record<Child['type'], string> = {
  10: t(DEFAULT_LOCALE, 'component.text'),
  9: t(DEFAULT_LOCALE, 'component.section'),
  12: t(DEFAULT_LOCALE, 'component.gallery'),
  14: t(DEFAULT_LOCALE, 'component.separator'),
  1: t(DEFAULT_LOCALE, 'component.row'),
};

export function childName(type: Child['type'], locale: Locale = DEFAULT_LOCALE): string {
  const keys = {
    10: 'component.text',
    9: 'component.section',
    12: 'component.gallery',
    14: 'component.separator',
    1: 'component.row',
  } as const;
  return t(locale, keys[type]);
}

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
      return {
        type: 1,
        components: [
          {
            type: 2,
            style: 5,
            label: t(locale, 'field.openLink'),
            url: 'https://example.com',
          },
        ],
      };
  }
}
