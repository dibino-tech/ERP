import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'اتاق کار دیبینو | پورتال مدیریت پروژه‌ها',
  description: 'داشبورد، پروژه‌ها، مایلستون‌ها، مشتری‌ها و زمان‌بندی تیم',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0c0a09' },
    { media: '(prefers-color-scheme: light)', color: '#f6f2ed' },
  ],
};

// تم قبل از نقاشی صفحه اعمال می‌شود تا چشمک تم رخ ندهد (پیش‌فرض: تیره، مثل قبل).
const themeScript = `try{document.documentElement.dataset.theme=localStorage.getItem('portal-theme')==='light'?'light':'dark'}catch(e){document.documentElement.dataset.theme='dark'}`;

// دریافت فضای کاری هم‌زمان با دانلود JS شروع می‌شود (نه پس از hydrate)؛ WorkspaceProvider همین درخواست را مصرف می‌کند.
// صفحهٔ ورود و صفحهٔ ریشه نیازی به آن ندارند.
const preloadScript = `try{var p=location.pathname;if(p!=='/'&&p.indexOf('/login')!==0){window.__dibinoWorkspace=fetch('/api/workspace',{cache:'no-store',credentials:'same-origin'})}}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" data-theme="dark" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/Vazirmatn-font-face.css" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: preloadScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
