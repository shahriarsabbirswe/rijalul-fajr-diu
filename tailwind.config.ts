import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        forest: {
          DEFAULT: '#102D25',
          light: '#194237',
          dark: '#0A1E18',
        },
        olive: {
          DEFAULT: '#526B50',
          light: '#6A8668',
        },
        gold: {
          DEFAULT: '#D6B66D',
          muted: '#C2A055',
        },
        parchment: {
          DEFAULT: '#F6F3E9',
          surface: '#FFFFFF',
          border: '#E4DFD0',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        bengali: ['var(--font-noto-bengali)', 'system-ui', 'sans-serif'],
        arabic: ['var(--font-amiri)', 'var(--font-noto-naskh-arabic)', 'serif'],
      },
    },
  },
  plugins: [],
};

export default config;
