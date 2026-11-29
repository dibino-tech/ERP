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
};

const SortableConfigContext = createContext<SortableCtx>({ layout: 'list', enabled: false });

export function useProjectSortableItem(id: string) {
  const cfg = useContext(SortableConfigContext);
  return useSortable({ id, disabled: !cfg.enabled });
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
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 2 : undefined,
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
  const itemClassName = cx(
    'relative',
    layout === 'grid' ? 'h-full' : '',
    isDragging && 'opacity-95 shadow-lg ring-2 ring-accent/40',
  );
  return (
    <div ref={setNodeRef} style={style} className={itemClassName} data-sortable-id={id}>
      {children({ dragHandle, itemClassName })}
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

  const onDragStart = ({ active: a }: DragStartEvent) => setActiveId(String(a.id));
  const onDragEnd = ({ active: a, over }: DragEndEvent) => {
    setActiveId(null);
    if (!over || a.id === over.id) return;
    onReorder(String(a.id), String(over.id));
  };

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
    <SortableConfigContext.Provider value={{ layout, enabled: true }}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={onDragStart} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <div className={listClassName}>
            {items.map((item) => (
              <SortableItem key={item.id} id={item.id} layout={layout}>
                {({ dragHandle }) => renderItem(item, { dragHandle })}
              </SortableItem>
            ))}
          </div>
        </SortableContext>
        <DragOverlay dropAnimation={{ duration: 200, easing: 'ease' }}>
          {active ? (
            <div className={cx('opacity-95', overlayClassName)}>
              {renderItem(active, {
                dragHandle: (
                  <span className="grid size-8 place-items-center rounded-lg bg-accent-soft text-accent">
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
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = ({ active: a, over }: DragEndEvent) => {
    if (!enabled || !over || a.id === over.id) return;
    onReorder(String(a.id), String(over.id));
  };

  return (
    <SortableConfigContext.Provider value={{ layout: 'list', enabled }}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          {children}
        </SortableContext>
      </DndContext>
    </SortableConfigContext.Provider>
  );
}