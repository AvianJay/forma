import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  Copy,
  Ellipsis,
  ExternalLink,
  GalleryHorizontalEnd,
  GripVertical,
  LayoutTemplate,
  Link2,
  ListCollapse,
  Minus,
  MousePointer2,
  Plus,
  Rows3,
  SquareMenu,
  Trash2,
  Type,
} from 'lucide-react';
import {
  childName,
  CONTAINER_CHILD_TYPES,
  countComponents,
  countGalleryItems,
  countMenuItems,
  createButton,
  createChild,
  createCollapsibleItem,
  createMenuGroup,
  createMenuItem,
  createOverflowMenu,
  duplicateNode,
  ITEM_CHILD_TYPES,
  MAX_COLLAPSIBLE_ITEMS,
  MAX_COMPONENTS,
  MAX_MENU_ITEMS,
  MAX_ROW_CHILDREN,
  MAX_SECTION_TEXTS,
  type Child,
  type CollapsibleItem,
  type Container,
  type Issue,
  type MenuGroup,
  type OverflowMenu,
  type Section,
} from '../shared/design';
import { useI18n } from '../shared/I18nContext';
import type { MessageKey } from '../shared/i18n';
import {
  ButtonFields,
  CollapsibleItemFields,
  ContentFields,
  Field,
  MenuItemFields,
  ThumbnailFields,
} from './Fields';
import {
  canInsert,
  canMove,
  getAt,
  indexOf,
  innerList,
  insertAt,
  kindAt,
  listOf,
  listsIn,
  moveNode,
  moveTargets,
  nodeKey,
  pathLabel,
  removeAt,
  replaceAt,
  revealKeys,
  ROOT_LIST,
  samePath,
  slotAt,
  slotRules,
  type EditorNode,
  type NodeKind,
  type Path,
} from './tree';

const icons = {
  10: Type,
  9: LayoutTemplate,
  12: GalleryHorizontalEnd,
  14: Minus,
  1: MousePointer2,
  24: ListCollapse,
  2: Link2,
  25: Ellipsis,
  26: ExternalLink,
  item: Rows3,
  group: SquareMenu,
};
const kindNames: Partial<Record<NodeKind, { title: MessageKey; noun: MessageKey }>> = {
  2: { title: 'component.button', noun: 'noun.button' },
  25: { title: 'component.menu', noun: 'noun.menu' },
  26: { title: 'component.menuItem', noun: 'noun.menuItem' },
  item: { title: 'component.collapsibleItem', noun: 'noun.collapsibleItem' },
  group: { title: 'component.menuGroup', noun: 'noun.menuGroup' },
};
const SPRING_OPEN_MS = 600;

type Drop = { key: string; position: 'above' | 'below' | 'into'; list: Path; index: number };
type Editor = {
  root: Container;
  issues: Issue[];
  open: ReadonlySet<string>;
  drag: Path | null;
  drop: Drop | null;
  focusKey: { current: string | null };
  setDrag: (path: Path | null) => void;
  setDrop: (drop: Drop | null) => void;
  toggle: (path: Path) => void;
  reveal: (key: string) => void;
  update: (path: Path, node: object) => void;
  add: (list: Path, node: EditorNode, index?: number) => void;
  remove: (path: Path) => void;
  move: (from: Path, list: Path, index: number) => void;
};
const EditorContext = createContext<Editor | null>(null);
const useEditor = () => useContext(EditorContext)!;

export function useOpenNodes(root: Container) {
  return useState<ReadonlySet<string>>(
    () => new Set(root.components.slice(0, 1).flatMap(revealKeys)),
  );
}

export function ComponentEditor({
  component: root,
  issues,
  open,
  setOpen,
  onChange,
}: {
  component: Container;
  issues: Issue[];
  open: ReadonlySet<string>;
  setOpen: (update: (previous: ReadonlySet<string>) => ReadonlySet<string>) => void;
  onChange: (component: Container) => void;
}) {
  const { t } = useI18n();
  const [drag, setDrag] = useState<Path | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const focusKey = useRef<string | null>(null);

  // One open sibling at a time keeps long lists scannable. Collapsible items stay independent,
  // so content can be dragged from one open item to another.
  function openNode(tree: Container, path: Path) {
    const list = listOf(path);
    const siblings =
      slotAt(tree, list) === 'collapsible' ? [] : getAt<object[]>(tree, list).map(nodeKey);
    const keys = revealKeys(getAt(tree, path));
    setOpen((previous) => {
      const next = new Set(previous);
      for (const key of siblings) next.delete(key);
      for (const key of keys) next.add(key);
      return next;
    });
  }

  const editor: Editor = {
    root,
    issues,
    open,
    drag,
    drop,
    focusKey,
    setDrag,
    setDrop,
    toggle(path) {
      const key = nodeKey(getAt(root, path));
      if (!open.has(key)) return openNode(root, path);
      setOpen((previous) => new Set([...previous].filter((other) => other !== key)));
    },
    reveal: (key) => setOpen((previous) => new Set([...previous, key])),
    update: (path, node) => onChange(replaceAt(root, path, node)),
    add(list, node, index = getAt<unknown[]>(root, list).length) {
      const next = insertAt(root, list, index, node);
      onChange(next);
      openNode(next, [...list, index]);
    },
    remove(path) {
      const siblings = getAt<object[]>(root, listOf(path));
      const neighbor = siblings[indexOf(path) + 1] ?? siblings[indexOf(path) - 1];
      const owner = path.length > 2 ? getAt<object>(root, path.slice(0, -2)) : null;
      focusKey.current = neighbor || owner ? nodeKey((neighbor ?? owner)!) : null;
      onChange(removeAt(root, path));
    },
    move(from, list, index) {
      const node = getAt(root, from);
      const result = moveNode(root, from, list, index);
      if (result.root === root || samePath(result.path, from)) return;
      const position = indexOf(result.path);
      const last = getAt<unknown[]>(result.root, listOf(result.path)).length - 1;
      // React keeps focus on a moved arrow button, unless it just became disabled or remounted.
      if (!samePath(listOf(from), list) || position === 0 || position === last)
        focusKey.current = nodeKey(node);
      onChange(result.root);
      // The moved node keeps its own open state. Open whatever now contains it, and leave
      // everything else alone so several nodes can be moved in a row.
      const containers = result.path.flatMap((part, i) =>
        typeof part === 'number' && i < result.path.length - 1
          ? nodeKey(getAt(result.root, result.path.slice(0, i + 1)))
          : [],
      );
      setOpen((previous) => new Set([...previous, ...containers]));
      const { noun } = kindNames[kindAt(root, from)] ?? { noun: 'noun.component' as const };
      setAnnouncement(t('component.moved', { name: t(noun), index: pathLabel(result.path) }));
    },
  };

  return (
    <EditorContext.Provider value={editor}>
      <div
        onDragOver={() => drop && setDrop(null)}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null);
        }}
      >
        <NodeList list={ROOT_LIST} />
        <Palette list={ROOT_LIST} />
      </div>
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>
    </EditorContext.Provider>
  );
}

function NodeList({ list }: { list: Path }) {
  const { root } = useEditor();
  const nodes = getAt<EditorNode[]>(root, list);
  return (
    <div className="component-list">
      {nodes.map((node, index) => (
        <NodeBlock key={nodeKey(node)} path={[...list, index]} siblings={nodes.length} />
      ))}
    </div>
  );
}

function nodeSummary(node: EditorNode): string {
  if ('label' in node) return node.label || '';
  if ('content' in node)
    return node.content
      .split('\n', 1)[0]
      .replace(/^[#>\-\s]+|\*{1,3}|__|~~|\|\||`/g, '')
      .slice(0, 60);
  return '';
}

function NodeBlock({ path, siblings }: { path: Path; siblings: number }) {
  const { locale, t } = useI18n();
  const editor = useEditor();
  const { root, drag, drop } = editor;
  const node = getAt(root, path);
  const key = nodeKey(node);
  const kind = kindAt(root, path);
  const list = listOf(path);
  const index = indexOf(path);
  const names = kindNames[kind];
  const label = { name: t(names?.noun ?? 'noun.component'), index: pathLabel(path) };
  const title = names ? t(names.title) : childName(kind as Child['type'], locale);
  const summary = nodeSummary(node);
  const Icon = icons[kind];
  const alwaysOpen = kind === 'group';
  const isOpen = alwaysOpen || editor.open.has(key);
  const jsonPath = ['component', ...path].join('.');
  const hasIssue = editor.issues.some(
    (issue) => issue.path === jsonPath || issue.path.startsWith(jsonPath + '.'),
  );
  const isDragging = !!drag && samePath(drag, path);
  const heading = useRef<HTMLElement>(null);
  const springTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (editor.focusKey.current !== key) return;
    editor.focusKey.current = null;
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'nearest' });
  });
  function cancelSpring() {
    clearTimeout(springTimer.current);
    springTimer.current = undefined;
  }
  useEffect(() => {
    if (!drag) cancelSpring();
    return cancelSpring;
  }, [drag]);

  // The deepest block that can legally take the dragged node wins; others pass the event up.
  function findDrop(event: DragEvent): Drop | 'stay' | null {
    if (!drag) return null;
    if (samePath(drag, path)) return 'stay';
    if (canMove(root, drag, list)) {
      const rect = event.currentTarget.getBoundingClientRect();
      const above = event.clientY <= rect.top + rect.height / 2;
      return { key, list, index: above ? index : index + 1, position: above ? 'above' : 'below' };
    }
    const inner = innerList(root, path);
    if (!inner || !canMove(root, drag, inner)) return null;
    if (samePath(inner, listOf(drag))) return 'stay';
    return { key, list: inner, index: getAt<unknown[]>(root, inner).length, position: 'into' };
  }
  function onDragOver(event: DragEvent) {
    if (!drag) return;
    if (
      !isOpen &&
      springTimer.current === undefined &&
      listsIn(node, path).some((nested) => canMove(root, drag, nested))
    )
      springTimer.current = setTimeout(() => editor.reveal(key), SPRING_OPEN_MS);
    const next = findDrop(event);
    if (!next) return;
    event.stopPropagation();
    if (next === 'stay') {
      if (drop) editor.setDrop(null);
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (drop?.key !== next.key || drop.position !== next.position) editor.setDrop(next);
  }
  function onDrop(event: DragEvent) {
    const target = findDrop(event);
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    if (drag && target !== 'stay') editor.move(drag, target.list, target.index);
    editor.setDrag(null);
    editor.setDrop(null);
  }

  const headingContent = (
    <>
      <span className="component-icon">
        <Icon size={16} aria-hidden="true" />
      </span>
      <span className="component-name">{title}</span>
      <span className="component-index">{String(index + 1).padStart(2, '0')}</span>
      {hasIssue && (
        <span className="component-issue" title={t('component.hasIssue')}>
          <CircleAlert size={13} aria-hidden="true" />
          <span className="sr-only">{t('component.hasIssue')}</span>
        </span>
      )}
      {summary && <span className="component-summary">{summary}</span>}
    </>
  );
  return (
    <article
      className={[
        'component-block',
        path.length > 2 && 'nested-block',
        isOpen && !alwaysOpen && 'selected',
        isDragging && 'dragging',
        drop?.key === key && `drop-${drop.position}`,
      ]
        .filter(Boolean)
        .join(' ')}
      onDragOver={onDragOver}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node)) return;
        cancelSpring();
        if (drop?.key === key) editor.setDrop(null);
      }}
      onDrop={onDrop}
    >
      <div className="component-toolbar">
        {/* Pointer-only shortcut. The arrow buttons and "Move to" cover keyboard and touch. */}
        <div
          className="drag-handle"
          draggable
          aria-hidden="true"
          title={t('component.dragTitle')}
          onDragStart={(event) => {
            // A private type keeps a missed drop from pasting text into a nearby field.
            event.dataTransfer.setData('application/x-forma-node', pathLabel(path));
            event.dataTransfer.effectAllowed = 'move';
            const block = event.currentTarget.closest('.component-block');
            if (block) event.dataTransfer.setDragImage(block, 20, 20);
            editor.setDrag(path);
          }}
          onDragEnd={() => {
            editor.setDrag(null);
            editor.setDrop(null);
          }}
        >
          <GripVertical className="grip" size={15} />
        </div>
        {alwaysOpen ? (
          <span
            className="component-select"
            tabIndex={-1}
            ref={heading as React.RefObject<HTMLSpanElement>}
          >
            {headingContent}
          </span>
        ) : (
          <button
            type="button"
            className="component-select"
            ref={heading as React.RefObject<HTMLButtonElement>}
            aria-expanded={isOpen}
            onClick={() => editor.toggle(path)}
          >
            {headingContent}
          </button>
        )}
        <div className="component-actions">
          <button
            type="button"
            className="icon-button"
            aria-label={t('component.moveUpLabel', label)}
            title={t('component.moveUp')}
            disabled={index === 0}
            onClick={() => editor.move(path, list, index - 1)}
          >
            <ArrowUp size={14} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t('component.moveDownLabel', label)}
            title={t('component.moveDown')}
            disabled={index === siblings - 1}
            onClick={() => editor.move(path, list, index + 2)}
          >
            <ArrowDown size={14} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t('component.copyLabel', label)}
            title={t('component.copy')}
            disabled={!canInsert(root, list, node)}
            onClick={() => editor.add(list, duplicateNode(node), index + 1)}
          >
            <Copy size={14} />
          </button>
          <button
            type="button"
            className="icon-button danger"
            aria-label={t('component.deleteLabel', label)}
            title={t('component.delete')}
            disabled={siblings === 1 && !slotRules(slotAt(root, list)).keepWhenEmpty}
            onClick={() => editor.remove(path)}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      {isOpen && (
        <div className="component-fields">
          <NodeFields path={path} />
          <MoveTo path={path} />
        </div>
      )}
    </article>
  );
}

function MoveTo({ path }: { path: Path }) {
  const { t } = useI18n();
  const { root, move } = useEditor();
  const targets = moveTargets(root, path);
  if (!targets.length) return null;
  const describe = (list: Path) => {
    const owner = listOf(list);
    const name = {
      container: 'component.moveToRoot',
      item: 'component.collapsibleItem',
      row: 'component.row',
      collapsible: 'component.collapsible',
      menu: 'component.menu',
      group: 'component.menuGroup',
    } as const;
    const slot = slotAt(root, list);
    if (slot === 'container') return t(name[slot]);
    const label = getAt<{ label?: string }>(root, owner).label;
    return `${t(name[slot])} ${pathLabel(owner)}${label ? ` · ${label}` : ''}`;
  };
  return (
    <div className="move-to">
      <Field label={t('component.moveTo')}>
        <select
          value=""
          onChange={(event) => {
            const list = targets[Number(event.target.value)];
            move(path, list, getAt<unknown[]>(root, list).length);
          }}
        >
          <option value="" disabled>
            {t('component.moveToChoose')}
          </option>
          {targets.map((list, i) => (
            <option key={list.join('.')} value={i}>
              {describe(list)}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

function NodeFields({ path }: { path: Path }) {
  const { root, update } = useEditor();
  const node = getAt(root, path);
  const onChange = (value: object) => update(path, value);
  if (!('type' in node))
    return kindAt(root, path) === 'item' ? (
      <CollapsibleItemEditor path={path} />
    ) : (
      <MenuGroupEditor path={path} />
    );
  switch (node.type) {
    case 1:
      return <RowEditor path={path} />;
    case 9:
      return <SectionEditor path={path} />;
    case 24:
      return <CollapsibleEditor path={path} />;
    case 25:
      return <MenuEditor path={path} />;
    case 2:
      return <ButtonFields button={node} onChange={onChange} />;
    case 26:
      return <MenuItemFields item={node} onChange={onChange} />;
    default:
      return (
        <ContentFields
          component={node}
          galleryCount={countGalleryItems(root)}
          onChange={onChange}
        />
      );
  }
}

function AddButton({
  list,
  create,
  label,
  usage,
}: {
  list: Path;
  create: () => EditorNode;
  label: string;
  usage?: string;
}) {
  const { root, add } = useEditor();
  return (
    <button
      type="button"
      className="add-small"
      disabled={!canInsert(root, list, create())}
      onClick={() => add(list, create())}
    >
      <Plus size={14} />
      {label} {usage && <span>{usage}</span>}
    </button>
  );
}

function RowEditor({ path }: { path: Path }) {
  const { locale, t } = useI18n();
  const { root } = useEditor();
  const list = [...path, 'components'];
  const usage = `${getAt<unknown[]>(root, list).length}/${MAX_ROW_CHILDREN}`;
  return (
    <div className="field-stack">
      <NodeList list={list} />
      <div className="add-pair">
        <AddButton
          list={list}
          create={() => createButton(locale)}
          label={t('field.addButton')}
          usage={usage}
        />
        <AddButton
          list={list}
          create={() => createOverflowMenu(locale)}
          label={t('field.addMenu')}
          usage={usage}
        />
      </div>
    </div>
  );
}

function CollapsibleEditor({ path }: { path: Path }) {
  const { locale, t } = useI18n();
  const { root } = useEditor();
  const list = [...path, 'items'];
  return (
    <div className="field-stack">
      <NodeList list={list} />
      <AddButton
        list={list}
        create={() => createCollapsibleItem(locale)}
        label={t('field.addCollapsibleItem')}
        usage={`${getAt<unknown[]>(root, list).length}/${MAX_COLLAPSIBLE_ITEMS}`}
      />
    </div>
  );
}

function CollapsibleItemEditor({ path }: { path: Path }) {
  const { t } = useI18n();
  const { root, update } = useEditor();
  const item = getAt<CollapsibleItem>(root, path);
  const list = [...path, 'components'];
  return (
    <div className="field-stack">
      <CollapsibleItemFields item={item} onChange={(value) => update(path, value)} />
      {item.components.length ? (
        <NodeList list={list} />
      ) : (
        <p className="empty-list">{t('component.emptyItem')}</p>
      )}
      <Palette list={list} />
    </div>
  );
}

function MenuEditor({ path }: { path: Path }) {
  const { locale, t } = useI18n();
  const { root } = useEditor();
  const list = [...path, 'groups'];
  return (
    <div className="field-stack">
      <p className="field-hint">
        {t('field.menuHint')}{' '}
        {t('field.menuUsage', {
          count: countMenuItems(getAt<OverflowMenu>(root, path)),
          max: MAX_MENU_ITEMS,
        })}
      </p>
      <NodeList list={list} />
      <AddButton
        list={list}
        create={() => createMenuGroup(locale)}
        label={t('field.addMenuGroup')}
      />
    </div>
  );
}

function MenuGroupEditor({ path }: { path: Path }) {
  const { locale, t } = useI18n();
  const { root, update } = useEditor();
  const group = getAt<MenuGroup>(root, path);
  const list = [...path, 'components'];
  return (
    <div className="field-stack">
      <Field label={t('field.menuGroupLabel')}>
        <input
          value={group.label || ''}
          maxLength={80}
          onChange={(e) => update(path, { ...group, label: e.target.value || undefined })}
        />
      </Field>
      <NodeList list={list} />
      <AddButton list={list} create={() => createMenuItem(locale)} label={t('field.addMenuItem')} />
    </div>
  );
}

function SectionEditor({ path }: { path: Path }) {
  const { locale, t } = useI18n();
  const { root, update } = useEditor();
  const section = getAt<Section>(root, path);
  const { accessory } = section;
  const full = countComponents(root) >= MAX_COMPONENTS;
  const onChange = (value: Section) => update(path, value);
  const setAccessory = (value: Section['accessory']) => onChange({ ...section, accessory: value });
  const setText = (index: number, content: string) =>
    onChange({
      ...section,
      components: section.components.map((text, i) => (i === index ? { ...text, content } : text)),
    });
  const accessories: Record<number, () => Section['accessory']> = {
    11: () => ({ type: 11, media: { url: '' } }),
    2: () => ({ ...createButton(locale), label: t('starter.learnMore') }),
    25: () => createOverflowMenu(locale),
  };
  return (
    <div className="field-stack">
      {section.components.map((text, i) => (
        <div className="nested text-nested" key={i}>
          <Field label={t('field.sectionText', { index: i + 1 })}>
            <textarea rows={3} value={text.content} onChange={(e) => setText(i, e.target.value)} />
          </Field>
          {section.components.length > 1 && (
            <button
              type="button"
              className="text-action"
              onClick={() =>
                onChange({ ...section, components: section.components.filter((_, n) => n !== i) })
              }
            >
              {t('field.removeParagraph')}
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        className="add-small"
        disabled={full || section.components.length >= MAX_SECTION_TEXTS}
        onClick={() =>
          onChange({
            ...section,
            components: [...section.components, { type: 10, content: t('starter.paragraph') }],
          })
        }
      >
        <Plus size={14} />
        {t('field.addParagraph')}{' '}
        <span>
          {section.components.length}/{MAX_SECTION_TEXTS}
        </span>
      </button>
      <Field label={t('field.accessory')}>
        <select
          value={accessory.type}
          onChange={(e) => setAccessory(accessories[Number(e.target.value)]())}
        >
          <option value={11}>{t('field.thumbnail')}</option>
          <option value={2}>{t('field.linkButton')}</option>
          {/* A menu needs one more component than the accessory it replaces: its first item. */}
          <option value={25} disabled={full && accessory.type !== 25}>
            {t('component.menu')}
          </option>
        </select>
      </Field>
      {accessory.type === 11 && <ThumbnailFields thumbnail={accessory} onChange={setAccessory} />}
      {accessory.type === 2 && <ButtonFields button={accessory} onChange={setAccessory} />}
      {accessory.type === 25 && <MenuEditor path={[...path, 'accessory']} />}
    </div>
  );
}

function Palette({ list }: { list: Path }): ReactNode {
  const { locale, t } = useI18n();
  const { root, add } = useEditor();
  const isRoot = samePath(list, ROOT_LIST);
  const heading = isRoot
    ? t('component.add')
    : t('component.addTo', { index: pathLabel(listOf(list)) });
  return (
    <div className="add-components" role="group" aria-label={heading}>
      <div>
        <Plus size={14} />
        {heading}
      </div>
      <div className="component-palette">
        {(isRoot ? CONTAINER_CHILD_TYPES : ITEM_CHILD_TYPES).map((type) => {
          const Icon = icons[type];
          return (
            <button
              type="button"
              key={type}
              disabled={!canInsert(root, list, createChild(type, locale))}
              onClick={() => add(list, createChild(type, locale))}
            >
              <Icon size={17} />
              <span>{childName(type, locale)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
