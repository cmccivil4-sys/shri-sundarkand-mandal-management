// src/components/common/Modal.tsx
import React, { ReactNode, useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  maxWidthClass?: string;
}

export const Modal: React.FC<ModalProps> = ({ isOpen, onClose, title, children, maxWidthClass = 'max-w-lg' }) => {
  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-40 flex items-center justify-center z-50 p-2 sm:p-4" aria-modal="true" role="dialog">
      <div className={`bg-white rounded-xl shadow-xl w-full ${maxWidthClass} max-h-[92vh] flex flex-col`}>
        <div className="px-3.5 sm:px-5 py-3 border-b flex items-center justify-between gap-2 shrink-0">
          {title ? <h2 className="text-[17px] sm:text-lg lg:text-[19px] font-bold leading-snug text-maroon">{title}</h2> : <span />}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-gray-500 hover:text-gray-800 hover:bg-gray-100 rounded-lg shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-3.5 sm:p-5 overflow-y-auto max-h-[82vh]">{children}</div>
      </div>
    </div>
  );
};
