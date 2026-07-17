'use client';

import React, { useEffect, useState } from 'react';
import type { EventLuma, LumaRegistrationQuestion } from '@/types/eventReview';
import styles from './LumaRegistrationSummaryPanel.module.css';

function formatGeneratedAt(iso?: string) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function SummaryNarrative({ text }: { text: string }) {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return null;

  return (
    <div className={styles.summaryNarrative}>
      {paragraphs.map((paragraph, i) => (
        <p key={i}>{renderInlineMarkdown(paragraph)}</p>
      ))}
    </div>
  );
}

interface Props {
  eventId: string;
  lumaEventId?: string;
  luma?: EventLuma;
}

export default function LumaRegistrationSummaryPanel({ eventId, lumaEventId, luma }: Props) {
  const lumaId = (lumaEventId || luma?.lumaEventId || '').trim();
  const registrationQuestions: LumaRegistrationQuestion[] = luma?.registrationQuestions || [];
  const registrationSummary = luma?.registrationSummary;

  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [questionsMsg, setQuestionsMsg] = useState<string | null>(null);
  const [questionSelection, setQuestionSelection] = useState<string[]>(
    luma?.registrationQuestionSelection || []
  );
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const [savingSelection, setSavingSelection] = useState(false);
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [summaryMsg, setSummaryMsg] = useState<string | null>(null);

  useEffect(() => {
    setQuestionSelection(luma?.registrationQuestionSelection || []);
  }, [eventId, luma?.registrationQuestionSelection]);

  const handleLoadRegistrationQuestions = async () => {
    if (!lumaId) {
      setQuestionsMsg('Link a Luma event ID first');
      return;
    }
    setLoadingQuestions(true);
    setQuestionsMsg(null);
    try {
      const res = await fetch('/api/integrations/luma/registration-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId, lumaEventId: lumaId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load questions');
      setQuestionSelection(data.selection || []);
      setQuestionsMsg(
        `Found ${data.questions?.length || 0} question(s) from ${data.guestsWithAnswers || 0} registrant(s). Sensitive fields are unchecked by default.`
      );
    } catch (e) {
      setQuestionsMsg(e instanceof Error ? e.message : 'Failed to load questions');
    } finally {
      setLoadingQuestions(false);
    }
  };

  const toggleQuestion = (label: string) => {
    setQuestionSelection((prev) =>
      prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label]
    );
  };

  const handleSaveQuestionSelection = async () => {
    setSavingSelection(true);
    setQuestionsMsg(null);
    try {
      const res = await fetch('/api/integrations/luma/registration-selection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId, selectedQuestionLabels: questionSelection }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save selection');
      setQuestionsMsg('Question selection saved.');
    } catch (e) {
      setQuestionsMsg(e instanceof Error ? e.message : 'Failed to save selection');
    } finally {
      setSavingSelection(false);
    }
  };

  const handleGenerateRegistrationSummary = async () => {
    if (!lumaId) {
      setSummaryMsg('Link a Luma event ID first');
      return;
    }
    if (questionSelection.length === 0) {
      setSummaryMsg('Select at least one question (load questions first).');
      return;
    }
    setGeneratingSummary(true);
    setSummaryMsg(null);
    try {
      const res = await fetch('/api/integrations/luma/registration-summary/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId,
          lumaEventId: lumaId,
          selectedQuestionLabels: questionSelection,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Summary generation failed');
      setSummaryMsg(
        `Summary generated from ${data.summary?.respondentCount ?? 0} registrant(s) · ${data.summary?.selectedQuestionLabels?.length ?? 0} question(s).`
      );
    } catch (e) {
      setSummaryMsg(e instanceof Error ? e.message : 'Summary generation failed');
    } finally {
      setGeneratingSummary(false);
    }
  };

  const isErrorMsg = (msg: string) => /fail|select|enter|link|error/i.test(msg);

  const selectedCount = questionSelection.length;
  const totalQuestions = registrationQuestions.length;

  return (
    <div className={styles.panel}>
      <h4 className={styles.title}>Registration answer summary</h4>
      <p className={styles.hint}>
        Separate from sync. Load registration questions from Luma, exclude sensitive fields (phone,
        email, LinkedIn, etc.), then generate an AI summary from aggregated answers. Cached on this
        event after generation.
      </p>

      {questionsMsg && <p className={styles.msg}>{questionsMsg}</p>}
      {summaryMsg && (
        <p className={isErrorMsg(summaryMsg) ? styles.msgError : styles.msg}>{summaryMsg}</p>
      )}

      {registrationSummary && (
        <div className={styles.summaryBlock}>
          <p className={styles.summaryMeta}>
            Last generated {formatGeneratedAt(registrationSummary.generatedAt)} ·{' '}
            {registrationSummary.respondentCount} registrant(s) ·{' '}
            {registrationSummary.selectedQuestionLabels.length} question(s)
          </p>
          {registrationSummary.bullets?.length > 0 && (
            <ul className={styles.summaryBullets}>
              {registrationSummary.bullets.map((b, i) => (
                <li key={i}>{renderInlineMarkdown(b)}</li>
              ))}
            </ul>
          )}
          {registrationSummary.narrative && (
            <SummaryNarrative text={registrationSummary.narrative} />
          )}
        </div>
      )}

      {totalQuestions > 0 && (
        <div className={styles.questionPanel}>
          <button
            type="button"
            className={styles.questionCollapseHeader}
            onClick={() => setQuestionsOpen((open) => !open)}
            aria-expanded={questionsOpen}
          >
            <span className={styles.questionCollapseTitle}>
              Questions to include in AI summary
              <span className={styles.questionCollapseMeta}>
                {selectedCount} of {totalQuestions} selected
              </span>
            </span>
            <span className={styles.questionCollapseIcon} aria-hidden>
              {questionsOpen ? '−' : '+'}
            </span>
          </button>

          {questionsOpen && (
            <div className={styles.questionPanelBody}>
              <div className={styles.questionPanelToolbar}>
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={() =>
                    setQuestionSelection(
                      registrationQuestions.filter((q) => !q.sensitive).map((q) => q.label)
                    )
                  }
                >
                  Select safe only
                </button>
              </div>
              <ul className={styles.questionList}>
                {registrationQuestions.map((q) => (
                  <li key={q.label} className={styles.questionItem}>
                    <label>
                      <input
                        type="checkbox"
                        checked={questionSelection.includes(q.label)}
                        onChange={() => toggleQuestion(q.label)}
                      />
                      <span className={styles.questionLabel}>{q.label}</span>
                      <span className={styles.questionMeta}>
                        {q.answerCount} answers
                        {q.sensitive ? ' · sensitive' : ''}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className={styles.actionsFooter}>
        <button
          type="button"
          className={styles.btnSecondary}
          disabled={loadingQuestions || !lumaId}
          onClick={handleLoadRegistrationQuestions}
        >
          {loadingQuestions ? 'Loading…' : 'Load registration questions'}
        </button>
        <button
          type="button"
          className={styles.btnSecondary}
          disabled={savingSelection || totalQuestions === 0}
          onClick={handleSaveQuestionSelection}
        >
          {savingSelection ? 'Saving…' : 'Save question selection'}
        </button>
        <button
          type="button"
          className={styles.btnPrimary}
          disabled={generatingSummary || !lumaId || questionSelection.length === 0}
          onClick={handleGenerateRegistrationSummary}
        >
          {generatingSummary
            ? 'Generating…'
            : registrationSummary
              ? 'Regenerate summary'
              : 'Generate summary'}
        </button>
      </div>
    </div>
  );
}
