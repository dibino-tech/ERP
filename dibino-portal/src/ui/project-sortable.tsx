'use client';

import type { CSSProperties, ReactNode, RefCallback } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  type DragEndEvent,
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
import { createContext, useContext, useMemo, useState } from 'react';
import { cx } from './primitives';

type SortableCtx = {
  layout: 'grid' | 'list';
  enabled: boolean;
  activeId: string | null;
};

const SortableConfigContext = createContext<SortableCtx>({ layout: 'list', enabled: false, activeId: null });

export function useProjectSortableItem(id: string) {
  const cfg = useContext(SortableConfigContext);
  return useSortable({ id, disabled: !cfg.enabled });
}

export function useProjectSortableActiveId(): string | null {
  return useContext(SortableConfigContext).activeId;
}

function DropPlacementMask({ variant }: { variant: 'source' | 'target' }) {
  return (
    <div
      className={cx(
        'sortable-drop-mask pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[inherit]',
        'border-2 border-dashed',
        variant === 'target' ? 'border-accent bg-accent-soft/35' : 'border-accent/50 bg-accent-soft/20',
      )}
      aria-hidden
    >
      <span
        className={cx(
          'rounded-full px-3 py-1 text-xs font-bold shadow-sm',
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
        'grid size-8 shrink-0 touch-none place-items-center rounded-lg text-muted transition-colors',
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
  const isDropTarget = Boolean(cfg.activeId && cfg.activeId !== id && isOver);
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 1 : isDropTarget ? 2 : undefined,
  };
  const dragHandle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      className={cx(
        'grid size-8 shrink-0 touch-none place-items-center rounded-lg text-muted transition-colors',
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
  const shellClass = cx(
    'relative rounded-2xl',
    layout === 'grid' ? 'h-full' : '',
    isDropTarget && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
  );
  return (
    <div ref={setNodeRef} style={style} className={shellClass} data-sortable-id={id}>
      {isDropTarget ? <DropPlacementMask variant="target" /> : null}
      {isDragging ? <DropPlacementMask variant="source" /> : null}
      <div
        className={cx(
          'rounded-[inherit] transition-opacity duration-150',
          isDragging && 'pointer-events-none opacity-0',
          isDropTarget && 'opacity-55',
        )}
        aria-hidden={isDragging || undefined}
      >
        {children({ dragHandle, itemClassName: shellClass })}
      </div>
    </div>
  );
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
  onReorder: (fromId: string, toId: string) => void;
  renderItem: (item: T, ctx: { dragHandle: ReactNode | null }) => ReactNode;
  listClassName?: string;
  overlayClassName?: string;
}) {
  const ids = useMemo(() => items.map((i) => i.id), [items]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const active = activeId ? items.find((i) => i.id === activeId) : undefined;
  const strategy = layout === 'grid' ? rectSortingStrategy : verticalListSortingStrategy;

  const clearDrag = () => setActiveId(null);
  const onDragStart = ({ active: a }: DragStartEvent) => setActiveId(String(a.id));
  const onDragEnd = ({ active: a, over }: DragEndEvent) => {
    clearDrag();
    if (!over || a.id === over.id) return;
    onReorder(String(a.id), String(over.id));
  };
  const onDragCancel = () => clearDrag();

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
    <SortableConfigContext.Provider value={{ layout, enabled: true, activeId }}>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
      >
        <SortableContext items={ids} strategy={strategy}>
          <div className={listClassName} data-sortable-active={activeId ?? undefined}>
            {items.map((item) => (
              <SortableItem key={item.id} id={item.id} layout={layout}>
                {({ dragHandle }) => renderItem(item, { dragHandle })}
              </SortableItem>
            ))}
          </div>
        </SortableContext>
        <DragOverlay dropAnimation={{ duration: 220, easing: 'cubic-bezier(0.18, 0.67, 0.28, 1)' }}>
          {active ? (
            <div className={cx('cursor-grabbing opacity-95 shadow-xl ring-2 ring-accent/50', overlayClassName)}>
              {renderItem(active, {
                dragHandle: (
                  <span className="grid size-8 place-items-center rounded-lg bg-accent text-on-accent">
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
  onReorder: (fromId: string, toId: string) => void;
  children: ReactNode;
}) {
  const ids = useMemo(() => items.map((i) => i.id), [items]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const clearDrag = () => setActiveId(null);
  const onDragStart = ({ active: a }: DragStartEvent) => enabled && setActiveId(String(a.id));
  const onDragEnd = ({ active: a, over }: DragEndEvent) => {
    clearDrag();
    if (!enabled || !over || a.id === over.id) return;
    onReorder(String(a.id), String(over.id));
  };
  const onDragCancel = () => clearDrag();

  return (
    <SortableConfigContext.Provider value={{ layout: 'list', enabled, activeId }}>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          {children}
        </SortableContext>
      </DndContext>
    </SortableConfigContext.Provider>
  );
}