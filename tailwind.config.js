/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        sun: '#f2b134',
        sunk: '#2a1c02',
        herb: { DEFAULT: '#1d6a44', soft: '#e3efe8' },
        tom: { DEFAULT: '#d63c24', soft: '#fbe7e3' },
        ink: '#1c1812',
        mut: '#6d655a',
        line: '#ebe4d8',
        soft: '#faf6ef',
        wood: '#f3e6d2',
      },
      fontFamily: {
        display: ['Lalezar', 'IBM Plex Sans Arabic', 'sans-serif'],
        sans: ['IBM Plex Sans Arabic', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
