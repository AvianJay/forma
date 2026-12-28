import {
  CONTAINER_CHILD_TYPES,
  countComponents,
  countGalleryItems,
  countMenuItems,
  ITEM_CHILD_TYPES,
  MAX_COLLAPSIBLE_ITEMS,
  MAX_COMPONENTS,
  MAX_GALLERY_ITEMS,
  MAX_MENU_GROUPS,
  MAX_MENU_ITEMS,
  MAX_ROW_CHILDREN,
  ROW_CHILD_TYPES,
  type Button,
  type Child,
  type CollapsibleItem,
  type Container,
  type MenuGroup,
  type MenuItem,
  type OverflowMenu,
} from '../shared/design';

// The visual editor addresses nested content by JSON path, for example
// ['components', 2, 'items', 0, 'components', 1]. Paths always refer to one immutable root.
export type Path = readonly (string | number)[];
export type EditorNode = Child | Button | OverflowMenu | MenuItem | MenuGroup | CollapsibleItem;
export type NodeKind = Exclude<EditorNode, MenuGroup | CollapsibleItem>['type'] | 'item' | 'group';
export type SlotKind = 'container' | 'item' | 'row' | 'collapsible' | 'menu' | 'group';

const slots: Record<
  SlotKind,
  {
    accepts: readonly NodeKind[];
    max: number;
    // Rows, Collapsibles and groups have no meaning once emptied, unlike the card itself or a
    // titled item, which stay in place and wait for new content.
    keepWhenEmpty: boolean;
  }
> = {
  container: { accepts: CONTAINER_CHILD_TYPES, max: MAX_COMPONENTS - 1, keepWhenEmpty: true },
  item: { accepts: ITEM_CHILD_TYPES, max: MAX_COMPONENTS, keepWhenEmpty: true },
  row: { accepts: ROW_CHILD_TYPES, max: MAX_ROW_CHILDREN, keepWhenEmpty: false },
  collapsible: { accepts: ['item'], max: MAX_COLLAPSIBLE_ITEMS, keepWhenEmpty: false },
  menu: { accepts: ['group'], max: MAX_MENU_GROUPS, keepWhenEmpty: false },
  group: { accepts: [26], max: MAX_MENU_ITEMS, keepWhenEmpty: false },
};

export const ROOT_LIST: Path = ['components'];
export const slotRules = (slot: SlotKind) => slots[slot];
export const samePath = (a: Path, b: Path) =>
  a.length === b.length && a.every((part, i) => part === b[i]);
const startsWith = (path: Path, prefix: Path) =>
  path.length >= prefix.length && prefix.every((part, i) => part === path[i]);
export const listOf = (path: Path): Path => path.slice(0, -1);
export const indexOf = (path: Path) => path.at(-1) as number;

export function getAt<T = EditorNode>(root: Container, path: Path): T {
  return path.reduce<unknown>(
    (value, part) => (value as Record<string | number, unknown> | undefined)?.[part],
    root,
  ) as T;
}

export function slotAt(root: Container, list: Path): SlotKind {
  const owner = getAt<{ type?: number }>(root, listOf(list));
  switch (list.at(-1)) {
    case 'items':
      return 'collapsible';
    case 'groups':
      return 'menu';
    default:
      if (owner.type === 17) return 'container';
      if (owner.type === 1) return 'row';
      return list.at(-3) === 'items' ? 'item' : 'group';
  }
}

export function kindAt(root: Container, path: Path): NodeKind {
  const node = getAt(root, path);
  if ('type' in node) return node.type;
  return slotAt(root, listOf(path)) === 'collapsible' ? 'item' : 'group';
}

// "3.1.2" is the second component in the first item of component 3.
export const pathLabel = (path: Path) =>
  path
    .filter((part) => typeof part === 'number')
    .map((part) => part + 1)
    .join('.');

// Stable identities survive edits and moves, so open panels, focus and React state follow the
// content instead of its index. They live outside the design and are never serialized.
const keys = new WeakMap<object, string>();
let nextKey = 0;
export function nodeKey(node: object): string {
  let key = keys.get(node);
  if (!key) keys.set(node, (key = 'n' + nextKey++));
  return key;
}
function inherit<T extends object>(next: T, previous: object): T {
  if (next !== previous) keys.set(next, nodeKey(previous));
  return next;
}
// Parsing creates new objects. Match them to the previous tree by position.
export function adoptKeys<T>(next: T, previous: unknown): T {
  if (!next || !previous || typeof next !== 'object' || typeof previous !== 'object') return next;
  if (Array.isArray(next) !== Array.isArray(previous)) return next;
  if (!Array.isArray(next)) inherit(next, previous);
  for (const [key, value] of Object.entries(next))
    adoptKeys(value, (previous as Record<string, unknown>)[key]);
  return next;
}

function rebuild(value: unknown, path: Path, change: (value: unknown) => unknown): unknown {
  if (!path.length) return change(value);
  const [part, ...rest] = path;
  const copy = Array.isArray(value)
    ? [...value]
    : inherit({ ...(value as object) }, value as object);
  const target = copy as Record<string | number, unknown>;
  target[part] = rebuild(target[part], rest, change);
  return copy;
}

export function replaceAt(root: Container, path: Path, node: object): Container {
  return rebuild(root, path, (previous) => inherit(node, previous as object)) as Container;
}

export function insertAt(root: Container, list: Path, index: number, node: EditorNode): Container {
  return rebuild(root, list, (value) => {
    const nodes = value as EditorNode[];
    return [...nodes.slice(0, index), node, ...nodes.slice(index)];
  }) as Container;
}

export function removeAt(root: Container, path: Path): Container {
  return rebuild(root, listOf(path), (value) =>
    (value as EditorNode[]).filter((_, i) => i !== indexOf(path)),
  ) as Container;
}

// Where `path` points after the node at `removed` is taken out of its list.
function shift(path: Path, removed: Path): Path {
  const at = removed.length - 1;
  if (path.length <= at || !startsWith(path, listOf(removed))) return path;
  const index = path[at] as number;
  return index > indexOf(removed) ? [...path.slice(0, at), index - 1, ...path.slice(at + 1)] : path;
}

export function listsIn(node: object, path: Path = []): Path[] {
  return Object.entries(node).flatMap(([key, value]) => {
    // Section text and gallery media are edited in place; they are not movable nodes.
    if (key === 'accessory') return listsIn(value as object, [...path, key]);
    if (!Array.isArray(value) || (node as { type?: number }).type === 9) return [];
    if ((node as { type?: number }).type === 12) return [];
    const list = [...path, key];
    return [list, ...value.flatMap((child, i) => listsIn(child as object, [...list, i]))];
  });
}

// Menu content stays inside its own menu. Its labels and limits only make sense there.
const menuPath = (path: Path) => path.slice(0, path.lastIndexOf('groups'));

// The nested list a node holds directly, where content dropped onto the node itself goes.
export function innerList(root: Container, path: Path): Path | null {
  const list = listsIn(getAt(root, path)).find((nested) => nested.length === 1);
  return list ? [...path, ...list] : null;
}

// Whether a new or duplicated node still fits its list and the limits of the whole card.
export function canInsert(root: Container, list: Path, node: EditorNode): boolean {
  const slot = slotAt(root, list);
  if (
    getAt<unknown[]>(root, list).length >= slots[slot].max ||
    countComponents(root) + countComponents(node) > MAX_COMPONENTS ||
    countGalleryItems(root) + countGalleryItems(node) > MAX_GALLERY_ITEMS
  )
    return false;
  if (slot !== 'menu' && slot !== 'group') return true;
  const menu = getAt<OverflowMenu>(root, menuPath(list));
  return countMenuItems(menu) + countComponents(node) <= MAX_MENU_ITEMS;
}

export function canMove(root: Container, from: Path, list: Path): boolean {
  if (samePath(listOf(from), list)) return true;
  if (startsWith(list, from)) return false;
  const kind = kindAt(root, from);
  const { accepts, max } = slots[slotAt(root, list)];
  if (!accepts.includes(kind) || getAt<unknown[]>(root, list).length >= max) return false;
  return (kind !== 26 && kind !== 'group') || samePath(menuPath(from), menuPath(list));
}

// `index` counts positions before the move, as shown by the drop indicator. Returns the same
// root when nothing moved. Paths can't tell: removing an emptied row may shift the moved node
// back onto the path it came from.
export function moveNode(
  root: Container,
  from: Path,
  list: Path,
  index: number,
): { root: Container; path: Path } {
  if (!canMove(root, from, list)) return { root, path: from };
  const node = getAt(root, from);
  let next = removeAt(root, from);
  let path = shift([...list, index], from);
  if (samePath(listOf(from), list) && samePath(path, from)) return { root, path };
  next = insertAt(next, listOf(path), indexOf(path), node);

  const source = listOf(from);
  if (
    !slots[slotAt(root, source)].keepWhenEmpty &&
    !samePath(source, list) &&
    !getAt<unknown[]>(next, source).length
  ) {
    next = removeAt(next, listOf(source));
    path = shift(path, listOf(source));
  }
  return { root: next, path };
}

export function moveTargets(root: Container, from: Path): Path[] {
  return listsIn(root).filter((list) => !samePath(list, listOf(from)) && canMove(root, from, list));
}

// Keys to open together: a list with a single entry opens it too, so its fields stay one click away.
export function revealKeys(node: object): string[] {
  const direct = 'accessory' in node ? (node.accessory as object) : node;
  const list = listsIn(direct).find((path) => path.length === 1);
  const children = list ? (direct as Record<string, object[]>)[list[0]] : [];
  return [nodeKey(node), ...(children.length === 1 ? revealKeys(children[0]) : [])];
}
