import type { Metadata } from 'next';
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'Audio Stream Resolver',
  description:
    'Standalone Next.js App Router backend service for resolving direct audio stream URLs for mobile apps, deployable on Render.',
  openGraph: {
    title: 'Audio Stream Resolver',
    description:
      'Standalone Next.js App Router backend service for resolving direct audio stream URLs for mobile apps, deployable on Render.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Audio Stream Resolver',
    description:
      'Standalone Next.js App Router backend service for resolving direct audio stream URLs for mobile apps, deployable on Render.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased selection:bg-blue-100 selection:text-slate-900"
      >
        {children}
      </body>
    </html>
  );
}
