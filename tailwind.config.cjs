module.exports = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Brand heritage devotional tokens (Royal Kumkum, Burnished Saffron, Antique Gold, Silk Ivory).
        forest: '#B85818',
        saffron: '#C46B1E',
        'saffron-deep': '#934210',
        gold: '#BA8F38',
        'gold-light': '#E4CB8E',
        cream: '#FAF5EA',
        'cream-deep': '#F1E6CE',
        maroon: '#6E1E24',
        'maroon-dark': '#4D1217',

        // Refined Temple Jade (emerald)
        emerald: {
          50: '#EEF6F2',
          100: '#D9EBE2',
          200: '#B9D8C9',
          300: '#8EBDA7',
          400: '#5D9B7F',
          500: '#3B7D61',
          600: '#27664C',
          700: '#1D543D',
          800: '#164230',
          900: '#113326',
          950: '#091E16',
        },

        // Refined Sage-Jade (green)
        green: {
          50: '#F0F7F2',
          100: '#DDECE2',
          200: '#BDDBC7',
          300: '#92C1A3',
          400: '#649F7A',
          500: '#41805B',
          600: '#2D6B48',
          700: '#22563A',
          800: '#1A442E',
          900: '#143524',
          950: '#0B1F15',
        },

        // Refined Burnished Ochre (amber)
        amber: {
          50: '#FCF6E8',
          100: '#F6E9C8',
          200: '#ECD294',
          300: '#DFB65D',
          400: '#CF9A35',
          500: '#B8801F',
          600: '#9B6614',
          700: '#7E4F10',
          800: '#643E0F',
          900: '#50310E',
          950: '#2E1B06',
        },

        // Refined Champagne Honey (yellow)
        yellow: {
          50: '#FCF8EB',
          100: '#F7ECCC',
          200: '#EED99C',
          300: '#E0C069',
          400: '#CFA640',
          500: '#B68C25',
          600: '#96701A',
          700: '#795814',
          800: '#604511',
          900: '#4D3710',
          950: '#2B1E07',
        },

        // Refined Terracotta Clay (orange)
        orange: {
          50: '#FCF2EC',
          100: '#F7E0D2',
          200: '#EDC1A7',
          300: '#DF9B75',
          400: '#CD7548',
          500: '#B95B2B',
          600: '#A0471E',
          700: '#833717',
          800: '#682C14',
          900: '#522413',
          950: '#2E1208',
        },

        // Refined Sindoor Crimson (red)
        red: {
          50: '#FAF0F0',
          100: '#F3DCDD',
          200: '#E7BCBF',
          300: '#D48F94',
          400: '#BC6168',
          500: '#A63E47',
          600: '#8F2D36',
          700: '#77222A',
          800: '#611C23',
          900: '#4E171D',
          950: '#2B0B0F',
        },

        // Refined Dusty Rosewood (rose)
        rose: {
          50: '#FAF1F3',
          100: '#F2DFE4',
          200: '#E6C2CB',
          300: '#D298A6',
          400: '#B96A7E',
          500: '#9F475F',
          600: '#88344B',
          700: '#70273B',
          800: '#5B2030',
          900: '#491B28',
          950: '#290E15',
        },

        // Refined Royal Slate Sapphire (blue)
        blue: {
          50: '#F0F4FA',
          100: '#DFE8F4',
          200: '#C2D2E8',
          300: '#9AB3D6',
          400: '#6D8FBE',
          500: '#4A6FA4',
          600: '#33588C',
          700: '#264672',
          800: '#1E385C',
          900: '#182D4A',
          950: '#0E1B2D',
        },

        // Refined Deep Peacock Indigo (indigo)
        indigo: {
          50: '#F1F2FA',
          100: '#E2E4F3',
          200: '#C8CCE8',
          300: '#A4ACD6',
          400: '#7C86BF',
          500: '#5963A3',
          600: '#424C8B',
          700: '#333C72',
          800: '#29305C',
          900: '#22274A',
          950: '#13162D',
        },

        // Refined Royal Plum (purple)
        purple: {
          50: '#F6F1F8',
          100: '#EBE0F0',
          200: '#D7C3E1',
          300: '#BC9BCB',
          400: '#9A6FAD',
          500: '#7E5092',
          600: '#673D79',
          700: '#533063',
          800: '#42264E',
          900: '#351F3E',
          950: '#1F1125',
        },

        // Refined Antique Lotus Rose (pink)
        pink: {
          50: '#FAF1F5',
          100: '#F3DFE9',
          200: '#E6C2D4',
          300: '#D197B4',
          400: '#B66B91',
          500: '#9B4B74',
          600: '#82385E',
          700: '#6B2C4C',
          800: '#56243E',
          900: '#451E33',
          950: '#270F1C',
        },

        // Unified warm heritage neutrals so stone & gray harmonize seamlessly with cream & maroon
        stone: {
          50: '#FAF8F4',
          100: '#F3EFE8',
          200: '#E6DED2',
          300: '#D3C7B6',
          400: '#A89886',
          500: '#7A6B5C',
          600: '#5E5044',
          700: '#473B31',
          800: '#312720',
          900: '#211A15',
          950: '#110D0B',
        },
        gray: {
          50: '#FAF8F4',
          100: '#F2EEE7',
          200: '#E5DDD1',
          300: '#D2C6B5',
          400: '#A69684',
          500: '#78695B',
          600: '#5C4F43',
          700: '#453930',
          800: '#2F261F',
          900: '#201914',
          950: '#100C0A',
        },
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
