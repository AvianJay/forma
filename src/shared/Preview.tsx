import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  isHttpUrl,
  normalizeMediaUrl,
  type Button,
  type Child,
  type Collapsible,
  type Container,
  type MenuItem,
  type OverflowMenu,
  type Section,
} from './design';
import { useI18n } from './I18nContext';

type MdNode = { type: string; value?: string; children?: MdNode[]; data?: Record<string, unknown> };
function remarkSpoilers(revealTitle: string) {
  return (tree: MdNode) => {
    const visit = (node: MdNode) => {
      if (!node.children) return;
      node.children = node.children.flatMap((child) => {
        if (child.type !== 'text' || !child.value?.includes('||')) {
          visit(child);
          return [child];
        }
        return child.value
          .split(/(\|\|[^|]+\|\|)/g)
          .filter(Boolean)
          .map((value) =>
            value.startsWith('||') && value.endsWith('||')
              ? {
                  type: 'spoiler',
                  data: {
                    hName: 'span',
                    hProperties: {
                      className: 'text-spoiler',
                      tabIndex: 0,
                      title: revealTitle,
                    },
                  },
                  children: [{ type: 'text', value: value.slice(2, -2) }],
                }
              : { type: 'text', value },
          );
      });
    };
    visit(tree);
  };
}

function Spoiler({
  hidden,
  compact = false,
  children,
}: {
  hidden?: boolean;
  compact?: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return hidden ? (
    <details className={compact ? 'spoiler compact' : 'spoiler'}>
      {compact ? (
        <summary aria-label={t('preview.reveal')} title={t('preview.reveal')}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </summary>
      ) : (
        <summary>{t('preview.reveal')}</summary>
      )}
      {children}
    </details>
  ) : (
    children
  );
}

function Media({
  url,
  description,
  thumbnail = false,
}: {
  url: string;
  description?: string | null;
  thumbnail?: boolean;
}) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const normalized = normalizeMediaUrl(url);
  const video = !thumbnail && /\.(mp4|mov|webm)(?:[?#]|$)/i.test(normalized);
  if (!isHttpUrl(normalized))
    return (
      <div className="media-placeholder">
        {thumbnail ? t('preview.thumbnail') : t('preview.addMediaUrl')}
      </div>
    );
  // A thumbnail can be as small as 40px, too small for the message and link below.
  if (failed && thumbnail)
    return (
      <a
        className="media-placeholder"
        href={normalized}
        target="_blank"
        rel="noreferrer"
        title={t('preview.mediaFailed')}
        aria-label={`${t('preview.mediaFailed')} ${t('preview.openOriginal')}`}
      >
        ↗
      </a>
    );
  if (failed)
    return (
      <div className="media-placeholder">
        {t('preview.mediaFailed')}
        <a href={normalized} target="_blank" rel="noreferrer">
          {t('preview.openOriginal')}
        </a>
      </div>
    );
  return video ? (
    <video
      src={normalized}
      controls
      playsInline
      preload="metadata"
      aria-label={description || t('preview.video')}
      onError={() => setFailed(true)}
    />
  ) : (
    <img
      src={normalized}
      alt={description || (thumbnail ? t('preview.thumbnail') : t('preview.galleryImage'))}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

function Emoji({ emoji }: { emoji: Button['emoji'] }) {
  if (!emoji?.id) return emoji?.name ? <span className="emoji">{emoji.name}</span> : null;
  return (
    <img
      className="emoji"
      alt={emoji.name || 'emoji'}
      src={normalizeMediaUrl(
        `https://cdn.discordapp.com/emojis/${emoji.id}.${emoji.animated ? 'gif' : 'png'}`,
      )}
    />
  );
}

function linkProps({ url, disabled }: Button | MenuItem) {
  const href = !disabled && isHttpUrl(url) ? url : undefined;
  return {
    href,
    // An anchor without href has no role of its own to announce as unavailable.
    role: href ? undefined : 'link',
    'aria-disabled': href ? undefined : true,
    target: '_blank',
    rel: 'noreferrer',
  };
}

function LinkButton({ button }: { button: Button }) {
  return (
    <a className={`discord-button ${button.disabled ? 'disabled' : ''}`} {...linkProps(button)}>
      <Emoji emoji={button.emoji} />
      {button.label}
      <span aria-hidden="true">↗</span>
    </a>
  );
}

// Native popovers and details keep menus and Collapsibles working on public pages, which
// don't run React in the browser. They also provide keyboard, Escape and focus handling.
function MenuButton({ menu }: { menu: OverflowMenu }) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div className="discord-overflow" style={{ '--menu-anchor': `--menu-${id}` } as CSSProperties}>
      <button
        type="button"
        className="discord-button"
        popoverTarget={id}
        aria-label={t('preview.openMenu')}
        title={t('preview.openMenu')}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      <div
        className="discord-menu"
        id={id}
        popover="auto"
        role="group"
        aria-label={t('preview.menu')}
      >
        {menu.groups.map((group, i) => (
          <div
            className="menu-group"
            key={i}
            role={group.label ? 'group' : undefined}
            aria-labelledby={group.label ? `${id}-${i}` : undefined}
          >
            {group.label && (
              <div className="menu-group-label" id={`${id}-${i}`}>
                {group.label}
              </div>
            )}
            {group.components.map((item, n) => (
              <a
                className={`menu-item ${item.disabled ? 'disabled' : ''}`}
                key={n}
                {...linkProps(item)}
              >
                <Emoji emoji={item.emoji} />
                <span className="menu-item-text">
                  <span>{item.label}</span>
                  {item.description && <small>{item.description}</small>}
                </span>
                <span aria-hidden="true">↗</span>
              </a>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// The browser owns each item's open state. The editor supplies stable keys so that state
// follows its item when others are moved or removed; static pages can use the index.
type KeyOf = (node: object, index: number) => string | number;
const byIndex: KeyOf = (_, index) => index;

function CollapsibleView({ component, keyOf }: { component: Collapsible; keyOf: KeyOf }) {
  return (
    <div className="discord-collapsible">
      {component.items.map((item, i) => (
        <details key={keyOf(item, i)} open={!!item.expanded}>
          <summary>
            <span className="collapsible-heading">
              <span className="collapsible-label">{item.label}</span>
              {item.description && (
                <span className="collapsible-description">{item.description}</span>
              )}
            </span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m9 5 7 7-7 7" />
            </svg>
          </summary>
          <div className="collapsible-content">
            {item.components.map((child, n) => (
              <ComponentView key={keyOf(child, n)} component={child} keyOf={keyOf} />
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}

function Accessory({ accessory }: { accessory: Section['accessory'] }) {
  switch (accessory.type) {
    case 2:
      return <LinkButton button={accessory} />;
    case 25:
      return <MenuButton menu={accessory} />;
    case 11:
      return (
        <div className={`discord-thumbnail size-${accessory.size ?? 0}`}>
          <Spoiler hidden={accessory.spoiler} compact>
            <Media
              key={accessory.media.url}
              thumbnail
              url={accessory.media.url}
              description={accessory.description}
            />
          </Spoiler>
        </div>
      );
  }
}

function TextContent({ content }: { content: string }) {
  const { t } = useI18n();
  return (
    <div className="discord-markdown">
      <Markdown
        remarkPlugins={[remarkGfm, [remarkSpoilers, t('preview.revealTitle')]]}
        skipHtml
        urlTransform={(value) => (isHttpUrl(value) ? value : '')}
        components={{
          a: (props) => <a {...props} target="_blank" rel="noreferrer" />,
          img: ({ alt }) => <span>{alt}</span>,
        }}
      >
        {content}
      </Markdown>
    </div>
  );
}

function ComponentView({ component, keyOf }: { component: Child; keyOf: KeyOf }) {
  switch (component.type) {
    case 10:
      return <TextContent content={component.content} />;
    case 14:
      return (
        <div
          className={`discord-separator ${component.divider !== false ? 'with-line' : ''} ${component.spacing === 2 ? 'large' : ''}`}
        />
      );
    case 1:
      return (
        <div className="discord-actions">
          {component.components.map((child, i) =>
            child.type === 25 ? (
              <MenuButton key={i} menu={child} />
            ) : (
              <LinkButton key={i} button={child} />
            ),
          )}
        </div>
      );
    case 9:
      return (
        <div className="discord-section">
          <div>
            {component.components.map((text, i) => (
              <TextContent key={i} content={text.content} />
            ))}
          </div>
          <Accessory accessory={component.accessory} />
        </div>
      );
    case 12:
      return (
        <div className={`discord-gallery items-${component.items.length}`}>
          {component.items.map((item, i) => (
            <div className="gallery-item" key={i}>
              <Spoiler hidden={item.spoiler}>
                <Media key={item.media.url} url={item.media.url} description={item.description} />
              </Spoiler>
            </div>
          ))}
        </div>
      );
    case 24:
      return <CollapsibleView component={component} keyOf={keyOf} />;
  }
}

export function Preview({ component, keyOf = byIndex }: { component: Container; keyOf?: KeyOf }) {
  return (
    <div
      className="discord-card"
      style={
        {
          '--accent':
            component.accent_color == null
              ? 'transparent'
              : `#${component.accent_color.toString(16).padStart(6, '0')}`,
        } as CSSProperties
      }
    >
      <Spoiler hidden={component.spoiler}>
        {component.components.map((child, i) => (
          <ComponentView key={keyOf(child, i)} component={child} keyOf={keyOf} />
        ))}
      </Spoiler>
    </div>
  );
}
