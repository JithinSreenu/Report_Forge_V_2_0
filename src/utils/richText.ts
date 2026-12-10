export function applyInlineCommand(command: string, value?: string) {
  try {
    document.execCommand(command, false, value);
  } catch {
    // Ignore if selection is outside editable area
  }
}

export function applyInlineSpanStyle(styleProp: 'fontSize' | 'fontFamily' | 'color' | 'backgroundColor', value: string) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return false;
  const range = sel.getRangeAt(0);
  if (range.collapsed) return false;

  // Verify selection is inside a contentEditable element
  let node: Node | null = range.commonAncestorContainer;
  let editableRoot: HTMLElement | null = null;
  while (node) {
    if (node instanceof HTMLElement && node.isContentEditable) {
      editableRoot = node;
      break;
    }
    node = node.parentNode;
  }
  if (!editableRoot) return false;

  const span = document.createElement('span');
  span.style[styleProp] = value;

  try {
    const contents = range.extractContents();
    span.appendChild(contents);
    range.insertNode(span);

    // Re-select the newly styled span
    const newRange = document.createRange();
    newRange.selectNodeContents(span);
    sel.removeAllRanges();
    sel.addRange(newRange);
    return true;
  } catch {
    return false;
  }
}

export function hasNonCollapsedSelectionInEditable(): boolean {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return false;
  const range = sel.getRangeAt(0);
  if (range.collapsed) return false;
  let node: Node | null = range.commonAncestorContainer;
  while (node) {
    if (node instanceof HTMLElement && node.isContentEditable) return true;
    node = node.parentNode;
  }
  return false;
}

export function clearInlineFormatting() {
  applyInlineCommand('removeFormat');
}

export const FONT_FAMILIES = [
  { label: 'Calibri (Standard)', value: 'Calibri, "Segoe UI", Arial, sans-serif' },
  { label: 'Times New Roman', value: '"Times New Roman", Times, Georgia, serif' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Georgia', value: 'Georgia, "Times New Roman", serif' },
  { label: 'Segoe UI', value: '"Segoe UI", Tahoma, Geneva, Verdana, sans-serif' },
  { label: 'Cambria', value: 'Cambria, Georgia, serif' },
  { label: 'Courier New', value: '"Courier New", Courier, monospace' },
];

export const FONT_SIZES_PT = [8, 9, 10, 10.5, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 32, 36];

export const PRESET_COLORS = [
  '#0f172a',
  '#1e293b',
  '#334155',
  '#64748b',
  '#1e40af',
  '#0369a1',
  '#0f766e',
  '#15803d',
  '#b45309',
  '#b91c1c',
  '#7e22ce',
  '#be185d',
  '#ffffff',
];

export const HIGHLIGHT_COLORS = [
  'transparent',
  '#fef08a',
  '#bbf7d0',
  '#bae6fd',
  '#fbcfe8',
  '#fed7aa',
  '#e9d5ff',
  '#f1f5f9',
];
