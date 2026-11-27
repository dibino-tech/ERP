'use client';

import Link from 'next/link';
import { LayoutDashboard } from 'lucide-react';
import { toPersianDigits } from '../../../src/jalali';
import { EmptyState } from '../../../src/ui/empty-state';
import { PageHeader } from '../../../src/ui/primitives';
import { useWorkspace } from '../../../src/ui/workspace-context';

export default function DashboardPage() {
  const { workspace } = useWorkspace();
  return (
    <>
      <PageHeader icon={LayoutDashboard} title="داشبورد" subtitle={`${toPersianDigits(workspace.projects.length)} پروژه`} />
      <div className="card">
        <EmptyState art="dashboard" title="داشبورد" text="نمای کامل داشبورد در مرحلهٔ بعد اضافه می‌شود." action={<Link href="/projects" className="font-semibold text-accent">لیست پروژه‌ها</Link>} />
      </div>
    </>
  );
}
