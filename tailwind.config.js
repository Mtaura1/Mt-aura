/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#FFF7ED',
          100: '#FFEDD5',
          200: '#FED7AA',
          300: '#FDBA74',
          400: '#FB923C',
          500: '#F97316',
          600: '#EA580C',
          700: '#C2410C',
          800: '#9A3412',
          900: '#7C2D12',
        },
        ink: {
          50: '#F8FAFC',
          100: '#F1F5F9',
          200: '#E2E8F0',
          300: '#CBD5E1',
          400: '#94A3B8',
          500: '#64748B',
          600: '#475569',
          700: '#334155',
          800: '#1E293B',
          900: '#0F172A',
          950: '#020617',
        },
        customer: {
          DEFAULT: '#0D9488',
          dark: '#0F766E',
          darker: '#134E4A',
          light: '#CCFBF1',
          softer: '#F0FDFA',
        },
        admin: {
          DEFAULT: '#4F46E5',
          dark: '#3730A3',
          darker: '#312E81',
          light: '#E0E7FF',
          softer: '#EEF2FF',
        },
        super: {
          DEFAULT: '#7C3AED',
          dark: '#5B21B6',
          darker: '#4C1D95',
          light: '#EDE9FE',
          softer: '#F5F3FF',
        },
      },
      fontFamily: {
        display: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
        body: ['Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(15,23,42,.06), 0 8px 24px -12px rgba(15,23,42,.10)',
        pop: '0 10px 28px -8px rgba(234,88,12,.38)',
        soft: '0 2px 10px -2px rgba(15,23,42,.08)',
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'slide-up': {
          '0%': { opacity: '0', transform: 'translateY(14px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-down': {
          '0%': { opacity: '0', transform: 'translateY(-10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-400px 0' },
          '100%': { backgroundPosition: '400px 0' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '.55' },
        },
        'ping-slow': {
          '0%': { transform: 'scale(1)', opacity: '.6' },
          '75%, 100%': { transform: 'scale(2.2)', opacity: '0' },
        },
        'grow-width': {
          '0%': { width: '0%' },
          '100%': { width: 'var(--grow-to, 100%)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-5px)' },
        },
        'pop-in': {
          '0%': { opacity: '0', transform: 'scale(.85)' },
          '70%': { transform: 'scale(1.06)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        'slide-in-left': {
          '0%': { opacity: '0', transform: 'translateX(-100%)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        'slide-in-right': {
          '0%': { opacity: '0', transform: 'translateX(100%)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        'slide-in-bottom': {
          '0%': { opacity: '0', transform: 'translateY(100%)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'page-in': {
          '0%': { opacity: '0', transform: 'translateY(16px)' },
          // "none" (not translateY(0)) — a persisted transform would keep the
          // page wrapper acting as the containing block for position:fixed
          // children (modals, drawers) rendered inside it.
          '100%': { opacity: '1', transform: 'none' },
        },
        typing: {
          '0%, 60%, 100%': { transform: 'translateY(0)', opacity: '.35' },
          '30%': { transform: 'translateY(-4px)', opacity: '1' },
        },
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
      },
      animation: {
        'fade-in': 'fade-in .35s ease-out both',
        'slide-up': 'slide-up .45s cubic-bezier(.16,1,.3,1) both',
        'slide-down': 'slide-down .3s cubic-bezier(.16,1,.3,1) both',
        shimmer: 'shimmer 1.8s linear infinite',
        'pulse-soft': 'pulse-soft 1.6s ease-in-out infinite',
        'ping-slow': 'ping-slow 1.8s cubic-bezier(0,0,.2,1) infinite',
        'grow-width': 'grow-width 1.2s cubic-bezier(.22,1,.36,1) both',
        float: 'float 3s ease-in-out infinite',
        'pop-in': 'pop-in .5s cubic-bezier(.16,1,.3,1) both',
        'slide-in-left': 'slide-in-left .4s cubic-bezier(.16,1,.3,1) both',
        'slide-in-right': 'slide-in-right .4s cubic-bezier(.16,1,.3,1) both',
        'slide-in-bottom': 'slide-in-bottom .45s cubic-bezier(.16,1,.3,1) both',
        'page-in': 'page-in .45s cubic-bezier(.16,1,.3,1) both',
        typing: 'typing 1.1s ease-in-out infinite',
        marquee: 'marquee 24s linear infinite',
      },
    },
  },
  plugins: [],
}
