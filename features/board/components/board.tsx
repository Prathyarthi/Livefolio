"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  closestCorners,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cardPlace, columnOf, moveCard } from "@/features/board/lib/move";
import { cn } from "@/lib/utils";

export type BoardColumn<T> = {
  id: string;
  /** Plain name, also read out by screen readers. */
  name: string;
  icon?: ReactNode;
  /** All cards in the column, which can be more than are loaded. */
  count?: number;
  /** More cards than this shows a warning. Nothing is blocked. */
  limit?: number | null;
  items: T[];
  /** Shown under the cards, such as a button to load more. */
  footer?: ReactNode;
  action?: ReactNode;
};

export type BoardMove<T> = {
  item: T;
  toColumnId: string;
  /** Card it was dropped under. Null means the top. */
  afterId: string | null;
};

/**
 * Cards in columns, moved by mouse, touch or keyboard (Space, arrows, Space).
 *
 * A move shows straight away. `onMove` should resolve once `columns` holds the
 * saved result. If it rejects, or the caller decides against the move, the
 * card returns to where `columns` says it is.
 */
export function Board<T extends { id: string }>({
  columns,
  label,
  itemLabel,
  renderCard,
  canMove,
  onMove,
  emptyText = "Nothing here",
  className,
}: {
  columns: BoardColumn<T>[];
  label: string;
  itemLabel: (item: T) => string;
  renderCard: (item: T) => ReactNode;
  canMove: (item: T) => boolean;
  onMove: (move: BoardMove<T>) => Promise<unknown>;
  emptyText?: string;
  className?: string;
}) {
  // What the board shows while a card is moving or a move is being saved.
  const [draft, setDraft] = useState<BoardColumn<T>[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const beforeDrag = useRef<BoardColumn<T>[] | null>(null);
  const dragging = useRef(false);
  const saving = useRef(0);

  // Only card order comes from the draft, so counts and content stay current.
  const shown = draft ? withOrder(columns, draft) : columns;
  const active = activeId
    ? shown.flatMap((column) => column.items).find((item) => item.id === activeId)
    : undefined;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A short hold, so the board still scrolls with a swipe.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const detectCollision: CollisionDetection = (args) => {
    const under = pointerWithin(args);
    // Without a pointer (keyboard), or outside every column, use the nearest.
    if (under.length === 0) return closestCorners(args);
    const column = shown.find((item) => under.some((hit) => hit.id === item.id));
    if (!column) return under;
    const cards = new Set<UniqueIdentifier>(column.items.map((item) => item.id));
    const nearest = closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter((item) =>
        cards.has(item.id),
      ),
    });
    return nearest.length > 0 ? nearest : [{ id: column.id }];
  };

  function settle() {
    if (!dragging.current && saving.current === 0) setDraft(null);
  }

  function onDragOver({ active: card, over }: DragOverEvent) {
    if (!over) return;
    const cardId = String(card.id);
    const overId = String(over.id);
    const from = columnOf<T, BoardColumn<T>>(shown, cardId);
    const to = columnOf<T, BoardColumn<T>>(shown, overId);
    if (!from || !to || from.id === to.id) return;
    const overIndex = to.items.findIndex((item) => item.id === overId);
    const below =
      overIndex >= 0 &&
      card.rect.current.translated !== null &&
      card.rect.current.translated.top > over.rect.top + over.rect.height / 2;
    const index = overIndex < 0 ? to.items.length : overIndex + (below ? 1 : 0);
    setDraft(moveCard<T, BoardColumn<T>>(shown, cardId, to.id, index));
  }

  function finishDrag() {
    dragging.current = false;
    setActiveId(null);
  }

  function cancelDrag() {
    finishDrag();
    setDraft(beforeDrag.current);
    settle();
  }

  async function onDragEnd({ active: card, over }: DragEndEvent) {
    const cardId = String(card.id);
    const start = beforeDrag.current ?? columns;
    const item = start
      .flatMap((column) => column.items)
      .find((candidate) => candidate.id === cardId);
    if (!over || !item) return cancelDrag();

    let next = shown;
    const column = columnOf<T, BoardColumn<T>>(shown, cardId);
    const overIndex =
      column?.items.findIndex((candidate) => candidate.id === over.id) ?? -1;
    if (column && overIndex >= 0) {
      next = moveCard<T, BoardColumn<T>>(shown, cardId, column.id, overIndex);
    }
    const was = cardPlace<T, BoardColumn<T>>(start, cardId);
    const now = cardPlace<T, BoardColumn<T>>(next, cardId);
    if (!now || (was?.columnId === now.columnId && was.afterId === now.afterId)) {
      return cancelDrag();
    }

    finishDrag();
    setDraft(next);
    saving.current += 1;
    try {
      await onMove({ item, toColumnId: now.columnId, afterId: now.afterId });
    } catch {
      // The caller reports why. Dropping the draft puts the card back.
    } finally {
      saving.current -= 1;
      settle();
    }
  }

  function describe(id: UniqueIdentifier) {
    const item = shown.flatMap((column) => column.items).find((card) => card.id === id);
    return item ? itemLabel(item) : "Card";
  }
  function position(id: UniqueIdentifier) {
    const column = columnOf<T, BoardColumn<T>>(shown, String(id));
    if (!column) return "";
    const index = column.items.findIndex((item) => item.id === id);
    return index < 0
      ? column.name
      : `${column.name}, position ${index + 1} of ${column.items.length}`;
  }
  const announcements: Announcements = {
    onDragStart: ({ active: card }) =>
      `Picked up ${describe(card.id)} in ${position(card.id)}.`,
    onDragOver: ({ active: card, over }) =>
      over ? `${describe(card.id)} is over ${position(over.id)}.` : undefined,
    onDragEnd: ({ active: card, over }) =>
      over
        ? `Dropped ${describe(card.id)} in ${position(over.id)}.`
        : `${describe(card.id)} went back.`,
    onDragCancel: ({ active: card }) =>
      `Cancelled. ${describe(card.id)} went back.`,
  };

  return (
    <DndContext
      // A fixed id keeps server and client markup the same.
      id={label}
      sensors={sensors}
      collisionDetection={detectCollision}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "Press Space to pick up a card, the arrow keys to move it, Space to drop it and Escape to cancel.",
        },
      }}
      onDragStart={({ active: card }) => {
        dragging.current = true;
        beforeDrag.current = draft;
        setActiveId(String(card.id));
      }}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={cancelDrag}
    >
      <div
        role="group"
        aria-label={label}
        className={cn("flex min-h-0 gap-3 overflow-x-auto", className)}
      >
        {shown.map((column) => (
          <Column
            key={column.id}
            column={column}
            canMove={canMove}
            itemLabel={itemLabel}
            renderCard={renderCard}
            emptyText={emptyText}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {active ? (
          <div className="cursor-grabbing rounded-[var(--radius-md)] shadow-lg">
            {renderCard(active)}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

/** Current cards in the draft's order. New cards appear, removed ones go. */
function withOrder<T extends { id: string }>(
  columns: BoardColumn<T>[],
  draft: BoardColumn<T>[],
): BoardColumn<T>[] {
  const current = new Map(
    columns.flatMap((column) => column.items.map((item) => [item.id, item] as const)),
  );
  const placed = new Set(draft.flatMap((column) => column.items.map((item) => item.id)));
  return columns.map((column) => {
    const ordered = draft.find((item) => item.id === column.id)?.items ?? [];
    const items = [
      ...ordered.flatMap((item) => current.get(item.id) ?? []),
      ...column.items.filter((item) => !placed.has(item.id)),
    ];
    return {
      ...column,
      items,
      count:
        column.count === undefined
          ? undefined
          : column.count + items.length - column.items.length,
    };
  });
}

function Column<T extends { id: string }>({
  column,
  canMove,
  itemLabel,
  renderCard,
  emptyText,
}: {
  column: BoardColumn<T>;
  canMove: (item: T) => boolean;
  itemLabel: (item: T) => string;
  renderCard: (item: T) => ReactNode;
  emptyText: string;
}) {
  const { setNodeRef } = useDroppable({ id: column.id });
  const titleId = `column-${column.id}`;
  const count = column.count ?? column.items.length;
  const over = Boolean(column.limit && count > column.limit);
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={titleId}
      className="flex w-[17rem] shrink-0 flex-col rounded-[var(--radius-lg)] bg-surface-sunken dark:bg-white/3 md:w-auto md:max-w-[26rem] md:min-w-[13.25rem] md:flex-1"
    >
      <header className="flex h-10 shrink-0 items-center gap-2 px-3">
        {column.icon}
        <p
          id={titleId}
          className="min-w-0 truncate text-sm font-medium text-text-primary"
        >
          {column.name}
        </p>
        <span
          className={cn(
            "text-xs whitespace-nowrap tabular-nums",
            over ? "font-medium text-danger" : "text-text-muted",
          )}
          title={column.limit ? `Limit: ${column.limit}` : undefined}
        >
          {column.limit ? `${count} of ${column.limit}` : count}
          {over ? <span className="sr-only">, over the limit</span> : null}
        </span>
        {column.action ? <div className="ml-auto">{column.action}</div> : null}
      </header>
      <SortableContext
        items={column.items.map((item) => item.id)}
        strategy={verticalListSortingStrategy}
      >
        <ul className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
          {column.items.map((item) => (
            <Card
              key={item.id}
              id={item.id}
              label={itemLabel(item)}
              disabled={!canMove(item)}
            >
              {renderCard(item)}
            </Card>
          ))}
          {column.items.length === 0 ? (
            <li className="px-1 py-2 text-xs text-text-muted">{emptyText}</li>
          ) : null}
          {column.footer ? <li>{column.footer}</li> : null}
        </ul>
      </SortableContext>
    </section>
  );
}

function Card({
  id,
  label,
  disabled,
  children,
}: {
  id: string;
  label: string;
  disabled: boolean;
  children: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(isDragging && "opacity-40")}
    >
      {disabled ? (
        children
      ) : (
        <div
          // Naming the activator keeps keys pressed on a link or menu inside
          // the card from starting a drag.
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          role="group"
          aria-label={label}
          className="cursor-grab touch-manipulation rounded-[var(--radius-md)] outline-none focus-visible:shadow-[var(--shadow-focus)]"
        >
          {children}
        </div>
      )}
    </li>
  );
}
