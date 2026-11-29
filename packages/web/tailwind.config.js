/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#fef7ee',
          100: '#fdedd6',
          200: '#fad9ad',
          300: '#f6bc71',
          400: '#f1973a',
          500: '#ed7d1a',
          600: '#e0610f',
          700: '#bc490d',
          800: '#943a0f',
          900: '#783110',
          950: '#401505',
        },
      },
      typography: (theme) => ({
        DEFAULT: {
          css: {
            '--tw-prose-body': theme('colors.gray.700'),
            '--tw-prose-headings': theme('colors.gray.900'),
            '--tw-prose-links': theme('colors.brand.600'),
            '--tw-prose-code': theme('colors.brand.600'),
            '--tw-prose-pre-bg': theme('colors.gray.900'),
            '--tw-prose-pre-code': theme('colors.gray.100'),
            '--tw-prose-quote-borders': theme('colors.brand.300'),
            'code::before': { content: '""' },
            'code::after': { content: '""' },
          },
        },
        dark: {
          css: {
            '--tw-prose-body': theme('colors.gray.300'),
            '--tw-prose-headings': theme('colors.white'),
            '--tw-prose-links': theme('colors.brand.400'),
            '--tw-prose-code': theme('colors.brand.400'),
            '--tw-prose-pre-bg': theme('colors.gray.950'),
            '--tw-prose-pre-code': theme('colors.gray.100'),
            '--tw-prose-quote-borders': theme('colors.brand.700'),
          },
        },
      }),
    },
  },
  plugins: [require('@tailwindcss/typography')],
};