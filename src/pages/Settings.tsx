import React from 'react';
import { useNavigate } from 'react-router-dom';

const Settings: React.FC = () => {
  const navigate = useNavigate();
  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold text-gray-800">सेटिंग्स</h2>
      <p className="text-gray-500">DEMO: डेमो मोड (विनंती, टेबल, इ.) सध्या चालू आहे.</p>

      {/* Data Management Section */}
      <section className="mt-6 p-4 border border-gray-200 rounded-md">
        <h3 className="text-lg font-medium text-red-700">डेटा व्यवस्थापन (Data Management)</h3>
        <p className="mt-2 text-sm text-gray-600">
          ही क्रिया केल्यास App मधील सर्व हिशोब आणि नोंदी कायमस्वरूपी हटवेल.
        </p>
        <button
          className="mt-3 inline-flex items-center px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 focus:outline-none"
          onClick={() => navigate('/delete-all')}
        >
          सर्व डेटा हटवा (Delete All Data)
        </button>
      </section>
    </div>
  );
};

export default Settings;
