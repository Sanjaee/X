import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
  	extend: {
  		colors: {
  			background: 'hsl(var(--tw-background))',
  			foreground: 'hsl(var(--tw-foreground))',
  			card: {
  				DEFAULT: 'hsl(var(--tw-card))',
  				foreground: 'hsl(var(--tw-card-foreground))'
  			},
  			popover: {
  				DEFAULT: 'hsl(var(--tw-popover))',
  				foreground: 'hsl(var(--tw-popover-foreground))'
  			},
  			primary: {
  				DEFAULT: 'hsl(var(--tw-primary))',
  				foreground: 'hsl(var(--tw-primary-foreground))'
  			},
  			secondary: {
  				DEFAULT: 'hsl(var(--tw-secondary))',
  				foreground: 'hsl(var(--tw-secondary-foreground))'
  			},
  			muted: {
  				DEFAULT: 'hsl(var(--tw-muted))',
  				foreground: 'hsl(var(--tw-muted-foreground))'
  			},
  			accent: {
  				DEFAULT: 'hsl(var(--tw-accent))',
  				foreground: 'hsl(var(--tw-accent-foreground))'
  			},
  			destructive: {
  				DEFAULT: 'hsl(var(--tw-destructive))',
  				foreground: 'hsl(var(--tw-destructive-foreground))'
  			},
  			border: 'hsl(var(--tw-border))',
  			input: 'hsl(var(--tw-input))',
  			ring: 'hsl(var(--tw-ring))',
  			sidebar: {
  				DEFAULT: 'hsl(var(--tw-sidebar-background))',
  				foreground: 'hsl(var(--tw-sidebar-foreground))',
  				primary: 'hsl(var(--tw-sidebar-primary))',
  				'primary-foreground': 'hsl(var(--tw-sidebar-primary-foreground))',
  				accent: 'hsl(var(--tw-sidebar-accent))',
  				'accent-foreground': 'hsl(var(--tw-sidebar-accent-foreground))',
  				border: 'hsl(var(--tw-sidebar-border))',
  				ring: 'hsl(var(--tw-sidebar-ring))'
  			},
  			subtle: 'var(--hover-subtle)',
  			brand: {
  				DEFAULT: '#1d9bf0',
  				hover: '#1a8cd8'
  			},
  			like: {
  				DEFAULT: '#f91880',
  				bg: 'rgba(249, 24, 128, 0.1)'
  			},
  			repost: {
  				DEFAULT: '#00ba7c',
  				bg: 'rgba(0, 186, 124, 0.1)'
  			}
  		},
  		borderRadius: {
  			lg: 'var(--radius)',
  			md: 'calc(var(--radius) - 2px)',
  			sm: 'calc(var(--radius) - 4px)'
  		},
  		width: {
  			'rail-icon': '88px',
  			'rail-labeled': '275px',
  			'primary-feed': '600px',
  			'right-sidebar': '420px'
  		},
  		height: {
  			'sticky-header': '53px'
  		},
  		fontFamily: {
  			chirp: [
  				'TwitterChirp',
  				'-apple-system',
  				'BlinkMacSystemFont',
  				'Segoe UI',
  				'Roboto',
  				'sans-serif'
  			]
  		}
  	}
  },
  plugins: [require("tailwindcss-animate")],
};
export default config;
