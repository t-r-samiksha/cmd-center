'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './Sidebar.module.css';
import { useAuth } from '@/lib/auth-context';
import { useEvents } from '@/lib/useEvents';
import { usePrograms } from '@/lib/usePrograms';
import { useCampaigns } from '@/lib/useCampaigns';
import ThemeToggle from '@/components/ThemeToggle/ThemeToggle';
import { useTeamRoster, memberDisplayName } from '@/lib/useTeamRoster';
import { useAvengersMode } from '@/lib/avengers-mode-context';

interface SidebarProps {
  isCollapsed: boolean;
  onToggle: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ isCollapsed, onToggle }) => {
  const pathname = usePathname();
  const { user, role, logout } = useAuth();
  const { events } = useEvents();
  const { programs } = usePrograms();
  const { campaigns } = useCampaigns();
  const { teamMembers } = useTeamRoster();
  const { displayMemberName } = useAvengersMode();

  const sidebarUserLabel =
    user?.email && teamMembers.length
      ? displayMemberName(user.email, teamMembers)
      : user?.displayName || 'User';

  const currentMonth = new Date().toISOString().slice(0, 7);

  const currentMonthEventsCount = events.filter(e => {
    const d = e.date || '';
    return d.startsWith(currentMonth);
  }).length;

  const currentMonthProgramsCount = programs.filter(p => {
    const d = p.date || '';
    return d.startsWith(currentMonth);
  }).length;

  const currentMonthCampaignsCount = campaigns.filter(c => {
    const d = c.date || '';
    return d.startsWith(currentMonth);
  }).length;

  const navItems = [
    {
      id: 'tasks-dashboard', label: 'Dashboard', href: '/tasks/dashboard', section: 'Tasks', icon: (
        <svg viewBox="0 0 16 16" fill="none"><rect x="1" y="1" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.3" /><rect x="9" y="1" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.3" /><rect x="1" y="9" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.3" /><rect x="9" y="9" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.3" /></svg>
      )
    },
    {
      id: 'tasks', label: 'Tasks', href: '/tasks', section: 'Tasks', icon: (
        <svg viewBox="0 0 16 16" fill="none"><path d="M4 3h10M4 8h8M4 13h6M1 3h.01M1 8h.01M1 13h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      )
    },
    {
      id: 'marketing-dashboard', label: 'Marketing dashboard', href: '/marketing', section: 'Marketing', icon: (
        <svg viewBox="0 0 16 16" fill="none"><path d="M2 12h12M3 8h4M9 8h4M3 4h10M3 12V4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
      )
    },
    {
      id: 'events', label: 'Event Marketing', href: '/events', section: 'Marketing', badge: currentMonthEventsCount.toString(), badgeStyle: styles.badgeTeal, icon: (
        <svg viewBox="0 0 16 16" fill="none"><rect x="1" y="3" width="14" height="12" rx="2" stroke="currentColor" strokeWidth="1.3" /><path d="M5 1v4M11 1v4M1 7h14" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
      )
    },
    {
      id: 'programs', label: 'Platform Events', href: '/programs', section: 'Marketing', badge: currentMonthProgramsCount.toString(), badgeStyle: styles.badgePurple, icon: (
        <svg viewBox="0 0 16 16" fill="none"><path d="M4 4h8M4 8h8M4 12h8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
      )
    },
    {
      id: 'campaigns', label: 'Marketing Campaigns', href: '/campaigns', section: 'Marketing', badge: currentMonthCampaignsCount.toString(), badgeStyle: styles.badgeAmber, icon: (
        <svg viewBox="0 0 16 16" fill="none"><path d="M2 4h12v8H2V4z" stroke="currentColor" strokeWidth="1.3" /><path d="M5 7h6M5 10h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
      )
    },
    {
      id: 'calendar', label: 'Calendar', href: '/calendar', section: 'Marketing', icon: (
        <svg viewBox="0 0 16 16" fill="none"><rect x="2" y="3" width="12" height="11" rx="2" stroke="currentColor" strokeWidth="1.3" /><path d="M10 1v3M6 1v3M2 7h12" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
      )
    },
  ];

  const sections = ['Tasks', 'Marketing'];

  const sectionAbbr: Record<string, string> = {
    Tasks: 'T',
    Marketing: 'M',
  };

  const isActive = (href: string) => {
    if (href === '/' && pathname !== '/') return false;
    if (href === '/tasks') return pathname === '/tasks';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const handleExpand = () => {
    if (isCollapsed) onToggle();
  };

  return (
    <div className={`${styles.sidebar} ${isCollapsed ? styles.collapsed : ''}`}>
      <button
        type="button"
        className={styles.logoBtn}
        onClick={onToggle}
        title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        <Image
          src="/hidevs-logo.jpg"
          alt="HiDevs"
          width={72}
          height={72}
          className={styles.logoIcon}
          priority
        />
        {!isCollapsed && (
          <div className={styles.logoText}>
            <span>Command</span>
            <span>Center</span>
          </div>
        )}
      </button>
      <nav className={styles.nav}>
        {sections.map((section, sectionIndex) => {
          const items = navItems.filter(item => item.section === section);

          if (items.length === 0) return null;

          return (
            <React.Fragment key={section}>
              {isCollapsed && sectionIndex > 0 && <div className={styles.sectionDivider} />}
              {isCollapsed ? (
                <button
                  type="button"
                  className={`${styles.navSec} ${styles.navSecCollapsed}`}
                  title={`${section} — click to expand`}
                  onClick={handleExpand}
                >
                  {sectionAbbr[section]}
                </button>
              ) : (
                <div className={styles.navSec}>{section}</div>
              )}
              {items.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className={`${styles.navItem} ${isActive(item.href) ? styles.active : ''}`}
                  title={item.label}
                >
                  {item.icon}
                  <span className={styles.itemLabel}>{item.label}</span>
                  {'badge' in item && item.badge && (
                    <span className={`${styles.badge} ${item.badgeStyle || ''}`}>{item.badge}</span>
                  )}
                </Link>
              ))}
            </React.Fragment>
          );
        })}
      </nav>
      <div className={styles.footer}>
        <div className={styles.themeToggleWrap}>
          <ThemeToggle />
        </div>
        <div className={styles.avatar}>
          {(memberDisplayName(user?.email || '', teamMembers) || user?.displayName)?.[0] || 'U'}
        </div>
        <div className={styles.footerInfo}>
          <div className={styles.userName}>{sidebarUserLabel}</div>
          <div className={styles.userRole}>{role}</div>
        </div>
        <button onClick={logout} className={styles.logoutBtn}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>
        </button>
      </div>
    </div>
  );
};

export default Sidebar;
