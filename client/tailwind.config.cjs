/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        primary:  '#00C2FF',
        success:  '#00C805',
        danger:   '#FF5000',
        surface:  '#111827',
        elevated: '#1F2937',
        border:   '#374151',
        muted:    '#6B7280',
      },
      animation: {
        'pulse-green': 'pulseGreen 0.6s ease-in-out',
        'pulse-red':   'pulseRed 0.6s ease-in-out',
        'fade-in':     'fadeIn 0.3s ease-in-out',
      },
      keyframes: {
        pulseGreen: {
          '0%, 100%': { backgroundColor: 'transparent' },
          '50%':      { backgroundColor: 'rgba(0, 200, 5, 0.15)' },
        },
        pulseRed: {
          '0%, 100%': { backgroundColor: 'transparent' },
          '50%':      { backgroundColor: 'rgba(255, 80, 0, 0.15)' },
        },
        fadeIn: {
          '0%':   { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
}
