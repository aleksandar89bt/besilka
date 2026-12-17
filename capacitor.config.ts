import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.pogodigozborot.app',
  appName: 'Бесилка',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;
