import { describe, expect, it } from 'vitest';
import {
  adoptKeys,
  canInsert,
  canMove,
  getAt,
  listsIn,
  moveNode,
  moveTargets,
  nodeKey,
  pathLabel,
  removeAt,
  replaceAt,
  slotAt,
  type Path,
} from '../src/client/tree';
import { payloadSchema, type Container } from '../src/shared/design';
import * as f from './fixtures';

const root = (...components: unknown[]) =>
  payloadSchema.parse(f.payload(...components)).component as Container;
const contents = (tree: Container) => JSON.stringify(tree.components).match(/(?<=t":")[^"]+/g);

describe('editor tree', () => {
  it('allows exactly the placements the publishing schema accepts', () => {
    const nodes: [string, unknown, Path][] = [
      ['text', f.payload(f.text()), ['components', 0]],
      ['section', f.payload(f.section()), ['components', 0]],
      ['gallery', f.payload(f.gallery()), ['components', 0]],
      ['separator', f.payload({ type: 14 }), ['components', 0]],
      ['row', f.payload(f.row()), ['components', 0]],
      ['collapsible', f.payload(f.collapsible()), ['components', 0]],
      ['button', f.payload(f.row(f.button, f.button)), ['components', 0, 'components', 0]],
      ['menu', f.payload(f.row(f.menu(), f.button)), ['components', 0, 'components', 0]],
    ];
    const targets = [f.row(), f.collapsible(), f.row(f.menu())];
    for (const [name, value, path] of nodes) {
      const { components } = (value as { component: { components: unknown[] } }).component;
      const tree = root(...components, ...targets);
      const node = getAt(tree, path);
      for (const list of listsIn(tree)) {
        if (list.join() === path.slice(0, -1).join()) continue;
        const next = structuredClone(tree);
        getAt<unknown[]>(next, list).push(node);
        expect(canMove(tree, path, list), `${name} into ${slotAt(tree, list)}`).toBe(
          payloadSchema.safeParse({ component: next }).success,
        );
      }
    }
  });

  it('moves components between the card and collapsible items', () => {
    const tree = root(f.text('a'), f.collapsible(f.item(f.text('b')), f.item(f.text('c'))));
    // Taking "a" out shifts the Collapsible, so the destination path has to follow.
    const into = moveNode(tree, ['components', 0], ['components', 1, 'items', 1, 'components'], 0);
    expect(into.path).toEqual(['components', 0, 'items', 1, 'components', 0]);
    expect(contents(into.root)).toEqual(['b', 'a', 'c']);
    expect(pathLabel(into.path)).toBe('1.2.1');
    const across = moveNode(into.root, into.path, ['components', 0, 'items', 0, 'components'], 1);
    expect(contents(across.root)).toEqual(['b', 'a', 'c']);
    const out = moveNode(across.root, across.path, ['components'], 0);
    expect(out.path).toEqual(['components', 0]);
    expect(out.root).toEqual(tree);
    expect(contents(tree)).toEqual(['a', 'b', 'c']);
  });

  it('reorders within a list using positions from before the move', () => {
    const tree = root(f.text('a'), f.text('b'), f.text('c'));
    const move = (from: number, to: number) =>
      contents(moveNode(tree, ['components', from], ['components'], to).root);
    expect(move(0, 2)).toEqual(['b', 'a', 'c']);
    expect(move(0, 3)).toEqual(['b', 'c', 'a']);
    expect(move(2, 0)).toEqual(['c', 'a', 'b']);
    // Dropping a node beside itself changes nothing, and says so by returning the same root.
    for (const index of [1, 2])
      expect(moveNode(tree, ['components', 1], ['components'], index).root).toBe(tree);
  });

  it('refuses illegal moves and leaves the design untouched', () => {
    const tree = root(f.collapsible(f.item(), f.item()), f.collapsible(), f.row(f.menu()));
    const nested: Path = ['components', 0, 'items', 0, 'components'];
    expect(moveNode(tree, ['components', 1], nested, 0).root).toBe(tree);
    // A node can't move into itself.
    expect(canMove(tree, ['components', 0], nested)).toBe(false);
    const groups = root(f.section(f.menu()), f.row(f.menu()));
    expect(
      moveTargets(groups, ['components', 0, 'accessory', 'groups', 0, 'components', 0]),
    ).toEqual([]);
    const full = root(f.row(...Array(5).fill(f.button)), f.row());
    expect(canMove(full, ['components', 1, 'components', 0], ['components', 0, 'components'])).toBe(
      false,
    );
  });

  it('drops emptied rows and groups, but keeps a titled item waiting for content', () => {
    const rows = root(f.row(), f.row({ ...f.button, label: 'second' }));
    const merged = moveNode(
      rows,
      ['components', 0, 'components', 0],
      ['components', 1, 'components'],
      1,
    );
    expect(merged.root.components).toHaveLength(1);
    expect(merged.path).toEqual(['components', 0, 'components', 1]);
    // Dropping before the second row's button ends on the original path after the cleanup.
    const first = moveNode(
      rows,
      ['components', 0, 'components', 0],
      ['components', 1, 'components'],
      0,
    );
    expect(first.path).toEqual(['components', 0, 'components', 0]);
    expect(first.root).not.toBe(rows);
    expect(first.root.components).toEqual([f.row(f.button, { ...f.button, label: 'second' })]);
    const menus = root(
      f.row(f.menu({ components: [f.menuItem()] }, { label: 'Keep', components: [f.menuItem()] })),
    );
    const groups: Path = ['components', 0, 'components', 0, 'groups'];
    const joined = moveNode(
      menus,
      [...groups, 0, 'components', 0],
      [...groups, 1, 'components'],
      0,
    );
    expect(getAt(joined.root, groups)).toMatchObject([{ label: 'Keep', components: [{}, {}] }]);
    const items = root(f.collapsible());
    const emptied = moveNode(
      items,
      ['components', 0, 'items', 0, 'components', 0],
      ['components'],
      0,
    );
    expect(emptied.root.components[1]).toMatchObject({
      items: [{ label: 'Item', components: [] }],
    });
  });

  it('checks list, menu, gallery and card limits before inserting', () => {
    const list: Path = ['components', 0, 'components', 0, 'groups'];
    const menu = (n: number) => root(f.row(f.menu({ components: Array(n).fill(f.menuItem()) })));
    const group = { components: [f.menuItem()] };
    expect(canInsert(menu(7), list, group)).toBe(true);
    expect(canInsert(menu(8), list, group)).toBe(false);
    expect(canInsert(menu(8), [...list, 0, 'components'], f.menuItem())).toBe(false);
    const galleries = root(f.collapsible(f.item(f.gallery(9))));
    expect(canInsert(galleries, ['components'], f.gallery(1) as never)).toBe(true);
    expect(canInsert(galleries, ['components'], f.gallery(2) as never)).toBe(false);
    const cards = root(f.collapsible(f.item(...Array(37).fill(f.text()))));
    expect(canInsert(cards, ['components'], f.text())).toBe(true);
    expect(canInsert(cards, ['components'], f.row() as never)).toBe(false);
  });

  it('keeps node identity through edits, moves and re-parsing', () => {
    const tree = root(f.text('a'), f.collapsible(f.item(f.text('b'))));
    const path: Path = ['components', 1, 'items', 0, 'components', 0];
    const keys = [['components', 1], path.slice(0, 4), path].map((p) => nodeKey(getAt(tree, p)));
    expect(new Set(keys).size).toBe(3);
    const edited = replaceAt(tree, path, f.text('edited'));
    const shifted = removeAt(edited, ['components', 0]);
    const moved: Path = ['components', 0, ...path.slice(2)];
    expect(
      [['components', 0], moved.slice(0, 4), moved].map((p) => nodeKey(getAt(shifted, p))),
    ).toEqual(keys);
    const parsed = adoptKeys(structuredClone(shifted), shifted);
    expect(nodeKey(getAt(parsed, moved))).toBe(keys[2]);
    expect(JSON.stringify(parsed)).toBe(JSON.stringify(shifted));
  });
});
