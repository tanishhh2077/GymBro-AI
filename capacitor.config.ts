import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.gymbroai.app',
  appName: 'Sorma',
  webDir: 'dist',
  backgroundColor: '#05070d',
  // Capacitor's debug log prints what goes between the screens and iOS: Health records and a pasted AI key among it.
  loggingBehavior: 'none',
  plugins: {
    SystemBars: {
      insetsHandling: 'native',
      style: 'DARK',
      hidden: false,
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
