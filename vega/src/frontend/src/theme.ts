import { createTheme } from '@mui/material/styles'

// The palette of the mock-ups (docs/mockups/html/styles.css), so the built app
// looks like the screens the team agreed on.
export const colors = {
  plane: '#f6f7f9',
  surface: '#ffffff',
  ink: '#191919',
  ink2: '#555b65',
  ink3: '#868b94',
  hairline: '#e4e6ea',
  grid: '#ececec',
  accent: '#1b64be',
  accentWash: '#e8f1fc',
  series1: '#257de0',
  series2: '#f47230',
  good: '#0aac23',
  goodText: '#006c10',
  goodWash: '#e9f7ec',
  warning: '#fbb315',
  warningText: '#7a5200',
  warningWash: '#fff6e0',
  critical: '#dc3c3d',
  criticalText: '#a52a2b',
  criticalWash: '#fdecec',
  nav: '#12161c',
  // Heart-rate zones 1 to 5, light to dark.
  zones: ['#84b9f3', '#519ced', '#257de0', '#1b64be', '#0f4a96'],
} as const

export const theme = createTheme({
  palette: {
    primary: { main: colors.accent },
    secondary: { main: colors.series2 },
    success: { main: colors.good },
    warning: { main: colors.warning },
    error: { main: colors.critical },
    background: { default: colors.plane, paper: colors.surface },
    text: { primary: colors.ink, secondary: colors.ink2 },
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif',
    button: { textTransform: 'none', fontWeight: 600 },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiTextField: { defaultProps: { size: 'small' } },
    MuiChip: { styleOverrides: { root: { fontWeight: 500 } } },
  },
})
