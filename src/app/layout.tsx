import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'HiDevs Command Center',
  description: 'CRM and Event Management Dashboard',
};

import ClientLayout from '@/components/ClientLayout';
import { AuthProvider } from '@/lib/auth-context';
import { MomentumCelebrationProvider } from '@/components/Tasks/MomentumCelebration';
import { ToastProvider } from '@/components/Toast/ToastContext';

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var k='hidevs-theme',t=localStorage.getItem(k),d=t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.setAttribute('data-theme',d?'dark':'light');document.documentElement.style.colorScheme=d?'dark':'light'}catch(e){}})();`,
          }}
        />
      </head>
      <body>
        <ToastProvider>
          <MomentumCelebrationProvider>
            <AuthProvider>
              <ClientLayout>{children}</ClientLayout>
            </AuthProvider>
          </MomentumCelebrationProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
