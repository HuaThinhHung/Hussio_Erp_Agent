import type { Config } from 'tailwindcss';

/**
 * HUSSIO ERP — Design tokens theo Brand Guideline v1.0
 * Chủ đạo: Navy #1B2A41 (xanh đen như logo) trên nền sáng kem/trắng.
 * Tỉ lệ 60-30-10 · tối giản · nhiều khoảng trắng · KHÔNG glow/neon · bo góc nhỏ.
 */
const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // ── Navy thương hiệu (màu chủ đạo) ──
        navy: {
          50:  '#f4f6f9',
          100: '#e6ebf1',
          200: '#c9d3e1',
          300: '#9fb0c7',
          400: '#6b829f',
          500: '#46597b',
          600: '#344563',
          700: '#27344c',
          800: '#1B2A41', // HUSSIO Navy
          900: '#141f30',
          950: '#0b1320',
        },
        // ── Mercury — "Mountain Top Command Center" (dark theme) ──
        mercury: {
          space:     '#171721', // deep-space (nền ngoài cùng)
          slate:     '#1e1e2a', // midnight-slate (nền chính)
          graphite:  '#272735', // surface tương tác
          lead:      '#70707d', // viền / phụ
          starlight: '#ededf3', // chữ chính
          silver:    '#c3c3cc', // chữ phụ
          blue:      '#5266eb', // accent — CHỈ dùng cho CTA chính
          ghost:     '#cdddff',
        },
        // ── Neutral ấm (British) ──
        cream:    '#F4EFE6',
        'cream-deep': '#ECE3D2',
        beige:    '#D8C9B0',
        powder:   '#DCE7F2', // xanh nhạt moodboard
        charcoal: '#2B2B2B',
        ink:      '#0A0A0A',
        // ── Accent (dùng tiết chế) ──
        gold:     '#C9A961',
        burgundy: '#6E1F2A',
        // ── Hairline / surface ──
        line: {
          DEFAULT: '#E7E0D3',
          soft:    '#F0EBE0',
          strong:  '#D6CCB9',
        },

        // ── Giữ scale cũ làm fallback (JIT chỉ xuất class dùng tới) ──
        hussio: {
          gold: '#C9A961', black: '#0A0A0A', charcoal: '#18181B',
          navy: '#1B2A41', beige: '#D8C9B0', cream: '#F4EFE6', burgundy: '#6E1F2A',
        },
        dark: {
          50: '#f7f7f8', 100: '#eeeef0', 200: '#d5d5db', 300: '#b0b0bc',
          400: '#87879a', 500: '#6b6b7e', 600: '#565667', 700: '#454554',
          750: '#3f3f4d', 800: '#3a3a47', 850: '#27272a', 900: '#18181b', 950: '#0A0A0A',
        },
      },
      fontFamily: {
        sans:    ['Inter', 'system-ui', 'sans-serif'],
        display: ['Inter', 'system-ui', 'sans-serif'],
        mono:    ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        card:        '0 1px 2px rgba(27,42,65,0.04), 0 4px 14px rgba(27,42,65,0.05)',
        'card-hover':'0 2px 6px rgba(27,42,65,0.07), 0 10px 30px rgba(27,42,65,0.09)',
        navy:        '0 8px 22px rgba(27,42,65,0.20)',
      },
      letterSpacing: {
        tightish: '-0.02em',
      },
    },
  },
  plugins: [],
};

export default config;
