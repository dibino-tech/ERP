import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'اتاق کار دیبینو | پورتال مدیریت پروژه‌ها',
  description: 'داشبورد، پروژه‌ها، مایلستون‌ها، مشتری‌ها و زمان‌بندی تیم',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0c0a09' },
    { media: '(prefers-color-scheme: light)', color: '#f6f2ed' },
  ],
};

// تم قبل از نقاشی صفحه اعمال می‌شود تا چشمک تم رخ ندهد (پیش‌فرض: تیره، مثل قبل).
const themeScript = `try{document.documentElement.dataset.theme=localStorage.getItem('portal-theme')==='light'?'light':'dark'}catch(e){document.documentElement.dataset.theme='dark'}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
