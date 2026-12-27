'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { AccessInfo } from '../access';
import { canUserWrite, hasPermission, isSystemAdmin, userPermissions } from '../roles';
import type { PermissionKey } from '../roles';
import { ConflictError, fetchWorkspace, fetchWorkspaceIfChanged, logoutRequest, saveWorkspaceApi, takeInitialWorkspace } from '../api-client';
import { toPersianDigits } from '../jalali';
import type { AuthUser, WorkspaceMember, WorkspacePayload } from '../types';
import { createEmptyWorkspace, mergeWorkspaces } from '../workspace-config';
import { useToast } from './toast';

export type SyncState = 'synced' | 'saving' | 'error';

interface WorkspaceContextValue {
  user: AuthUser;
  access: AccessInfo;
  workspace: WorkspacePayload;
  storageMode: 'mongo';
  isAdmin: boolean;
  canEdit: boolean;
  permissions: Set<PermissionKey>;
  can: (permission: PermissionKey) => boolean;
  /** شناسهٔ عضو متناظر با کاربر فعلی (یا null). */
  me: WorkspaceMember | null;
  update: (mutator: (draft: WorkspacePayload) => void) => void;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  memberName: (value: string) => string;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);
/**
 * وضعیت ذخیره جدا از داده نگه داشته می‌شود: تغییرش (در حال ذخیره ← ذخیره شد) فقط نشانگر نوار بالا را
 * دوباره رسم می‌کند، نه کل صفحه را (پیش‌تر هر ویرایش دو رندر اضافهٔ کل درخت می‌ساخت).
 */
const SyncContext = createContext<SyncState>('synced');

export function useSyncState(): SyncState {
  return useContext(SyncContext);
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}

const SAVE_DEBOUNCE_MS = 500;

export function WorkspaceProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [access, setAccess] = useState<AccessInfo | null>(null);
  const [workspace, setWorkspace] = useState<WorkspacePayload>(createEmptyWorkspace);
  const [storageMode, setStorageMode] = useState<'mongo'>('mongo');
  const [sync, setSync] = useState<SyncState>('synced');

  const current = useRef<WorkspacePayload>(workspace);
  const serverBase = useRef<WorkspacePayload>(workspace);
  const dirty = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const goLogin = useCallback(() => {
    router.replace(`/login?next=${encodeURIComponent(pathname || '/dashboard')}`);
  }, [router, pathname]);

  const apply = useCallback((next: WorkspacePayload) => {
    current.current = next;
    setWorkspace(next);
  }, []);

  // بارگذاری نشست و داده در یک درخواست: پاسخ /api/workspace کاربر را هم دارد و 401 یعنی نشست نیست.
  // درخواست معمولاً پیش‌تر (اسکریپت head یا پس از ورود) شروع شده است؛ این provider در layout می‌ماند
  // و با جابه‌جایی بین صفحه‌ها دوباره بارگذاری نمی‌شود.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await takeInitialWorkspace();
        if (!alive) return;
        if (!res.user) {
          goLogin();
          return;
        }
        serverBase.current = structuredClone(res.workspace);
        apply(res.workspace);
        setAccess(res.access);
        setStorageMode(res.storageMode);
        setUser(res.user);
      } catch (error) {
        if (error instanceof Error && error.message === 'UNAUTHORIZED') goLogin();
        else toast(error instanceof Error ? error.message : 'بارگذاری ناموفق بود.', 'error');
      }
    })();
    return () => {
      alive = false;
    };
    // فقط یک بار در شروع
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flush = useCallback(async () => {
    for (let attempt = 0; attempt < 3 && dirty.current; attempt += 1) {
      dirty.current = false;
      const snapshot = structuredClone(current.current);
      try {
        const res = await saveWorkspaceApi(snapshot, serverBase.current.revision);
        setStorageMode(res.storageMode);
        if (res.access) setAccess(res.access);
        serverBase.current = structuredClone(res.workspace);
        if (!dirty.current) apply(res.workspace);
        else current.current = { ...current.current, revision: res.workspace.revision };
        setSync('synced');
        return;
      } catch (reason) {
        if (!(reason instanceof ConflictError)) throw reason;
        const { merged, conflicts } = mergeWorkspaces(serverBase.current, current.current, reason.current);
        serverBase.current = structuredClone(reason.current);
        apply(merged);
        toast(
          conflicts.length
            ? `هم‌زمان کاربر دیگری ${toPersianDigits(conflicts.length)} مورد مشترک را تغییر داده بود؛ نسخهٔ سرور نگه داشته شد.`
            : 'تغییرات کاربر دیگر دریافت و با تغییرات شما ادغام شد.',
        );
        dirty.current = JSON.stringify(merged) !== JSON.stringify(reason.current);
      }
    }
    if (!dirty.current) setSync('synced');
  }, [apply, toast]);

  const schedule = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      queue.current = queue.current.then(flush).catch((reason: unknown) => {
        setSync('error');
        if (reason instanceof Error && reason.message === 'UNAUTHORIZED') {
          toast('نشست شما منقضی شده است؛ دوباره وارد شوید.', 'error');
          goLogin();
          return;
        }
        toast(reason instanceof Error ? reason.message : 'ذخیره‌سازی ناموفق بود.', 'error');
        // دادهٔ معتبر سرور برگردانده می‌شود تا UI با سرور یکی بماند.
        apply(structuredClone(serverBase.current));
      });
    }, SAVE_DEBOUNCE_MS);
  }, [flush, toast, goLogin, apply]);

  const canEdit = canUserWrite(user);

  const update = useCallback(
    (mutator: (draft: WorkspacePayload) => void) => {
      if (!canEdit) {
        toast('حساب شما فقط اجازهٔ مشاهده دارد.', 'error');
        return;
      }
      const draft = structuredClone(current.current);
      mutator(draft);
      draft.updatedAt = new Date().toISOString();
      apply(draft);
      dirty.current = true;
      setSync('saving');
      schedule();
    },
    [apply, canEdit, schedule, toast],
  );

  // دریافت دوره‌ای تغییرات دیگران
  useEffect(() => {
    if (!user) return;
    const id = window.setInterval(() => {
      if (dirty.current || document.hidden) return;
      const active = document.activeElement;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return;
      void fetchWorkspaceIfChanged(serverBase.current.revision)
        .then((res) => {
          if (!res || dirty.current || res.workspace.revision === serverBase.current.revision) return;
          serverBase.current = structuredClone(res.workspace);
          apply(res.workspace);
          setAccess(res.access);
        })
        .catch(() => undefined);
    }, 30000);
    return () => window.clearInterval(id);
  }, [user, apply]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetchWorkspace();
      serverBase.current = structuredClone(res.workspace);
      apply(res.workspace);
      setAccess(res.access);
      setStorageMode(res.storageMode);
      if (res.user) setUser(res.user);
    } catch {
      // ignore transient refresh failure
    }
  }, [apply]);

  const logout = useCallback(async () => {
    await logoutRequest();
    router.replace('/login');
  }, [router]);

  const value = useMemo<WorkspaceContextValue | null>(() => {
    if (!user || !access) return null;
    const byId = new Map(workspace.members.map((m) => [m.id, m.name]));
    const permissions = userPermissions(user);
    return {
      user,
      access,
      workspace,
      storageMode,
      isAdmin: isSystemAdmin(user),
      canEdit,
      permissions,
      can: (permission: PermissionKey) => hasPermission(user, permission),
      me: access.member,
      update,
      refresh,
      logout,
      memberName: (v: string) => byId.get(v) ?? v,
    };
  }, [user, access, workspace, storageMode, canEdit, update, refresh, logout]);

  return (
    <SyncContext.Provider value={sync}>
      <WorkspaceContext.Provider value={value}>{user && access ? children : fallback}</WorkspaceContext.Provider>
    </SyncContext.Provider>
  );
}
