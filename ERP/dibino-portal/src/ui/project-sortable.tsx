'use client';

import type { CSSProperties, ReactNode, RefCallback } from 'react';
import {
  DndContext,
  type CollisionDetection,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  rectIntersection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DraggableAttributes,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { SyntheticListenerMap } from '@dnd-kit/core/dist/hooks/utilities';
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { cx } from './primitives';

type SortableCtx = {
  layout: 'grid' | 'list';
  enabled: boolean;
  activeId: string | null;
  overId: string | null;
};

const SortableConfigContext = createContext<SortableCtx>({
  layout: 'list',
  enabled: false,
  activeId: null,
  overId: null,
});

/** ماسک/جای خالی ثابت در لیست (هم‌قد کارت تقریبی). */
const SLOT_MIN_H = 'min-h-[12.5rem]';

const listCollision: CollisionDetection = (args) => {
  const byPointer = pointerWithin(args);
  if (byPointer.length) return byPointer;
  return closestCenter(args);
};

const gridCollision: CollisionDetection = (args) => {
  const byPointer = pointerWithin(args);
  if (byPointer.length) return byPointer;
  const byRect = rectIntersection(args);
  if (byRect.length) return byRect;
  return closestCenter(args);
};

export function useProjectSortableItem(id: string) {
  const cfg = useContext(SortableConfigContext);
  return useSortable({ id, disabled: !cfg.enabled });
}

export function useProjectSortableActiveId(): string | null {
  return useContext(SortableConfigContext).activeId;
}

export function useProjectSortableOverId(): string | null {
  return useContext(SortableConfigContext).overId;
}

function DropPlacementMask({ variant, className }: { variant: 'source' | 'target'; className?: string }) {
  return (
    <div
      className={cx(
        'sortable-drop-mask pointer-events-none flex w-full items-center justify-center rounded-2xl border-2 border-dashed',
        SLOT_MIN_H,
        variant === 'target' ? 'border-accent bg-accent-soft/40' : 'border-accent/55 bg-accent-soft/25',
        className,
      )}
      aria-hidden
    >
      <span
        className={cx(
          'mx-2 rounded-full px-3 py-1 text-center text-xs font-bold shadow-sm',
          variant === 'target' ? 'bg-accent text-on-accent' : 'bg-surface text-accent',
        )}
      >
        {variant === 'target' ? 'رها کنید — اینجا قرار می‌گیرد' : 'جای قبلی'}
      </span>
    </div>
  );
}

export function ProjectSortableHandle({
  setActivatorNodeRef,
  attributes,
  listeners,
  className,
}: {
  setActivatorNodeRef: RefCallback<HTMLButtonElement>;
  attributes: DraggableAttributes;
  listeners: SyntheticListenerMap | undefined;
  className?: string;
}) {
  return (
    <button
      type="button"
      ref={setActivatorNodeRef}
      className={cx(
        'relative z-30 grid size-8 shrink-0 touch-none place-items-center rounded-lg text-muted transition-colors',
        'cursor-grab hover:bg-accent-soft hover:text-accent active:cursor-grabbing',
        className,
      )}
      aria-label="جابه‌جایی"
      {...attributes}
      {...listeners}
    >
      <GripVertical className="size-4" aria-hidden />
    </button>
  );
}

function SortableItem({
  id,
  disabled,
  layout,
  children,
}: {
  id: string;
  disabled?: boolean;
  layout: 'grid' | 'list';
  children: (ctx: { dragHandle: ReactNode; itemClassName: string }) => ReactNode;
}) {
  const cfg = useContext(SortableConfigContext);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging, isOver } = useSortable({
    id,
    disabled,
  });
  const isDropTarget = Boolean(cfg.activeId && cfg.activeId !== id && (cfg.overId === id || isOver));
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    position: 'relative',
    zIndex: isDropTarget ? 3 : isDragging ? 2 : undefined,
  };
  const dragHandle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      className={cx(
        'relative z-30 grid size-8 shrink-0 touch-none place-items-center rounded-lg text-muted transition-colors',
        disabled ? 'cursor-not-allowed opacity-40' : 'cursor-grab hover:bg-accent-soft hover:text-accent active:cursor-grabbing',
        isDragging && 'text-accent',
      )}
      aria-label="جابه‌جایی"
      {...attributes}
      {...listeners}
    >
      <GripVertical className="size-4" aria-hidden />
    </button>
  );
  const shellClass = cx('w-full rounded-2xl', layout === 'grid' ? 'h-full' : '', isDropTarget && 'ring-2 ring-accent ring-offset-2 ring-offset-surface');

  return (
    <div ref={setNodeRef} style={style} className={shellClass} data-sortable-id={id} data-sortable-dragging={isDragging || undefined}>
      {isDragging ? <DropPlacementMask variant="source" className="absolute inset-0 z-20" /> : null}
      {isDropTarget && !isDragging ? <DropPlacementMask variant="target" className="absolute inset-0 z-20" /> : null}
      <div
        className={cx(
          'relative rounded-2xl',
          isDragging && 'pointer-events-none invisible',
          isDropTarget && !isDragging && 'pointer-events-none opacity-50',
        )}
      >
        {children({ dragHandle, itemClassName: shellClass })}
      </div>
    </div>
  );
}

function useSortableDnD<T extends { id: string }>(
  items: T[],
  enabled: boolean,
  layout: 'grid' | 'list',
  onReorderIds: (fromId: string, toId: string, viewIds: string[]) => void,
) {
  const ids = useMemo(() => items.map((i) => i.id), [items]);
  const lastOverRef = useRef<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const strategy = layout === 'grid' ? rectSortingStrategy : verticalListSortingStrategy;
  const collision = layout === 'grid' ? gridCollision : listCollision;

  const clear = useCallback(() => {
    setActiveId(null);
    setOverId(null);
  }, []);

  const onDragStart = useCallback(({ active: a }: DragStartEvent) => {
    if (!enabled) return;
    setActiveId(String(a.id));
  }, [enabled]);

  const onDragOver = useCallback(({ over }: DragOverEvent) => {
    const next = over?.id != null ? String(over.id) : null;
    lastOverRef.current = next;
    setOverId(next);
  }, []);

  const onDragEnd = useCallback(
    ({ active: a, over }: DragEndEvent) => {
      if (!enabled) {
        clear();
        lastOverRef.current = null;
        return;
      }
      const fromId = String(a.id);
      const toId = (over?.id != null ? String(over.id) : null) ?? lastOverRef.current;
      clear();
      lastOverRef.current = null;
      if (!toId || fromId === toId) return;
      const oldIndex = ids.indexOf(fromId);
      const newIndex = ids.indexOf(toId);
      if (oldIndex < 0 || newIndex < 0) return;
      onReorderIds(fromId, toId, ids);
    },
    [clear, enabled, ids, onReorderIds],
  );

  return {
    ids,
    activeId,
    overId,
    sensors,
    strategy,
    collision,
    active: activeId ? items.find((i) => i.id === activeId) : undefined,
    onDragStart,
    onDragOver,
    onDragEnd,
    onDragCancel: clear,
    ctx: { layout, enabled, activeId, overId } satisfies SortableCtx,
  };
}

export function ProjectSortableList<T extends { id: string }>({
  items,
  enabled,
  layout,
  onReorder,
  renderItem,
  listClassName,
  overlayClassName,
}: {
  items: T[];
  enabled: boolean;
  layout: 'grid' | 'list';
  onReorder: (fromId: string, toId: string, viewIds: string[]) => void;
  renderItem: (item: T, ctx: { dragHandle: ReactNode | null }) => ReactNode;
  listClassName?: string;
  overlayClassName?: string;
}) {
  const dnd = useSortableDnD(items, enabled, layout, onReorder);

  if (!enabled) {
    return (
      <div className={listClassName}>
        {items.map((item) => (
          <div key={item.id}>{renderItem(item, { dragHandle: null })}</div>
        ))}
      </div>
    );
  }

  return (
    <SortableConfigContext.Provider value={dnd.ctx}>
      <DndContext
        sensors={dnd.sensors}
        collisionDetection={dnd.collision}
        onDragStart={dnd.onDragStart}
        onDragOver={dnd.onDragOver}
        onDragEnd={dnd.onDragEnd}
        onDragCancel={dnd.onDragCancel}
      >
        <SortableContext items={dnd.ids} strategy={dnd.strategy}>
          <div className={listClassName} data-sortable-active={dnd.activeId ?? undefined}>
            {items.map((item) => (
              <SortableItem key={item.id} id={item.id} layout={layout}>
                {({ dragHandle }) => renderItem(item, { dragHandle })}
              </SortableItem>
            ))}
          </div>
        </SortableContext>
        <DragOverlay adjustScale={layout === 'grid'} dropAnimation={{ duration: 200, easing: 'ease' }}>
          {dnd.active ? (
            <div className={cx('cursor-grabbing shadow-xl ring-2 ring-accent/60', overlayClassName)}>
              {renderItem(dnd.active, {
                dragHandle: (
                  <span className="relative z-30 grid size-8 place-items-center rounded-lg bg-accent text-on-accent">
                    <GripVertical className="size-4" aria-hidden />
                  </span>
                ),
              })}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </SortableConfigContext.Provider>
  );
}

/** فقط زمینهٔ DnD برای جدول یا لیست سفارشی (مثلاً داشبورد). */
export function ProjectSortableRoot({
  items,
  enabled,
  onReorder,
  children,
}: {
  items: Array<{ id: string }>;
  enabled: boolean;
  onReorder: (fromId: string, toId: string, viewIds: string[]) => void;
  children: ReactNode;
}) {
  const dnd = useSortableDnD(items, enabled, 'list', onReorder);

  return (
    <SortableConfigContext.Provider value={dnd.ctx}>
      <DndContext
        sensors={dnd.sensors}
        collisionDetection={dnd.collision}
        onDragStart={dnd.onDragStart}
        onDragOver={dnd.onDragOver}
        onDragEnd={dnd.onDragEnd}
        onDragCancel={dnd.onDragCancel}
      >
        <SortableContext items={dnd.ids} strategy={dnd.strategy}>
          {children}
        </SortableContext>
      </DndContext>
    </SortableConfigContext.Provider>
  );
}
