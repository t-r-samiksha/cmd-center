'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import shared from './MarketingDashboard.shared.module.css';
import styles from './BudgetSection.module.css';
import type { BudgetAggregate } from '@/lib/marketingAggregations';

interface Props {
  budget: BudgetAggregate;
}

const PIE_COLORS = ['#6366F1', '#8B5CF6', '#A855F7', '#7C3AED', '#818CF8', '#C084FC', '#94A3B8'];

function formatInr(n: number) {
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  return `₹${n.toLocaleString('en-IN')}`;
}

function buildPieSlices(categories: BudgetAggregate['categoryBreakdown'], maxSlices = 6) {
  const sorted = [...categories].sort((a, b) => Number(b.value) - Number(a.value));
  const top = sorted.slice(0, maxSlices);
  const rest = sorted.slice(maxSlices);
  const otherTotal = rest.reduce((sum, row) => sum + Number(row.value), 0);
  const slices = top.map((row, i) => ({
    label: row.label,
    value: Number(row.value),
    color: PIE_COLORS[i % PIE_COLORS.length],
  }));
  if (otherTotal > 0) {
    slices.push({ label: 'Other', value: otherTotal, color: PIE_COLORS[PIE_COLORS.length - 1] });
  }
  return slices;
}

function conicGradient(slices: { value: number; color: string }[]) {
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  if (total <= 0) return 'var(--bg3)';
  let pct = 0;
  const stops = slices.map((slice) => {
    const start = pct;
    pct += (slice.value / total) * 100;
    return `${slice.color} ${start}% ${pct}%`;
  });
  return `conic-gradient(${stops.join(', ')})`;
}

export default function BudgetSection({ budget }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [openEventId, setOpenEventId] = useState<string | null>(null);

  const pieSlices = useMemo(
    () => buildPieSlices(budget.categoryBreakdown),
    [budget.categoryBreakdown]
  );

  const toggleEventExpenses = (eventId: string | undefined) => {
    if (!eventId) return;
    setOpenEventId((prev) => (prev === eventId ? null : eventId));
  };

  return (
    <section className={`${shared.section} ${shared.sectionFill}`}>
      <div className={shared.sectionHeader}>
        <div>
          <h2 className={shared.sectionTitle}>Budget intelligence</h2>
          <p className={shared.sectionSub}>
            {formatInr(budget.totalSpent)} used of {formatInr(budget.totalBudget)} ({budget.utilizationPct}%)
          </p>
        </div>
        <button type="button" className={shared.linkBtn} onClick={() => setExpanded((e) => !e)}>
          {expanded ? 'Hide table' : 'View breakdown'}
        </button>
      </div>

      <div className={shared.sectionBody}>
        <div className={shared.inlineStats}>
          <span>
            <strong>{formatInr(budget.totalBudget)}</strong> budget
          </span>
          <span>
            <strong>{formatInr(budget.totalSpent)}</strong> spent
          </span>
          <span>
            <strong>{formatInr(budget.remaining)}</strong> left
          </span>
        </div>

        <div className={shared.progressTrack}>
          <div
            className={shared.progressFill}
            style={{ width: `${Math.min(100, budget.utilizationPct)}%` }}
          />
        </div>

        {pieSlices.length > 0 ? (
          <div className={styles.spendBlock}>
            <h3 className={styles.spendTitle}>Spend by expense</h3>
            <div className={styles.pieLayout}>
              <div
                className={styles.pieChart}
                style={{ background: conicGradient(pieSlices) }}
                role="img"
                aria-label="Expense distribution pie chart"
              />
              <div className={styles.pieLegend}>
                {pieSlices.map((slice) => (
                  <div key={slice.label} className={styles.legendRow}>
                    <span className={styles.legendSwatch} style={{ background: slice.color }} />
                    <span className={styles.legendLabel} title={slice.label}>
                      {slice.label}
                    </span>
                    <span className={styles.legendValue}>{formatInr(slice.value)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <p className={shared.emptyHint}>
            No expenses recorded — add named expenses on events to see spend breakdown.
          </p>
        )}
      </div>

      {expanded && (
        <table className={shared.table} style={{ marginTop: 20 }}>
          <thead>
            <tr>
              <th>Initiative</th>
              <th>Spent</th>
              <th>Budget</th>
            </tr>
          </thead>
          <tbody>
            {budget.breakdown.map((row) => {
              const rowKey = row.eventId || row.label;
              const hasExpenses = Boolean(row.expenses?.length);
              const isOpen = openEventId === row.eventId;

              return (
                <React.Fragment key={rowKey}>
                  <tr
                    onMouseEnter={() => hasExpenses && row.eventId && setOpenEventId(row.eventId)}
                    style={hasExpenses ? { cursor: 'pointer' } : undefined}
                  >
                    <td>
                      <div className={styles.initiativeCell}>
                        {hasExpenses && (
                          <button
                            type="button"
                            className={styles.expandBtn}
                            onClick={() => toggleEventExpenses(row.eventId)}
                            aria-expanded={isOpen}
                            aria-label={`${isOpen ? 'Hide' : 'Show'} expenses for ${row.label}`}
                          >
                            <span className={styles.expandChevron}>{isOpen ? '▾' : '▸'}</span>
                          </button>
                        )}
                        {row.href ? <Link href={row.href}>{row.label}</Link> : row.label}
                        {hasExpenses && (
                          <span className={styles.expenseHint}>
                            {row.expenses!.length} expense{row.expenses!.length === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td>{formatInr(Number(row.value))}</td>
                    <td>{row.sublabel}</td>
                  </tr>
                  {isOpen && hasExpenses && (
                    <tr className={styles.expenseRow}>
                      <td colSpan={3}>
                        <ul className={styles.expenseList}>
                          {row.expenses!.map((exp, i) => (
                            <li key={`${exp.label}-${i}`} className={styles.expenseListItem}>
                              <span>
                                {exp.label}
                                {exp.sublabel ? ` · ${exp.sublabel}` : ''}
                              </span>
                              <strong>{formatInr(exp.value)}</strong>
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
