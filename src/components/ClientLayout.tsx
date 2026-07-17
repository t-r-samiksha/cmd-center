'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Sidebar from './Sidebar/Sidebar';
import Topbar from './Topbar/Topbar';
import MonthlyBurningBanner from './MonthlyBurningBanner';
import { useEvents } from '@/lib/useEvents';
import { usePrograms } from '@/lib/usePrograms';
import { useCampaigns } from '@/lib/useCampaigns';
import { useAuth } from '@/lib/auth-context';
import { getDefaultAppRoute } from '@/lib/salesAccess';
import NewEventModal from './Modals/NewEventModal';
import { createGovernanceRequest } from '@/lib/marketingGovernance';
import type { InitiativeEntityKind } from '@/lib/initiativeEntity';
import { AvengersModeProvider } from '@/lib/avengers-mode-context';
import AvengersIntroGate from './AvengersIntroGate';

const isTasksPage = (path: string) => path === '/tasks';

const isTableOrSpreadsheet = (path: string) => {
  if (path === '/table') return true;
  if (typeof window === 'undefined') return false;
  if (path === '/events') {
    return localStorage.getItem('eventListViewMode') === 'spreadsheet';
  }
  if (path === '/programs') {
    return localStorage.getItem('programListViewMode') === 'spreadsheet';
  }
  if (path === '/campaigns') {
    return localStorage.getItem('campaignListViewMode') === 'spreadsheet';
  }
  return false;
};

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading } = useAuth();
  const { events, addEvent } = useEvents();
  const { programs, addProgram } = usePrograms();
  const { campaigns, addCampaign } = useCampaigns();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(
    () => isTasksPage(pathname) || isTableOrSpreadsheet(pathname)
  );
  const [wasSidebarCollapsedBeforeAuto, setWasSidebarCollapsedBeforeAuto] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);

  const shouldAutoCollapseSidebar = (path: string) =>
    isTasksPage(path) || isTableOrSpreadsheet(path);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('sidebar-collapsed');
      if (shouldAutoCollapseSidebar(pathname)) {
        setIsSidebarCollapsed(true);
        setWasSidebarCollapsedBeforeAuto(stored === 'true');
      } else if (stored !== null) {
        setIsSidebarCollapsed(stored === 'true');
      }
    }
  }, []);

  useEffect(() => {
    const isCurrentAuto = shouldAutoCollapseSidebar(pathname);
    const isPrevAuto = shouldAutoCollapseSidebar(prevPathname);

    if (isCurrentAuto) {
      if (!isPrevAuto) {
        setWasSidebarCollapsedBeforeAuto(isSidebarCollapsed);
        setIsSidebarCollapsed(true);
      }
    } else if (isPrevAuto) {
      setIsSidebarCollapsed(false);
    }
    setPrevPathname(pathname);
  }, [pathname, prevPathname, isSidebarCollapsed, wasSidebarCollapsedBeforeAuto]);

  useEffect(() => {
    const handleViewChange = (e: Event) => {
      const customEvent = e as CustomEvent<'board' | 'spreadsheet'>;
      const isSpreadsheet = customEvent.detail === 'spreadsheet';
      if (isSpreadsheet) {
        setWasSidebarCollapsedBeforeAuto(isSidebarCollapsed);
        setIsSidebarCollapsed(true);
      } else if (!isTasksPage(pathname)) {
        setIsSidebarCollapsed(false);
      }
    };

    const onEventViewChange = handleViewChange as EventListener;
    const onProgramViewChange = handleViewChange as EventListener;
    const onCampaignViewChange = handleViewChange as EventListener;
    window.addEventListener('eventListViewChange', onEventViewChange);
    window.addEventListener('programListViewChange', onProgramViewChange);
    window.addEventListener('campaignListViewChange', onCampaignViewChange);
    return () => {
      window.removeEventListener('eventListViewChange', onEventViewChange);
      window.removeEventListener('programListViewChange', onProgramViewChange);
      window.removeEventListener('campaignListViewChange', onCampaignViewChange);
    };
  }, [isSidebarCollapsed, wasSidebarCollapsedBeforeAuto]);

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      if (!shouldAutoCollapseSidebar(pathname)) {
        localStorage.setItem('sidebar-collapsed', String(next));
      }
      return next;
    });
  };

  useEffect(() => {
    if (!loading) {
      const homeRoute = getDefaultAppRoute(user?.email);

      if (!user && pathname !== '/login') {
        router.push('/login');
      } else if (user && pathname === '/login') {
        router.push(homeRoute);
      }
    }
  }, [user, loading, pathname, router]);

  const getTitle = () => {
    if (pathname === '/marketing') return 'Marketing dashboard';
    if (pathname === '/tasks') return 'Tasks';
    if (pathname === '/tasks/dashboard') return 'Tasks dashboard';
    if (pathname === '/events') return 'Events Board';
    if (pathname.startsWith('/events/')) return 'Event Roadmap';
    if (pathname === '/calendar') return 'Event Calendar';
    if (pathname === '/table') return 'Event List';
    if (pathname === '/programs') return 'Platform events';
    if (pathname.startsWith('/programs/')) return 'Platform event';
    if (pathname === '/campaigns') return 'Campaign Marketing';
    if (pathname.startsWith('/campaigns/')) return 'Campaign roadmap';
    return 'HiDevs Command Center';
  };

  const handleExport = () => {
    let dataToExport: Record<string, unknown>[] = [];
    let filename = 'export.csv';

    if (pathname === '/programs' || pathname.startsWith('/programs/')) {
      dataToExport = programs;
      filename = 'platform_events_export.csv';
    } else if (pathname === '/campaigns' || pathname.startsWith('/campaigns/')) {
      dataToExport = campaigns;
      filename = 'campaigns_export.csv';
    } else if (pathname === '/calendar' || pathname === '/marketing') {
      dataToExport = [
        ...events.map(e => ({ ...e, calendarType: 'event' })),
        ...programs.map(p => ({ ...p, calendarType: 'program', date: p.date || p.createdAt })),
        ...campaigns.map(c => ({ ...c, calendarType: 'campaign', date: c.date || c.createdAt })),
      ];
      filename = pathname === '/marketing' ? 'marketing_export.csv' : 'calendar_export.csv';
    } else if (pathname === '/table' || pathname === '/events' || pathname.startsWith('/events/')) {
      dataToExport = events;
      filename = 'events_export.csv';
    } else {
      dataToExport = events;
      filename = 'data_export.csv';
    }

    if (!dataToExport || dataToExport.length === 0) {
      alert('No data to export');
      return;
    }

    const excludeKeys = ['detailedTasks', 'tasks', 'source', 'id', 'calendarType'];

    const allKeys = Array.from(new Set(dataToExport.flatMap(item => Object.keys(item))))
      .filter(key => !excludeKeys.includes(key))
      .filter(key => {
        const val = dataToExport.find(item => item[key] !== undefined)?.[key];
        return val !== undefined && typeof val !== 'object';
      });

    const headerMapping: { [key: string]: string } = {
      f1: 'Title/Name',
      f2: 'Time',
      f3: 'Category',
      f4: 'Tag',
      f5: 'Description'
    };

    const headers = allKeys.map(k => headerMapping[k] || k).join(',');
    const rows = dataToExport.map(item =>
      allKeys.map(key => {
        let val = item[key] ?? '';

        if (key === 'name' && item.f1 && (val === 'New Calendar Event' || val === item.f1)) {
          val = '';
        }

        return typeof val === 'string' ? `"${val.replace(/"/g, '""')}"` : val;
      }).join(',')
    ).join('\n');

    const csvContent = `${headers}\n${rows}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCreate = async (data: Record<string, unknown>) => {
    const governance = data._governance as {
      needsRequest?: boolean;
      type?: 'creation';
      reason?: string;
      daysGap?: number;
      initiativeKind?: InitiativeEntityKind;
      requestedBy?: string;
      eventDate?: string;
      initiativeName?: string;
    } | undefined;
    const { _governance, ...cleanData } = data;

    let initiativeId: string | null = null;
    if (pathname === '/programs' || pathname.startsWith('/programs/')) {
      initiativeId = await addProgram(cleanData);
    } else if (pathname === '/campaigns' || pathname.startsWith('/campaigns/')) {
      initiativeId = await addCampaign(cleanData);
    } else {
      initiativeId = await addEvent(cleanData);
    }

    if (!initiativeId) {
      throw new Error('Failed to save initiative. Please try again.');
    }

    if (governance?.needsRequest && governance.initiativeKind) {
      await createGovernanceRequest({
        type: governance.type || 'creation',
        initiativeKind: governance.initiativeKind,
        initiativeId,
        requestedBy: governance.requestedBy || user?.email || 'unknown',
        reason: governance.reason,
        metadata: {
          eventDate: governance.eventDate,
          daysGap: governance.daysGap,
          initiativeName: governance.initiativeName,
        },
      });
    }
  };

  if (loading) return <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Loading...</div>;

  if (pathname === '/login') return <>{children}</>;

  const isManagementPage = ['/events', '/programs', '/campaigns', '/calendar', '/table', '/marketing'].includes(pathname) ||
    pathname.startsWith('/events/') || pathname.startsWith('/programs/') || pathname.startsWith('/campaigns/');

  const isSpecificPage = pathname.includes('/events/') || pathname.includes('/programs/') || pathname.includes('/campaigns/');
  const showMonthFilter =
    (isManagementPage && !isSpecificPage) ||
    ['/tasks', '/tasks/dashboard'].includes(pathname);

  const showBurningBanner = pathname === '/tasks' || pathname === '/tasks/dashboard';

  return (
    <AvengersModeProvider>
    <div className={`main-layout ${isSidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <AvengersIntroGate />
      <Sidebar isCollapsed={isSidebarCollapsed} onToggle={handleToggleSidebar} />
      <div className="content-area">
        <Topbar
          title={getTitle()}
          onNewEvent={() => setIsModalOpen(true)}
          onExport={handleExport}
          showMonth={showMonthFilter}
          showSync={!isManagementPage}
          showNew={
            pathname === '/events' ||
            pathname === '/programs' ||
            pathname.startsWith('/programs/') ||
            pathname === '/campaigns' ||
            pathname.startsWith('/campaigns/')
          }
          showExport={isManagementPage && pathname !== '/marketing'}
          showNewTask={pathname === '/tasks' || pathname === '/tasks/dashboard'}
          showTaskSearch={pathname === '/tasks'}
          showMarketingActions={pathname === '/marketing'}
        />
        {showBurningBanner && (
          <Suspense fallback={null}>
            <MonthlyBurningBanner />
          </Suspense>
        )}
        {children}
      </div>
      {pathname !== '/marketing' && (
        <NewEventModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          onSubmit={handleCreate}
          userEmail={user?.email}
          type={
            pathname === '/programs' || pathname.startsWith('/programs/')
              ? 'program'
              : pathname === '/campaigns' || pathname.startsWith('/campaigns/')
                ? 'campaign'
                : 'event'
          }
        />
      )}
    </div>
    </AvengersModeProvider>
  );
}
