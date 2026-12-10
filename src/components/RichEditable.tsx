import React, { useLayoutEffect, useRef } from 'react';

interface RichEditableProps {
  html: string;
  onChange: (nextHtml: string) => void;
  onFocus?: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onSplitAtCaret?: (beforeHtml: string, afterHtml: string) => void;
  onBackspaceEmpty?: () => void;
  className?: string;
  style?: React.CSSProperties;
  placeholder?: string;
  tagName?: 'div' | 'span' | 'h1' | 'h2' | 'h3' | 'p';
  blockId?: string;
}

function fragmentToHtml(frag: DocumentFragment): string {
  const div = document.createElement('div');
  div.appendChild(frag);
  return div.innerHTML;
}

export const RichEditable: React.FC<RichEditableProps> = ({
  html,
  onChange,
  onFocus,
  onKeyDown,
  onSplitAtCaret,
  onBackspaceEmpty,
  className = '',
  style,
  placeholder,
  tagName = 'div',
  blockId,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const lastHtmlRef = useRef<string>(html);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.innerHTML !== html && (document.activeElement !== el || html !== lastHtmlRef.current)) {
      el.innerHTML = html;
      lastHtmlRef.current = html;
    }
  }, [html]);

  const handleInput = () => {
    const el = ref.current;
    if (!el) return;
    const next = el.innerHTML;
    lastHtmlRef.current = next;
    onChange(next);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (el && onSplitAtCaret && e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        e.preventDefault();
        const range = sel.getRangeAt(0);
        const beforeRange = document.createRange();
        beforeRange.selectNodeContents(el);
        beforeRange.setEnd(range.startContainer, range.startOffset);

        const afterRange = document.createRange();
        afterRange.selectNodeContents(el);
        afterRange.setStart(range.endContainer, range.endOffset);

        const beforeHtml = fragmentToHtml(beforeRange.cloneContents());
        const afterHtml = fragmentToHtml(afterRange.cloneContents());
        lastHtmlRef.current = beforeHtml;
        el.innerHTML = beforeHtml;
        onSplitAtCaret(beforeHtml, afterHtml);
        return;
      }
    }

    if (el && onBackspaceEmpty && e.key === 'Backspace' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const plain = (el.textContent ?? '').replace(/\u200B/g, '');
      if (plain.length === 0) {
        e.preventDefault();
        onBackspaceEmpty();
        return;
      }
    }

    onKeyDown?.(e);
  };

  const Tag = tagName as React.ElementType;

  return (
    <Tag
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      data-block-id={blockId}
      data-placeholder={placeholder}
      className={`editable-rich ${className}`}
      style={style}
      onFocus={onFocus}
      onInput={handleInput}
      onBlur={handleInput}
      onKeyDown={handleKeyDown}
    />
  );
};
