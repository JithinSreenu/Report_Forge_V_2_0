import React, { useMemo, useState } from 'react';
import { CheckCircle2, Sparkles, X } from 'lucide-react';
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
  onChangeLang: (lang: SpellLang) => void;
  onApplyFix: (issue: SpellGrammarIssue, replacement: string) => void;
  onFixAll: (issues: SpellGrammarIssue[]) => void;
  onJumpToBlock: (blockId: string) => void;
  onClose: () => void;
}

export const SpellCheckPanel: React.FC<SpellCheckPanelProps> = ({
  doc,
  lang,
  onChangeLang,
  onApplyFix,
  onFixAll,
  onJumpToBlock,
  onClose,
}) => {
  const [dict, setDict] = useState<string[]>(loadPersonalDictionary);
  const [sessionIgnored, setSessionIgnored] = useState<Set<string>>(() => new Set());
  const [kindFilter, setKindFilter] = useState<'all' | 'spelling' | 'grammar' | 'variant'>('all');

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
    <aside className="comments-drawer no-print" aria-label="Grammar and Spelling Checker" style={{ width: 300 }}>
      <div className="sidebar-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Sparkles size={14} /> Proofing ({allIssues.length})
        </span>
        <button type="button" className="tool-btn" onClick={onClose} title="Close Proofing">
          <X size={13} />
        </button>
      </div>

      <div style={{ padding: '8px 10px', borderBottom: '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: 6 }}>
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
            style={{ justifyContent: 'center', height: 26, fontSize: 11.5 }}
            onClick={() => onFixAll(filtered)}
          >
            Fix All Visible ({filtered.length})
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
          filtered.map((issue) => (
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
                <button
                  type="button"
                  className="tool-btn"
                  style={{ height: 22, fontSize: 10.5 }}
                  onClick={() => setSessionIgnored((s) => new Set([...s, issue.word.toLowerCase()]))}
                >
                  Ignore
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  style={{ height: 22, fontSize: 10.5 }}
                  onClick={() => setDict(addToPersonalDictionary(issue.word))}
                >
                  + Dict
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
};
