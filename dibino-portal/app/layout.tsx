import type { Metadata } from 'next';
import './globals.css';
import './brand-theme.css';

export const metadata: Metadata = {
  title: 'اتاق کار تیم | پورتال مدیریت پروژه‌ها',
  description: 'پورتال مدیریت پروژه‌ها، مایلستون‌ها، مشتری‌ها و زمان‌بندی',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
