/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          orange: '#E9631A',
          orangeHover: '#D35412',
          orangeSoft: '#FDF0E8',
          slate: '#315762',
          slateDark: '#24424B',
          slateDeep: '#1B3138',
          canvas: '#EFEFEF',
          border: '#E2E6E8',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Noto Sans Gujarati"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
