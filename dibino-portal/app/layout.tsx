import type { Metadata, Viewport } from 'next';
import './globals.css';
import { PwaRegister } from '../src/ui/pwa/pwa-register';

// صفحه‌های اسپلش iOS (فقط عمودی): [عرض CSS، ارتفاع CSS، نسبت پیکسل]
const IOS_SPLASH: Array<[number, number, number]> = [
  [440, 956, 3], [430, 932, 3], [428, 926, 3], [414, 896, 2], [414, 736, 3], [402, 874, 3],
  [393, 852, 3], [390, 844, 3], [375, 812, 3], [375, 667, 2], [1024, 1366, 2], [834, 1194, 2], [820, 1180, 2],
];

export const metadata: Metadata = {
  title: 'Loop | اتاق کار دیبینو',
  description: 'داشبورد، پروژه‌ها، مایلستون‌ها، مشتری‌ها و زمان‌بندی تیم',
  applicationName: 'Loop',
  appleWebApp: {
    capable: true,
    title: 'Loop',
    statusBarStyle: 'black-translucent',
    startupImage: IOS_SPLASH.map(([w, h, r]) => ({
      url: `/splash/splash-${w * r}x${h * r}.png`,
      media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
    })),
  },
  formatDetection: { telephone: false },
  // iOS قدیمی‌تر از ۱۶٫۴ مانیفست را برای حالت تمام‌صفحه نمی‌خواند.
  other: { 'apple-mobile-web-app-capable': 'yes' },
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
      <body>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
