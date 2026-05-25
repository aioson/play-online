// Tailwind 4 ships its PostCSS plugin separately; configured here so
// Next.js picks it up automatically.
export default {
  plugins: {
    '@tailwindcss/postcss': {},
    autoprefixer: {},
  },
};
