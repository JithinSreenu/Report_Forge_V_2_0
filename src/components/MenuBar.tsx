import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';

export interface MenuActionItem {
  label: string;
  shortcut?: string;
  checked?: boolean;
  disabled?: boolean;
  divider?: boolean;
  onClick?: () => void;
  submenu?: MenuActionItem[];
}

export interface TopMenuDefinition {
  id: string;
  label: string;
  items: MenuActionItem[];
}

interface MenuBarProps {
  menus: TopMenuDefinition[];
}

export const MenuBar: React.FC<MenuBarProps> = ({ menus }) => {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [openSubIndex, setOpenSubIndex] = useState<number | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
        setOpenSubIndex(null);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, []);

  const renderMenuList = (items: MenuActionItem[], isSub = false) => (
    <div className={isSub ? 'menu-dropdown submenu-dropdown' : 'menu-dropdown'}>
      {items.map((item, idx) =>
        item.divider ? (
          <div key={`div_${idx}`} className="menu-divider" />
        ) : (
          <div
            key={`${item.label}_${idx}`}
            className="menu-item-wrap"
            onMouseEnter={() => {
              if (!isSub) setOpenSubIndex(item.submenu ? idx : null);
            }}
          >
            <button
              type="button"
              disabled={item.disabled}
              className="menu-dropdown-item"
              onClick={() => {
                if (item.submenu) return;
                item.onClick?.();
                setOpenMenuId(null);
                setOpenSubIndex(null);
              }}
            >
              <span className="menu-item-check">
                {item.checked ? <Check size={12} /> : null}
              </span>
              <span className="menu-item-label">{item.label}</span>
              {item.shortcut && <span className="menu-item-shortcut">{item.shortcut}</span>}
              {item.submenu && <ChevronRight size={13} style={{ opacity: 0.7 }} />}
            </button>
            {!isSub && item.submenu && openSubIndex === idx && renderMenuList(item.submenu, true)}
          </div>
        )
      )}
    </div>
  );

  return (
    <nav ref={barRef} className="office-menubar no-print" aria-label="Main Menu">
      {menus.map((m) => {
        const isOpen = openMenuId === m.id;
        return (
          <div key={m.id} className="menubar-trigger-wrap">
            <button
              type="button"
              className={`menubar-trigger ${isOpen ? 'open' : ''}`}
              onClick={() => {
                setOpenMenuId(isOpen ? null : m.id);
                setOpenSubIndex(null);
              }}
              onMouseEnter={() => {
                if (openMenuId && openMenuId !== m.id) {
                  setOpenMenuId(m.id);
                  setOpenSubIndex(null);
                }
              }}
            >
              {m.label}
            </button>
            {isOpen && renderMenuList(m.items)}
          </div>
        );
      })}
    </nav>
  );
};
