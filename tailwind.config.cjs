module.exports = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Retain the existing semantic token so every primary component
        // switches together to the requested amber-orange palette.
        forest: '#C65D00',
        saffron: '#F59E0B',
        gold: '#FBBF24',
      },
      fontFamily: {
        sans: ['"Noto Sans Devanagari"', 'system-ui'],
      },
    },
  },
  plugins: [],
};
