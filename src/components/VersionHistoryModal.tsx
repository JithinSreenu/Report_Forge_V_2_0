import React, { useState } from 'react';
import { Clock, RotateCcw, Save, Trash2, X } from 'lucide-react';
import type { ReportDocument } from '../types/document';
import {
  deleteSnapshot,
  loadSnapshots,
  renameSnapshot,
  saveSnapshot,
  type DocumentSnapshot,
} from '../utils/versionHistory';

interface VersionHistoryModalProps {
  currentDoc: ReportDocument;
  onRestore: (doc: ReportDocument) => void;
  onClose: () => void;
}

export const VersionHistoryModal: React.FC<VersionHistoryModalProps> = ({
  currentDoc,
  onRestore,
  onClose,
}) => {
  const [snapshots, setSnapshots] = useState<DocumentSnapshot[]>(() => loadSnapshots());
  const [newLabel, setNewLabel] = useState('');

  const handleSaveNow = () => {
    const next = saveSnapshot(currentDoc, newLabel.trim() || `Manual Save (${currentDoc.title})`, 'manual');
    setSnapshots(next);
    setNewLabel('');
  };

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div className="modal-card" style={{ width: 640, maxWidth: '95vw', maxHeight: '88vh' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Clock size={16} /> Version History &amp; Crash-Recovery Backups
          </span>
          <button type="button" className="tool-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="tool-input"
              style={{ flex: 1, height: 32 }}
              value={newLabel}
              placeholder="Snapshot label (e.g., Before Manager Review, Final Draft)..."
              onChange={(e) => setNewLabel(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveNow()}
            />
            <button type="button" className="top-btn primary" onClick={handleSaveNow}>
              <Save size={13} /> Save Snapshot
            </button>
          </div>

          <div style={{ fontSize: 11.5, color: '#475569' }}>
            Stores up to 12 local snapshots (auto-backups run periodically while editing, plus milestone backups before Index finalization). Restoring is undoable with <code>Ctrl+Z</code>.
          </div>

          {snapshots.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: '#64748b', fontSize: 13 }}>
              No snapshots saved yet. Click <strong>Save Snapshot</strong> above to capture a restore point.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {snapshots.map((snap) => (
                <div
                  key={snap.id}
                  style={{
                    border: '1px solid #cbd5e1',
                    borderRadius: 7,
                    padding: '10px 12px',
                    background: '#f8fafc',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        className="cover-editable-input"
                        value={snap.label}
                        onChange={(e) => setSnapshots(renameSnapshot(snap.id, e.target.value))}
                        style={{ fontWeight: 700, fontSize: 13, color: '#0f172a', padding: '0 2px' }}
                      />
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: 999,
                          textTransform: 'uppercase',
                          background: snap.kind === 'auto' ? '#e2e8f0' : snap.kind === 'milestone' ? '#dcfce7' : '#dbeafe',
                          color: snap.kind === 'auto' ? '#475569' : snap.kind === 'milestone' ? '#166534' : '#1e40af',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {snap.kind}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                      {new Date(snap.createdAt).toLocaleString()} · {snap.blockCount} blocks · {snap.wordCount} words
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="tool-btn"
                      onClick={() => {
                        onRestore(JSON.parse(JSON.stringify(snap.document)) as ReportDocument);
                        onClose();
                      }}
                    >
                      <RotateCcw size={12} /> Restore
                    </button>
                    <button
                      type="button"
                      className="tool-btn danger"
                      title="Delete Snapshot"
                      onClick={() => setSnapshots(deleteSnapshot(snap.id))}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="top-btn primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
