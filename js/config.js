window.FK = window.FK || {};

FK.SUPABASE_URL = 'https://geygdwovjihvbseetokx.supabase.co';
FK.SUPABASE_KEY = 'sb_publishable_OcjtWhAAvEihyh1NHva19Q_njFHWijp';

FK.sb = supabase.createClient(FK.SUPABASE_URL, FK.SUPABASE_KEY);

FK.ADMIN_PEER_ID = 'FK-ADMIN';
FK.ADMIN_EMAIL   = 'admin@fullk.app';

/* Реферальные пороги (число приглашённых → привилегия) */
FK.REF_TIERS = [
  { n: 1,  code: 'theme_basic',   label: 'Новые темы' },
  { n: 2,  code: 'theme_purple',  label: 'Фиолетовая тема' },
  { n: 3,  code: 'public_chat',   label: 'Общий чат' },
  { n: 5,  code: 'theme_blue',    label: 'Синяя тема' },
  { n: 8,  code: 'theme_sepia',   label: 'Тёплая тема' },
  { n: 10, code: 'theme_white',   label: 'Белая тема' },
  { n: 15, code: 'name_gold',     label: 'Золотое имя' },
  { n: 20, code: 'avatar_glow',   label: 'Мерцание аватара' },
  { n: 25, code: 'name_legend',   label: 'Легендарный градиент' }
];

/* Темы оформления */
FK.THEMES = ['dark', 'light', 'neon', 'sepia', 'emerald', 'ocean', 'ps'];
