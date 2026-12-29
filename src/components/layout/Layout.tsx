import React from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { OfflineIndicator } from '../common/OfflineIndicator';
import { useAutoOfflineSync } from '../../hooks/useOnlineStatus';
import { MobileBottomNavigation } from './MobileBottomNavigation';

interface LayoutProps {
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  useAutoOfflineSync();

  return (
    <div className="flex min-h-screen bg-cream">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col">
        <Header />
        <main className="flex-1 p-3 pb-24 sm:p-5 sm:pb-24 lg:p-7 lg:pb-7 overflow-x-hidden overflow-y-auto bg-[#FAF6EC]">
          {children}
        </main>
      </div>
      <MobileBottomNavigation />
      <OfflineIndicator />
    </div>
  );
};
