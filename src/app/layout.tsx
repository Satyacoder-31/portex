import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, Geist_Mono } from 'next/font/google';
import './globals.css';
import { PortexProvider } from '@/lib/store/portexStore';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import BottomNav from '@/components/layout/BottomNav';
import DriverIncomingModal from '@/components/driver/DriverIncomingModal';
import ToastNotification from '@/components/common/ToastNotification';
import AuthModal from '@/components/auth/AuthModal';
import GoogleAccountChooserModal from '@/components/auth/GoogleAccountChooserModal';
import GlobalVoiceSearchModal from '@/components/search/GlobalVoiceSearchModal';

const geistSans = Plus_Jakarta_Sans({
  variable: '--font-geist-sans',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FAF8F5' },
    { media: '(prefers-color-scheme: dark)', color: '#0F1F3D' },
  ],
};

export const metadata: Metadata = {
  title: 'PORTEX — PORTEX Cargo Logistics & TradeSquare Marketplace',
  description:
    'Book verified 2-wheelers, mini trucks and heavy commercial carriers on PORTEX Cargo, or buy and sell inspected items with escrow protection on PORTEX TradeSquare.',
  keywords: [
    'marketplace',
    'hyperlocal delivery',
    'portex cargo',
    'portex tradesquare',
    'mini truck booking',
    'secondhand buy sell',
    'live gps tracking',
  ],
  manifest: '/manifest.json',
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} antialiased overflow-x-hidden max-w-full`}>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="format-detection" content="telephone=no" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('portex-theme');if(t==='dark'){document.documentElement.classList.add('dark');document.documentElement.setAttribute('data-theme','dark');document.documentElement.style.colorScheme='dark';}else{document.documentElement.classList.remove('dark');document.documentElement.setAttribute('data-theme','light');document.documentElement.style.colorScheme='light';}}catch(e){}})()`,
          }}
        />
      </head>
      <body className="min-h-screen flex flex-col bg-[#FAF8F5] text-[#0F1F3D] dark:bg-[#0F1F3D] dark:text-white selection:bg-[#FF6B00] selection:text-white transition-colors duration-200 overflow-x-hidden w-full max-w-full">
        <PortexProvider>
          <Navbar />
          <main className="flex-1 pb-24 md:pb-0 overflow-x-hidden w-full max-w-full">{children}</main>
          <Footer />
          <BottomNav />
          <DriverIncomingModal />
          <ToastNotification />
          <AuthModal />
          <GoogleAccountChooserModal />
          <GlobalVoiceSearchModal />
        </PortexProvider>
      </body>
    </html>
  );
}

