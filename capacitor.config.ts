import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.gymbroai.app',
  appName: 'Sorma',
  webDir: 'dist',
  backgroundColor: '#05070d',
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
