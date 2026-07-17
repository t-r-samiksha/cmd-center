'use client';

import React from 'react';
import Link from 'next/link';
import shared from './MarketingDashboard.shared.module.css';
import type { MarketingAlert } from '@/lib/marketingAggregations';

interface Props {
  alerts: MarketingAlert[];
  matchHeight?: number;
}

const ICON: Record<MarketingAlert['severity'], string> = {
  warning: '⚠️',
  danger: '🔴',
  info: 'ℹ️',
};

const ICON_CLASS: Record<MarketingAlert['severity'], string> = {
  warning: shared.alertWarning,
  danger: shared.alertDanger,
  info: shared.alertInfo,
};

export default function AlertsSection({ alerts, matchHeight }: Props) {
  const locked = typeof matchHeight === 'number' && matchHeight > 0;

  return (
    <section
      className={`${shared.section} ${locked ? shared.alertsPanel : ''}`}
      style={locked ? { height: matchHeight } : undefined}
    >
      <div className={shared.sectionHeader}>
        <div>
          <h2 className={shared.sectionTitle}>Marketing alerts</h2>
          <p className={shared.sectionSub}>{alerts.length} items need attention</p>
        </div>
      </div>

      {alerts.length === 0 ? (
        <div className={shared.emptyState}>All clear — no marketing alerts for this filter set.</div>
      ) : (
        <div className={locked ? shared.alertsScroll : shared.alertList}>
          {alerts.map((alert) => (
            <div key={alert.id} className={shared.alertItem}>
              <div className={`${shared.alertIcon} ${ICON_CLASS[alert.severity]}`}>{ICON[alert.severity]}</div>
              <div>
                <div className={shared.alertTitle}>
                  {alert.href ? <Link href={alert.href}>{alert.title}</Link> : alert.title}
                </div>
                <div className={shared.alertReason}>{alert.reason}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
