module.exports = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Retain the existing semantic token so every primary component
        // stays harmonized with the devotional saffron-maroon palette.
        forest: '#C65D00',
        saffron: '#D97706',
        'saffron-deep': '#B44D00',
        gold: '#C89B3C',
        'gold-light': '#E8CC84',
        cream: '#FBF6E9',
        'cream-deep': '#F3E8CC',
        maroon: '#6B1D1D',
        'maroon-dark': '#4E1212',
      },
      fontFamily: {
        sans: ['"Noto Sans Devanagari"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
        display: ['"Noto Sans Devanagari"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
      },
      lineHeight: {
        devanagari: '1.6',
        'devanagari-tight': '1.36',
      },
    },
  },
  plugins: [],
};
