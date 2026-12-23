import React, { useState } from 'react';
import { Check, MessageSquare, Trash2, X } from 'lucide-react';
import type { ReviewComment } from '../types/document';

interface CommentsDrawerProps {
  comments: ReviewComment[];
  activeBlockId: string | null;
  onAddComment: (blockId: string, author: string, text: string) => void;
  onToggleResolve: (commentId: string) => void;
  onDeleteComment: (commentId: string) => void;
  onJumpToBlock: (blockId: string) => void;
  onClose: () => void;
}

export const CommentsDrawer: React.FC<CommentsDrawerProps> = ({
  comments,
  activeBlockId,
  onAddComment,
  onToggleResolve,
  onDeleteComment,
  onJumpToBlock,
  onClose,
}) => {
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [author, setAuthor] = useState('Reviewer');
  const [draft, setDraft] = useState('');

  const filtered = comments.filter((c) =>
    filter === 'open' ? !c.resolved : filter === 'resolved' ? c.resolved : true
  );

  const handleSubmit = () => {
    const text = draft.trim();
    if (!text || !activeBlockId) return;
    onAddComment(activeBlockId, author.trim() || 'Reviewer', text);
    setDraft('');
  };

  return (
    <aside className="comments-drawer no-print" aria-label="Review Comments">
      <div className="sidebar-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <MessageSquare size={14} /> Review Comments ({comments.filter((c) => !c.resolved).length} open)
        </span>
        <button type="button" className="tool-btn" onClick={onClose} title="Close Comments">
          <X size={13} />
        </button>
      </div>

      <div style={{ padding: '8px 10px', borderBottom: '1px solid #cbd5e1', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <input
          type="text"
          className="tool-input"
          style={{ width: '100%', height: 26, fontSize: 11.5 }}
          value={author}
          placeholder="Your name..."
          onChange={(e) => setAuthor(e.target.value)}
        />
        <textarea
          rows={2}
          className="tool-input"
          style={{ width: '100%', fontSize: 12, padding: 6, resize: 'vertical' }}
          value={draft}
          placeholder={
            activeBlockId
              ? 'Add non-printing comment on active block...'
              : 'Click any block on the page first...'
          }
          onChange={(e) => setDraft(e.target.value)}
        />
        <button
          type="button"
          className="top-btn primary"
          style={{ justifyContent: 'center', height: 28, fontSize: 12 }}
          disabled={!activeBlockId || !draft.trim()}
          onClick={handleSubmit}
        >
          + Add Comment
        </button>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
          {(['all', 'open', 'resolved'] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={`tool-btn ${filter === f ? 'active' : ''}`}
              style={{ fontSize: 11, textTransform: 'capitalize' }}
              onClick={() => setFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {filtered.length === 0 ? (
          <div style={{ fontSize: 12, color: '#64748b', textAlign: 'center', padding: '16px 8px' }}>
            No {filter === 'all' ? '' : filter} review comments yet. Comments are never printed or exported.
          </div>
        ) : (
          filtered.map((c) => (
            <div
              key={c.id}
              style={{
                border: `1px solid ${c.resolved ? '#bbf7d0' : '#fcd34d'}`,
                background: c.resolved ? '#f0fdf4' : '#fffbeb',
                borderRadius: 6,
                padding: 8,
                fontSize: 12,
                color: '#0f172a',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                <strong>{c.author}</strong>
                <span style={{ fontSize: 10, color: '#64748b' }}>
                  {new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <div style={{ margin: '4px 0 6px 0', whiteSpace: 'pre-wrap' }}>{c.text}</div>
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  type="button"
                  className="tool-btn"
                  style={{ height: 22, fontSize: 10.5 }}
                  onClick={() => onJumpToBlock(c.blockId)}
                >
                  Jump
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  style={{ height: 22, fontSize: 10.5 }}
                  onClick={() => onToggleResolve(c.id)}
                >
                  <Check size={11} /> {c.resolved ? 'Reopen' : 'Resolve'}
                </button>
                <button
                  type="button"
                  className="tool-btn danger"
                  style={{ height: 22, fontSize: 10.5, marginLeft: 'auto' }}
                  onClick={() => onDeleteComment(c.id)}
                >
                  <Trash2 size={11} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
};
