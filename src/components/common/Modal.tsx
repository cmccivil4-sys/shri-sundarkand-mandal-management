// src/components/common/Modal.tsx
import React, { ReactNode, useEffect } from 'react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  titleNoTranslate?: boolean;
  children: ReactNode;
  maxWidthClass?: string;
}

export const Modal: React.FC<ModalProps> = ({ isOpen, onClose, title, titleNoTranslate = false, children, maxWidthClass = 'max-w-lg' }) => {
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
    <div className="fixed inset-0 bg-black bg-opacity-30 flex items-center justify-center z-50" aria-modal="true" role="dialog">
      <div className={`bg-white rounded-lg shadow-lg w-full ${maxWidthClass} mx-4`}>
        {title && <div className="px-4 py-2 border-b"><h2 className="text-lg font-semibold">{titleNoTranslate ? <span data-no-translate>{title}</span> : title}</h2></div>}
        <div className="p-4 overflow-y-auto max-h-96">{children}</div>
        <div className="px-4 py-2 border-t flex justify-end">
          <button onClick={onClose} className="px-4 py-1 bg-gray-300 text-gray-800 rounded hover:bg-gray-400">
            बंद करा
          </button>
        </div>
      </div>
    </div>
  );
};
