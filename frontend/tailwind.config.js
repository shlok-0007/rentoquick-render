/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{js,ts,jsx,tsx}",
    ],
    theme: {
        extend: {
            fontFamily: {
                sans: ['Inter', 'sans-serif'],
                display: ['Plus Jakarta Sans', 'sans-serif'],
            },
            colors: {
                primary: {
                    50: '#edf8f3', 100: '#ddf4e9', 200: '#abe2ce', 300: '#69bfaa',
                    400: '#248873', 500: '#006653', 600: '#004c40', 700: '#004337',
                    800: '#103d34', 900: '#10352d', 950: '#092821',
                },
                accent: { 50: '#f8f9f5', 100: '#ddf4e9' },
                surface: {
                    50: '#f8f9f5', 100: '#edf2ed', 200: '#dce4df', 300: '#b6c5be',
                    400: '#748580', 500: '#617671', 600: '#50635f', 700: '#405651',
                    800: '#354c46', 900: '#233c36', 950: '#142824',
                },
            },
            animation: {
                'fade-in-up': 'fadeInUp 0.6s ease forwards',
                'shimmer': 'shimmer 1.5s infinite',
                'pulse-glow': 'pulseGlow 2.4s infinite',
                'float': 'float 6s ease-in-out infinite',
                'float-slow': 'float 9s ease-in-out infinite',
                'blob': 'blob 14s ease-in-out infinite',
                'marquee': 'marquee 30s linear infinite',
                'scale-in-center': 'scaleInCenter 0.2s ease forwards',
            },
            keyframes: {
                fadeInUp: {
                    from: { opacity: '0', transform: 'translateY(24px)' },
                    to: { opacity: '1', transform: 'translateY(0)' },
                },
                shimmer: {
                    '0%': { backgroundPosition: '-200% 0' },
                    '100%': { backgroundPosition: '200% 0' },
                },
                pulseGlow: {
                    '0%, 100%': { boxShadow: '0 0 0 0 rgba(222, 107, 107, 0.4)' },
                    '50%': { boxShadow: '0 0 0 14px rgba(222, 107, 107, 0)' },
                },
                float: {
                    '0%, 100%': { transform: 'translateY(0)' },
                    '50%': { transform: 'translateY(-12px)' },
                },
                blob: {
                    '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
                    '33%': { transform: 'translate(30px, -40px) scale(1.1)' },
                    '66%': { transform: 'translate(-20px, 20px) scale(0.95)' },
                },
                marquee: {
                    '0%': { transform: 'translateX(0)' },
                    '100%': { transform: 'translateX(-50%)' },
                },
                scaleInCenter: {
                    from: { opacity: '0', transform: 'scale(0.95)' },
                    to: { opacity: '1', transform: 'scale(1)' },
                },
            },
        },
    },
    plugins: [],
}
