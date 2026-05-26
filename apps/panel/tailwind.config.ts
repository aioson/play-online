import type { Config } from 'tailwindcss';

// Design tokens wired to CSS variables from aioson-play-os-ui skill.
// Light mode default (PRD), dark toggle via data-theme="dark".
// Loaded by Tailwind 4 via @config in globals.css (v3 compat mode).
export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        bg: 'rgb(var(--color-bg) / <alpha-value>)',
        fg: 'rgb(var(--color-fg) / <alpha-value>)',
        muted: 'rgb(var(--color-muted) / <alpha-value>)',
        secondary: 'rgb(var(--color-secondary) / <alpha-value>)',
        label: 'rgb(var(--color-label) / <alpha-value>)',
        border: 'rgb(var(--color-border) / <alpha-value>)',
        'border-hover': 'rgb(var(--color-border-hover) / <alpha-value>)',
        'border-strong': 'rgb(var(--color-border-strong) / <alpha-value>)',
        card: 'rgb(var(--color-card) / <alpha-value>)',
        'card-hover': 'rgb(var(--color-card-hover) / <alpha-value>)',
        subtle: 'rgb(var(--color-subtle) / <alpha-value>)',
        overlay: 'rgb(var(--color-overlay) / <alpha-value>)',
        primary: 'rgb(var(--color-primary) / <alpha-value>)',
        'primary-fg': 'rgb(var(--color-primary-fg) / <alpha-value>)',
        success: 'rgb(var(--color-success) / <alpha-value>)',
        warning: 'rgb(var(--color-warning) / <alpha-value>)',
        danger: 'rgb(var(--color-danger) / <alpha-value>)',
        info: 'rgb(var(--color-info) / <alpha-value>)',
        'app-idle': 'rgb(var(--color-app-idle) / <alpha-value>)',
        'install-pending': 'rgb(var(--color-install-pending) / <alpha-value>)',
        'bridge-connecting': 'rgb(var(--color-bridge-connecting) / <alpha-value>)',
        'bridge-connected': 'rgb(var(--color-bridge-connected) / <alpha-value>)',
        'sidecar-active': 'rgb(var(--color-sidecar-active) / <alpha-value>)',
        'app-running': 'rgb(var(--color-app-running) / <alpha-value>)',
      },
      borderRadius: {
        sm: '6px',
        DEFAULT: '10px',
        md: '10px',
        lg: '14px',
        xl: '18px',
      },
    },
  },
} satisfies Config;
