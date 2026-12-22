/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        espresso: {
          DEFAULT: '#3B241C',
          50: '#FAF5EF',
          100: '#F2E7DC',
          200: '#E2CDBB',
          300: '#CDAA8F',
          400: '#A67A5E',
          500: '#7E543C',
          600: '#5C3A2B',
          700: '#482B20',
          800: '#3B241C',
          900: '#2B1913',
          950: '#1E110D',
        },
        caramel: {
          DEFAULT: '#C58B55',
          50: '#FBF6EF',
          100: '#F5E9D9',
          200: '#EBD2B3',
          300: '#DDB685',
          400: '#D09E69',
          500: '#C58B55',
          600: '#B27541',
          700: '#925C33',
          800: '#75492C',
          900: '#5E3B25',
        },
        cream: '#F7F1E8',
        porcelain: '#FCFAF7',
        coffee: '#29211D',
        fresh: '#4C956C',
        tomato: '#D9534F',
      },
      fontFamily: {
        display: ['"Playfair Display"', 'Georgia', 'serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 12px 40px -16px rgba(59, 36, 28, 0.18)',
        card: '0 8px 30px -12px rgba(59, 36, 28, 0.16)',
        lift: '0 24px 60px -24px rgba(59, 36, 28, 0.32)',
        inset: 'inset 0 1px 0 rgba(255,255,255,0.65)',
      },
      backgroundImage: {
        'warm-radial': 'radial-gradient(circle at top left, #FBF6EF 0%, #FCFAF7 45%, #F7F1E8 100%)',
        'espresso-radial': 'radial-gradient(circle at top right, #5C3A2B 0%, #3B241C 45%, #24140F 100%)',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-600px 0' },
          '100%': { backgroundPosition: '600px 0' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        pulseSoft: {
          '0%, 100%': { opacity: '0.5', transform: 'scale(1)' },
          '50%': { opacity: '0.15', transform: 'scale(1.08)' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.8s linear infinite',
        float: 'float 6s ease-in-out infinite',
        'pulse-soft': 'pulseSoft 2.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
