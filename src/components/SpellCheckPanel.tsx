import React, { useMemo, useState } from 'react';
import { CheckCircle2, Sparkles, Wand2, X } from 'lucide-react';
import type { ReportDocument } from '../types/document';
import {
  addToPersonalDictionary,
  loadPersonalDictionary,
  scanDocumentSpellingAndGrammar,
  type SpellGrammarIssue,
  type SpellLang,
} from '../utils/spellingGrammar';

interface SpellCheckPanelProps {
  doc: ReportDocument;
  lang: SpellLang;
  autoCorrectEnabled: boolean;
  onToggleAutoCorrect: (enabled: boolean) => void;
  onAutoEditAll: (ignoredWords: Set<string>) => number;
  onChangeLang: (lang: SpellLang) => void;
  onApplyFix: (issue: SpellGrammarIssue, replacement: string) => void;
  onFixAll: (issues: SpellGrammarIssue[]) => void;
  onJumpToBlock: (blockId: string) => void;
  onClose: () => void;
}

export const SpellCheckPanel: React.FC<SpellCheckPanelProps> = ({
  doc,
  lang,
  autoCorrectEnabled,
  onToggleAutoCorrect,
  onAutoEditAll,
  onChangeLang,
  onApplyFix,
  onFixAll,
  onJumpToBlock,
  onClose,
}) => {
  const [dict, setDict] = useState<string[]>(loadPersonalDictionary);
  const [sessionIgnored, setSessionIgnored] = useState<Set<string>>(() => new Set());
  const [kindFilter, setKindFilter] = useState<'all' | 'spelling' | 'grammar' | 'variant'>('all');
  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({});
  const [autoEditMsg, setAutoEditMsg] = useState<string>('');

  const ignoredSet = useMemo(() => {
    const s = new Set(dict);
    sessionIgnored.forEach((w) => s.add(w));
    return s;
  }, [dict, sessionIgnored]);

  const allIssues = useMemo(
    () => scanDocumentSpellingAndGrammar(doc, lang, ignoredSet),
    [doc, ignoredSet, lang]
  );

  const filtered = allIssues.filter((i) => kindFilter === 'all' || i.kind === kindFilter);

  return (
    <aside className="comments-drawer no-print" aria-label="Grammar and Spelling Checker" style={{ width: 320 }}>
      <div className="sidebar-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Sparkles size={14} /> Proofing ({allIssues.length})
        </span>
        <button type="button" className="tool-btn" onClick={onClose} title="Close Proofing">
          <X size={13} />
        </button>
      </div>

      <div style={{ padding: '8px 10px', borderBottom: '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: 7 }}>
        {/* Language Toggle */}
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className={`tool-btn ${lang === 'en-US' ? 'active' : ''}`}
            style={{ flex: 1, fontSize: 11.5 }}
            onClick={() => onChangeLang('en-US')}
          >
            🇺🇸 US English
          </button>
          <button
            type="button"
            className={`tool-btn ${lang === 'en-GB' ? 'active' : ''}`}
            style={{ flex: 1, fontSize: 11.5 }}
            onClick={() => onChangeLang('en-GB')}
          >
            🇬🇧 UK English
          </button>
        </div>

        {/* Auto-Edit Enable / Disable Switch */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            padding: '6px 8px',
            borderRadius: 6,
            background: autoCorrectEnabled ? '#ecfdf5' : '#f8fafc',
            border: `1px solid ${autoCorrectEnabled ? '#86efac' : '#cbd5e1'}`,
            fontSize: 11.5,
          }}
        >
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              cursor: 'pointer',
              fontWeight: 700,
              color: autoCorrectEnabled ? '#065f46' : '#334155',
            }}
            title="When enabled, spelling typos, US/UK mismatches, and grammar errors auto-correct when you leave a text box or block"
          >
            <input
              type="checkbox"
              aria-label="Enable Auto-Edit"
              checked={autoCorrectEnabled}
              onChange={(e) => {
                onToggleAutoCorrect(e.target.checked);
                setAutoEditMsg(
                  e.target.checked
                    ? 'Auto-Edit enabled (fixes automatically on blur).'
                    : 'Auto-Edit disabled (suggestions only).'
                );
              }}
            />
            Auto-Edit: {autoCorrectEnabled ? 'ON' : 'OFF'}
          </label>
          <button
            type="button"
            className="tool-btn active"
            style={{ height: 22, fontSize: 10.5, padding: '0 7px' }}
            onClick={() => {
              const fixes = onAutoEditAll(ignoredSet);
              setAutoEditMsg(
                fixes > 0
                  ? `Auto-edited ${fixes} issue(s). Ctrl+Z to undo.`
                  : 'No safe auto-edits needed.'
              );
            }}
            title="Run safe Auto-Edit across the entire document right now"
          >
            <Wand2 size={11} /> Run Now
          </button>
        </div>

        {autoEditMsg && (
          <div style={{ fontSize: 10.5, color: '#047857', fontWeight: 600 }}>{autoEditMsg}</div>
        )}

        {/* Filter Pills */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 3 }}>
          {(['all', 'spelling', 'grammar', 'variant'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={`tool-btn ${kindFilter === k ? 'active' : ''}`}
              style={{ fontSize: 10.5, textTransform: 'capitalize', padding: '0 4px' }}
              onClick={() => setKindFilter(k)}
            >
              {k === 'variant' ? 'US/UK' : k}
            </button>
          ))}
        </div>

        {filtered.length > 0 && (
          <button
            type="button"
            className="top-btn primary"
            style={{ justifyContent: 'center', height: 27, fontSize: 11.5 }}
            onClick={() => onFixAll(filtered)}
          >
            Apply Top Suggestion to All ({filtered.length})
          </button>
        )}
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {filtered.length === 0 ? (
          <div style={{ fontSize: 12, color: '#15803d', textAlign: 'center', padding: '20px 8px' }}>
            <CheckCircle2 size={20} style={{ display: 'block', margin: '0 auto 6px' }} />
            Zero {kindFilter === 'all' ? '' : kindFilter} issues found in {lang === 'en-US' ? 'US' : 'UK'} English!
          </div>
        ) : (
          filtered.map((issue) => {
            const customVal = customDrafts[issue.id] ?? '';
            return (
              <div
                key={issue.id}
                style={{
                  border: `1px solid ${
                    issue.kind === 'spelling' ? '#fca5a5' : issue.kind === 'variant' ? '#93c5fd' : '#fcd34d'
                  }`,
                  background:
                    issue.kind === 'spelling' ? '#fef2f2' : issue.kind === 'variant' ? '#eff6ff' : '#fffbeb',
                  borderRadius: 6,
                  padding: 8,
                  fontSize: 11.5,
                  color: '#0f172a',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                  <strong
                    style={{
                      color: issue.kind === 'spelling' ? '#b91c1c' : issue.kind === 'variant' ? '#1e40af' : '#92400e',
                      textTransform: 'uppercase',
                      fontSize: 9.5,
                    }}
                  >
                    {issue.kind === 'variant' ? 'US/UK Variant' : issue.kind}
                  </strong>
                  <button
                    type="button"
                    className="tool-btn"
                    style={{ height: 19, fontSize: 10, padding: '0 5px' }}
                    onClick={() => onJumpToBlock(issue.blockId)}
                  >
                    Jump
                  </button>
                </div>
                <div style={{ margin: '3px 0', fontWeight: 600 }}>{issue.message}</div>
                <div style={{ fontSize: 10.5, color: '#475569', fontStyle: 'italic', marginBottom: 5 }}>
                  “{issue.context}”
                </div>

                {/* Corrected Suggestions */}
                {issue.suggestions.length > 0 && (
                  <div style={{ marginBottom: 5 }}>
                    <div style={{ fontSize: 9.5, fontWeight: 700, color: '#475569', marginBottom: 3 }}>
                      Corrected suggestions:
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {issue.suggestions.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          className="top-btn primary"
                          style={{ height: 22, padding: '0 7px', fontSize: 11 }}
                          onClick={() => onApplyFix(issue, sug)}
                        >
                          → {sug}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Custom Correction Input */}
                <div style={{ display: 'flex', gap: 4, marginBottom: 5 }}>
                  <input
                    type="text"
                    className="tool-input"
                    style={{ flex: 1, minWidth: 0, height: 22, fontSize: 11 }}
                    placeholder="Or type custom fix..."
                    value={customVal}
                    onChange={(e) => setCustomDrafts((d) => ({ ...d, [issue.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && customVal.trim()) {
                        onApplyFix(issue, customVal.trim());
                        setCustomDrafts((d) => {
                          const next = { ...d };
                          delete next[issue.id];
                          return next;
                        });
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="tool-btn"
                    style={{ height: 22, fontSize: 10.5, border: '1px solid #cbd5e1' }}
                    disabled={!customVal.trim()}
                    onClick={() => {
                      if (!customVal.trim()) return;
                      onApplyFix(issue, customVal.trim());
                      setCustomDrafts((d) => {
                        const next = { ...d };
                        delete next[issue.id];
                        return next;
                      });
                    }}
                  >
                    Apply
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className="tool-btn"
                    style={{ height: 21, fontSize: 10.5 }}
                    onClick={() => setSessionIgnored((s) => new Set([...s, issue.word.toLowerCase()]))}
                  >
                    Ignore
                  </button>
                  <button
                    type="button"
                    className="tool-btn"
                    style={{ height: 21, fontSize: 10.5 }}
                    onClick={() => setDict(addToPersonalDictionary(issue.word))}
                  >
                    + Dict
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
