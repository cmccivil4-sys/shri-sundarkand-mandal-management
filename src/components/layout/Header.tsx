import React from 'react';
import { useLocation } from 'react-router-dom';

const routeTitles: Record<string, string> = {
  '/dashboard': 'डॅशबोर्ड',
  '/income': 'जमा व्यवस्थापन',
  '/expenses': 'खर्च व्यवस्थापन',
  '/programs': 'कार्यक्रम व उत्सव',
  '/members': 'सभासद व्यवस्थापन',
  '/reports': 'आर्थिक अहवाल',
  '/backup': 'Backup व Export',
  '/settings': 'सेटिंग्ज',
  '/delete-all': 'सर्व डेटा हटवा',
};

export const Header: React.FC = () => {
  const location = useLocation();
  const title = routeTitles[location.pathname] || 'श्री सुंदरकांड मंडळ हिशोब व्यवस्थापन';
  return (
    <header className="bg-forest text-white p-4 pl-14 md:pl-4 shadow-md flex justify-between items-center">
      <h1 className="text-2xl font-bold">{title}</h1>
    </header>
  );
};
