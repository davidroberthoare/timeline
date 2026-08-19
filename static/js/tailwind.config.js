tailwind.config = {
    darkMode: 'class',
    theme: {
        extend: {
            colors: {
                darkBg: 'rgb(var(--bg-rgb) / <alpha-value>)',
                darkPanel: 'rgb(var(--panel-rgb) / <alpha-value>)',
                darkPanelHeader: 'rgb(var(--panel-header-rgb) / <alpha-value>)',
                darkBorder: 'rgb(var(--border-rgb) / <alpha-value>)',
                accentBlue: 'rgb(var(--accent-blue-rgb) / <alpha-value>)',
                accentTeal: 'rgb(var(--accent-teal-rgb) / <alpha-value>)',
                accentOrange: 'rgb(var(--accent-orange-rgb) / <alpha-value>)',
                accentPurple: 'rgb(var(--accent-purple-rgb) / <alpha-value>)',
                accentRed: 'rgb(var(--accent-red-rgb) / <alpha-value>)',
                textPrimary: 'rgb(var(--text-primary-rgb) / <alpha-value>)',
                textMuted: 'rgb(var(--text-muted-rgb) / <alpha-value>)'
            }
        }
    }
}
