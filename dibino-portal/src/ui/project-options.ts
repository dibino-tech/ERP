import { sortProjectsByOrder } from '../project-order';
import type { PortalProject } from '../types';

/** گزینه‌های Combobox برای پروژه‌ها با ترتیب دستی پیش‌فرض. */
export function projectComboboxOptions(projects: PortalProject[], filter?: (p: PortalProject) => boolean) {
  const list = filter ? projects.filter(filter) : projects;
  return sortProjectsByOrder(list).map((p) => ({ value: p.id, label: p.name }));
}