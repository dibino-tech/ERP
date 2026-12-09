'use client';

import { Suspense } from 'react';
import type { ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { AppShell } from '../../src/ui/app-shell';
import { ToastProvider } from '../../src/ui/toast';
import { WorkspaceProvider } from '../../src/ui/workspace-context';

function Loading() {
  return (
    <div className="grid min-h-dvh place-items-center text-muted" role="status">
      <span className="flex items-center gap-2 text-sm">
        <LoaderCircle className="size-5 animate-spin text-accent" aria-hidden />
        در حال بارگذاری فضای کاری…
      </span>
    </div>
  );
}

export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <Suspense fallback={<Loading />}>
        <WorkspaceProvider fallback={<Loading />}>
          <AppShell>{children}</AppShell>
        </WorkspaceProvider>
      </Suspense>
    </ToastProvider>
  );
}
