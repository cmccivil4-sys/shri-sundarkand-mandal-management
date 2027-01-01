// src/components/common/Modal.tsx
import React, { ReactNode, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useAnimatedPresence } from '../../hooks/useAnimatedPresence';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  maxWidthClass?: string;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  maxWidthClass = 'max-w-lg',
}) => {
  const { shouldRender, dataState } = useAnimatedPresence(isOpen, 200);
  const lastContentRef = useRef<{
    title?: string;
    children: ReactNode;
    maxWidthClass: string;
  }>({ title, children, maxWidthClass });

  if (isOpen) {
    lastContentRef.current = { title, children, maxWidthClass };
  }

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  if (!shouldRender) return null;

  const display = isOpen ? { title, children, maxWidthClass } : lastContentRef.current;

  return (
    <div
      data-state={dataState}
      className="mandal-dialog-backdrop fixed inset-0 bg-black/40 backdrop-blur-[2px] flex items-center justify-center z-50 p-2 sm:p-4"
      aria-modal="true"
      role="dialog"
    >
      <div
        data-state={dataState}
        className={`mandal-dialog-panel bg-[#FFFDF9] border border-[#E4D8C4] rounded-2xl shadow-[0_24px_64px_rgba(36,25,20,0.22),0_4px_16px_rgba(110,30,36,0.08)] w-full ${display.maxWidthClass} max-h-[92vh] flex flex-col`}
      >
        <div className="px-3.5 sm:px-5 py-3 border-b border-[#EDE4D3] flex items-center justify-between gap-2 shrink-0">
          {display.title ? (
            <h2 className="text-[17px] sm:text-lg lg:text-[19px] font-bold leading-snug text-maroon">
              {display.title}
            </h2>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-gray-500 hover:text-gray-800 hover:bg-gray-100 rounded-lg shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-3.5 sm:p-5 overflow-y-auto max-h-[82vh]">{display.children}</div>
      </div>
    </div>
  );
};
