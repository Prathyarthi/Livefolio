export type ColumnItems<T> = { id: string; items: T[] };

type HasId = { id: string };

/** Finds the column that is, or contains, the given card or column id. */
export function columnOf<T extends HasId, C extends ColumnItems<T>>(
  columns: readonly C[],
  id: string,
): C | undefined {
  return (
    columns.find((column) => column.id === id) ??
    columns.find((column) => column.items.some((item) => item.id === id))
  );
}

/** Puts a card at `index` of a column. Unknown ids leave the board unchanged. */
export function moveCard<T extends HasId, C extends ColumnItems<T>>(
  columns: readonly C[],
  cardId: string,
  toColumnId: string,
  index: number,
): C[] {
  const from = columnOf<T, C>(columns, cardId);
  const card = from?.items.find((item) => item.id === cardId);
  const target = columns.find((column) => column.id === toColumnId);
  if (!from || !card || !target) return [...columns];
  return columns.map((column) => {
    if (column.id !== from.id && column.id !== toColumnId) return column;
    const items = column.items.filter((item) => item.id !== cardId);
    if (column.id === toColumnId) {
      items.splice(Math.max(0, Math.min(index, items.length)), 0, card);
    }
    return { ...column, items };
  });
}

/** Where a card ended up: its column and the card above it, null at the top. */
export function cardPlace<T extends HasId, C extends ColumnItems<T>>(
  columns: readonly C[],
  cardId: string,
): { columnId: string; afterId: string | null } | null {
  const column = columns.find((item) => item.items.some((card) => card.id === cardId));
  if (!column) return null;
  const index = column.items.findIndex((card) => card.id === cardId);
  return { columnId: column.id, afterId: column.items[index - 1]?.id ?? null };
}
