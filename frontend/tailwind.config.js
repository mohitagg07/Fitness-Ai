/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,jsx,ts,tsx}',
    './src/**/*.{js,jsx,ts,tsx}',
  ],
  presets: [require('nativewind/preset')],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        vyrn: {
          graphite: '#060B0D',
          surface: '#0D191D',
          elevated: '#142329',
          border: '#20383C',
          lime: '#A8FF00',
          cyan: '#00CFF0',
          text: '#F4F6F2',
          muted: '#8795A3',
        },
      },
      fontFamily: {
        'inter-regular': ['Inter_400Regular'],
        'inter-medium': ['Inter_500Medium'],
        'inter-semibold': ['Inter_600SemiBold'],
        'inter-bold': ['Inter_700Bold'],
        'space-regular': ['SpaceGrotesk_400Regular'],
        'space-medium': ['SpaceGrotesk_500Medium'],
        'space-semibold': ['SpaceGrotesk_600SemiBold'],
        'space-bold': ['SpaceGrotesk_700Bold'],
      },
    },
  },
  plugins: [],
};
