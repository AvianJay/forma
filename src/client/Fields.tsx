import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import {
  MAX_GALLERY_ITEMS,
  normalizeMediaUrl,
  THUMBNAIL_SIZES,
  type Button,
  type CollapsibleItem,
  type Gallery,
  type MenuItem,
  type Separator,
  type Text,
  type Thumbnail,
} from '../shared/design';
import { useI18n } from '../shared/I18nContext';

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  const labelId = useId();
  const control =
    isValidElement(children) &&
    typeof children.type === 'string' &&
    ['input', 'textarea', 'select'].includes(children.type)
      ? cloneElement(
          children as ReactElement<{ 'aria-labelledby'?: string; 'aria-describedby'?: string }>,
          { 'aria-labelledby': labelId, 'aria-describedby': hint ? `${labelId}-hint` : undefined },
        )
      : children;
  return (
    <label className="field">
      <span id={labelId}>{label}</span>
      {control}
      {hint && <small id={`${labelId}-hint`}>{hint}</small>}
    </label>
  );
}
export function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="check">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
function UrlField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}) {
  const { t } = useI18n();
  return (
    <Field label={label || t('field.mediaUrl')} hint={t('field.mediaPrefixHint')}>
      <input
        type="url"
        value={value}
        placeholder="https://…"
        onChange={(e) => onChange(e.target.value)}
        onBlur={(e) => onChange(normalizeMediaUrl(e.target.value))}
      />
    </Field>
  );
}
function LinkOptions<T extends Button | MenuItem>({
  value,
  disableLabel,
  onChange,
}: {
  value: T;
  disableLabel: string;
  onChange: (value: T) => void;
}) {
  const { t } = useI18n();
  const { emoji } = value;
  return (
    <details className="sub-options">
      <summary>{t('field.emojiOptions')}</summary>
      <div className="field-stack">
        <Field label="Emoji">
          <input
            value={emoji?.name || ''}
            placeholder={t('field.emojiExample')}
            onChange={(e) =>
              onChange({
                ...value,
                emoji:
                  e.target.value || emoji?.id
                    ? { ...emoji, name: e.target.value || undefined }
                    : undefined,
              })
            }
          />
        </Field>
        <Field label={t('field.customEmojiId')}>
          <input
            inputMode="numeric"
            value={emoji?.id || ''}
            placeholder={t('field.customEmojiPlaceholder')}
            onChange={(e) =>
              onChange({
                ...value,
                emoji:
                  e.target.value || emoji?.name
                    ? { ...emoji, id: e.target.value || undefined }
                    : undefined,
              })
            }
          />
        </Field>
        {emoji?.id && (
          <Check
            label={t('field.animatedEmoji')}
            checked={emoji.animated}
            onChange={(animated) => onChange({ ...value, emoji: { ...emoji, animated } })}
          />
        )}
        <Check
          label={disableLabel}
          checked={value.disabled}
          onChange={(disabled) => onChange({ ...value, disabled })}
        />
      </div>
    </details>
  );
}
export function ButtonFields({
  button,
  onChange,
}: {
  button: Button;
  onChange: (button: Button) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="field-stack">
      <Field label={t('field.buttonText')}>
        <input
          value={button.label || ''}
          placeholder={t('field.openLink')}
          maxLength={80}
          onChange={(e) => onChange({ ...button, label: e.target.value || undefined })}
        />
      </Field>
      <Field label={t('field.destinationUrl')}>
        <input
          type="url"
          value={button.url}
          placeholder="https://…"
          onChange={(e) => onChange({ ...button, url: e.target.value })}
        />
      </Field>
      <LinkOptions value={button} disableLabel={t('field.disableButton')} onChange={onChange} />
    </div>
  );
}
export function MenuItemFields({
  item,
  onChange,
}: {
  item: MenuItem;
  onChange: (item: MenuItem) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="field-stack">
      <Field label={t('field.menuItemLabel')}>
        <input
          value={item.label}
          placeholder={t('field.openLink')}
          maxLength={80}
          onChange={(e) => onChange({ ...item, label: e.target.value })}
        />
      </Field>
      <Field label={t('field.destinationUrl')}>
        <input
          type="url"
          value={item.url}
          placeholder="https://…"
          onChange={(e) => onChange({ ...item, url: e.target.value })}
        />
      </Field>
      <Field label={t('field.menuItemDescription')}>
        <input
          value={item.description || ''}
          maxLength={100}
          onChange={(e) => onChange({ ...item, description: e.target.value || undefined })}
        />
      </Field>
      <LinkOptions value={item} disableLabel={t('field.disableMenuItem')} onChange={onChange} />
    </div>
  );
}
export function CollapsibleItemFields({
  item,
  onChange,
}: {
  item: CollapsibleItem;
  onChange: (item: CollapsibleItem) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="field-stack">
      <Field label={t('field.collapsibleLabel')}>
        <input
          value={item.label}
          maxLength={100}
          onChange={(e) => onChange({ ...item, label: e.target.value })}
        />
      </Field>
      <Field label={t('field.collapsibleDescription')} hint={t('field.collapsiblePlainText')}>
        <input
          value={item.description || ''}
          maxLength={100}
          onChange={(e) => onChange({ ...item, description: e.target.value || undefined })}
        />
      </Field>
      <Check
        label={t('field.collapsibleExpanded')}
        checked={item.expanded}
        onChange={(expanded) => onChange({ ...item, expanded: expanded || undefined })}
      />
    </div>
  );
}
export function ThumbnailFields({
  thumbnail,
  onChange,
}: {
  thumbnail: Thumbnail;
  onChange: (value: Thumbnail) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="field-stack">
      <UrlField
        label={t('field.thumbnailUrl')}
        value={thumbnail.media.url}
        onChange={(url) => onChange({ ...thumbnail, media: { url } })}
      />
      <Field label={t('field.thumbnailSize')} hint={t('field.thumbnailSizeHint')}>
        <select
          value={thumbnail.size ?? 0}
          onChange={(e) =>
            onChange({
              ...thumbnail,
              // Large Responsive is the default, so leave it out of the 3,000-byte payload.
              size: (Number(e.target.value) || undefined) as Thumbnail['size'],
            })
          }
        >
          {THUMBNAIL_SIZES.map((size) => (
            <option key={size} value={size}>
              {t(`field.size${size}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('field.imageAlt')}>
        <input
          value={thumbnail.description || ''}
          maxLength={1024}
          onChange={(e) => onChange({ ...thumbnail, description: e.target.value })}
        />
      </Field>
      <Check
        label={t('field.thumbnailSpoiler')}
        checked={thumbnail.spoiler}
        onChange={(spoiler) => onChange({ ...thumbnail, spoiler })}
      />
    </div>
  );
}

export function ContentFields({
  component,
  galleryCount,
  onChange,
}: {
  component: Text | Separator | Gallery;
  galleryCount: number;
  onChange: (component: Text | Separator | Gallery) => void;
}) {
  const { t } = useI18n();
  switch (component.type) {
    case 10:
      return (
        <Field label={t('field.textContent')} hint={t('field.markdownHint')}>
          <textarea
            className="content-input"
            value={component.content}
            maxLength={4000}
            onChange={(e) => onChange({ ...component, content: e.target.value })}
            rows={5}
          />
        </Field>
      );
    case 14:
      return (
        <div className="field-stack">
          <Check
            label={t('field.showDivider')}
            checked={component.divider !== false}
            onChange={(divider) => onChange({ ...component, divider })}
          />
          <Field label={t('field.spacing')}>
            <select
              value={component.spacing || 1}
              onChange={(e) => onChange({ ...component, spacing: Number(e.target.value) as 1 | 2 })}
            >
              <option value={1}>{t('field.spacingSmall')}</option>
              <option value={2}>{t('field.spacingLarge')}</option>
            </select>
          </Field>
        </div>
      );
    case 12:
      return (
        <div className="field-stack">
          {component.items.map((item, i) => (
            <fieldset className="nested" key={i}>
              <legend>{t('field.mediaLegend', { index: i + 1 })}</legend>
              <button
                className="remove-nested icon-button"
                aria-label={t('field.deleteMedia', { index: i + 1 })}
                disabled={component.items.length === 1}
                onClick={() =>
                  onChange({ ...component, items: component.items.filter((_, n) => n !== i) })
                }
              >
                <X size={14} />
              </button>
              <div className="field-stack">
                <UrlField
                  value={item.media.url}
                  onChange={(url) =>
                    onChange({
                      ...component,
                      items: component.items.map((v, n) =>
                        n === i ? { ...v, media: { url } } : v,
                      ),
                    })
                  }
                />
                <Field label={t('field.mediaAlt')}>
                  <input
                    value={item.description || ''}
                    maxLength={1024}
                    onChange={(e) =>
                      onChange({
                        ...component,
                        items: component.items.map((v, n) =>
                          n === i ? { ...v, description: e.target.value } : v,
                        ),
                      })
                    }
                  />
                </Field>
                <Check
                  label={t('field.mediaSpoiler')}
                  checked={item.spoiler}
                  onChange={(spoiler) =>
                    onChange({
                      ...component,
                      items: component.items.map((v, n) => (n === i ? { ...v, spoiler } : v)),
                    })
                  }
                />
              </div>
            </fieldset>
          ))}
          <button
            className="add-small"
            disabled={galleryCount >= MAX_GALLERY_ITEMS}
            onClick={() =>
              onChange({ ...component, items: [...component.items, { media: { url: '' } }] })
            }
          >
            <Plus size={14} />
            {t('field.addMedia')}{' '}
            <span>{t('editor.galleryCount', { count: galleryCount, max: MAX_GALLERY_ITEMS })}</span>
          </button>
          <p className="field-hint">{t('field.mediaFormats')}</p>
        </div>
      );
  }
}
