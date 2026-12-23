import type { ReportDocument } from '../types/document';
import { stripHtmlToText } from './paginationEngine';

const SNAPSHOTS_KEY = 'reportforge_snapshots_v1';
const MAX_SNAPSHOTS = 12;

export interface DocumentSnapshot {
  id: string;
  label: string;
  kind: 'manual' | 'auto' | 'milestone';
  createdAt: string;
  docTitle: string;
  blockCount: number;
  wordCount: number;
  document: ReportDocument;
}

function countWords(doc: ReportDocument): number {
  let words = 0;
  for (const b of doc.blocks) {
    if (b.type === 'paragraph' || b.type === 'heading' || b.type === 'callout' || b.type === 'textbox') {
      const t = stripHtmlToText(b.html);
      if (t) words += t.split(/\s+/).length;
    } else if (b.type === 'table') {
      for (const r of b.rows) {
        for (const c of r) {
          if (c.raw) words += c.raw.split(/\s+/).length;
        }
      }
    }
  }
  return words;
}

export function loadSnapshots(): DocumentSnapshot[] {
  try {
    const raw = localStorage.getItem(SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistSnapshots(list: DocumentSnapshot[]) {
  try {
    localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(list.slice(0, MAX_SNAPSHOTS)));
  } catch {
    // If localStorage is near quota, trim oldest snapshots and retry once
    try {
      localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(list.slice(0, Math.min(5, list.length))));
    } catch {
      // ignore storage exhaustion gracefully
    }
  }
}

export function saveSnapshot(
  doc: ReportDocument,
  label: string,
  kind: DocumentSnapshot['kind'] = 'manual'
): DocumentSnapshot[] {
  const existing = loadSnapshots();
  const snap: DocumentSnapshot = {
    id: `snap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    label: label.trim() || (kind === 'auto' ? 'Auto-Backup' : 'Manual Snapshot'),
    kind,
    createdAt: new Date().toISOString(),
    docTitle: doc.title || 'Untitled Report',
    blockCount: doc.blocks.length,
    wordCount: countWords(doc),
    document: JSON.parse(JSON.stringify(doc)) as ReportDocument,
  };
  // Keep latest auto-backups pruned while prioritizing manual/milestone snapshots
  const next = [snap, ...existing];
  if (next.length > MAX_SNAPSHOTS) {
    const autos = next.filter((s) => s.kind === 'auto');
    if (autos.length > 4) {
      const dropId = autos[autos.length - 1].id;
      const trimmed = next.filter((s) => s.id !== dropId);
      persistSnapshots(trimmed);
      return trimmed;
    }
  }
  const finalList = next.slice(0, MAX_SNAPSHOTS);
  persistSnapshots(finalList);
  return finalList;
}

export function renameSnapshot(id: string, newLabel: string): DocumentSnapshot[] {
  const next = loadSnapshots().map((s) =>
    s.id === id ? { ...s, label: newLabel.trim() || s.label } : s
  );
  persistSnapshots(next);
  return next;
}

export function deleteSnapshot(id: string): DocumentSnapshot[] {
  const next = loadSnapshots().filter((s) => s.id !== id);
  persistSnapshots(next);
  return next;
}
