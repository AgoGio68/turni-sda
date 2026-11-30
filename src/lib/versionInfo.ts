export const APP_VERSION_LABEL = 'v1.1.1';

export interface ReleaseNote {
  version: string;
  date: string;
  items: string[];
}

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: 'v1.1.1',
    date: '30 Nov 2026',
    items: [
      'Miglioramento notifiche push pop-up (tag univoco per ogni avviso, renotify, vibrazione e visualizzazione banner anche ad app ridotta a icona).'
    ]
  },
  {
    version: 'v1.1.0',
    date: '30 Nov 2026',
    items: [
      'Rotazione squadre con cambio ufficiale il Venerdì sera alle 20:00.'
    ]
  }
];
