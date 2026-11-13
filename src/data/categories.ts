import type { Category } from '@/lib/catalog'

// Catalogue structure for the storefront. Copy and colours live here so a new
// category only needs one entry plus its icon mapping.
export const categories: Category[] = [
  {
    slug: 'surveillance',
    name: { en: 'Surveillance Systems', ar: 'أنظمة المراقبة' },
    subcategories: [
      { slug: 'wifi-cameras', name: { en: 'WiFi Cameras', ar: 'كاميرات واي فاي' } },
      { slug: 'cctv-ip-cameras', name: { en: 'CCTV and IP Cameras', ar: 'كاميرات CCTV وIP' } },
      { slug: 'nvrs-dvrs', name: { en: 'NVR and DVR', ar: 'NVR وDVR' } },
    ],
    tagline: { en: 'See every corner, day or night', ar: 'شوف كل زاوية، ليل ونهار' },
    summary: {
      en: 'WiFi cameras, CCTV and IP systems, plus NVR and DVR recorders with storage, installation and mobile viewing.',
      ar: 'كاميرات واي فاي وأنظمة CCTV وIP، ومسجلات NVR وDVR مع التخزين والتركيب والمتابعة من الموبايل.',
    },
    highlights: [
      { en: 'WiFi cameras', ar: 'كاميرات واي فاي' },
      { en: 'CCTV & IP cameras', ar: 'كاميرات CCTV وIP' },
      { en: 'NVR & DVR recorders', ar: 'مسجلات NVR وDVR' },
    ],
    accent: ['#1A00A8', '#6C4BFF'],
  },
  {
    slug: 'networks',
    name: { en: 'Networks', ar: 'الشبكات' },
    subcategories: [
      { slug: 'routers', name: { en: 'Routers', ar: 'راوترات' } },
      { slug: 'switches', name: { en: 'Switches', ar: 'سويتشات' } },
      { slug: 'access-points', name: { en: 'Access Points', ar: 'نقاط وصول' } },
      { slug: 'structured-cabling', name: { en: 'Structured Cabling', ar: 'تمديدات منظمة' } },
      { slug: 'rack-accessories', name: { en: 'Rack Accessories', ar: 'إكسسوارات رفوف' } },
    ],
    tagline: { en: 'A stable backbone for every connected device', ar: 'أساس ثابت لكل جهاز متصل' },
    summary: {
      en: 'Routers, switches, access points, structured cabling and rack accessories for offices, shops and homes.',
      ar: 'راوترات وسويتشات ونقاط وصول وتمديدات منظمة وإكسسوارات رفوف للمكاتب والمحلات والمنازل.',
    },
    highlights: [
      { en: 'Routers & access points', ar: 'راوترات ونقاط وصول' },
      { en: 'Managed switches', ar: 'سويتشات مُدارة' },
      { en: 'Structured cabling', ar: 'تمديدات منظمة' },
    ],
    accent: ['#0B5CD5', '#3EA0FF'],
  },
  {
    slug: 'intercoms',
    name: { en: 'Intercoms', ar: 'الإنتركم' },
    subcategories: [
      { slug: 'video-intercom', name: { en: 'Video Intercom', ar: 'إنتركم فيديو' } },
      { slug: 'audio-intercom', name: { en: 'Audio Intercom', ar: 'إنتركم صوت' } },
      { slug: 'multi-unit', name: { en: 'Multi-Unit Buildings', ar: 'مباني متعددة الوحدات' } },
    ],
    tagline: { en: 'Answer the door without leaving your desk', ar: 'رد على الباب من غير ما تسيب مكانك' },
    summary: {
      en: 'Audio and video intercom kits for apartments, villas, compounds and office entrances.',
      ar: 'أطقم إنتركم صوت وفيديو للشقق والفيلات والكومباوندات ومداخل المكاتب.',
    },
    highlights: [
      { en: 'Video intercom', ar: 'إنتركم فيديو' },
      { en: 'Audio intercom', ar: 'إنتركم صوت' },
      { en: 'Multi-unit buildings', ar: 'مباني متعددة الوحدات' },
    ],
    accent: ['#00897B', '#37C9B0'],
  },
  {
    slug: 'pos',
    name: { en: 'POS Devices', ar: 'أجهزة نقاط البيع' },
    subcategories: [
      { slug: 'touch-terminals', name: { en: 'Touch Terminals', ar: 'أجهزة بشاشة لمس' } },
      { slug: 'receipt-printers', name: { en: 'Receipt Printers', ar: 'طابعات فواتير' } },
      { slug: 'barcode-scanners', name: { en: 'Barcode Scanners', ar: 'ماسحات باركود' } },
      { slug: 'cash-drawers', name: { en: 'Cash Drawers', ar: 'أدراج نقدية' } },
    ],
    tagline: { en: 'Faster checkout, cleaner books', ar: 'كاشير أسرع وحسابات مرتبة' },
    summary: {
      en: 'Touch terminals, receipt printers, cash drawers and barcode scanners for retail, cafés and restaurants.',
      ar: 'أجهزة كاشير بشاشة لمس وطابعات فواتير وأدراج نقدية وماسحات باركود للتجزئة والكافيهات والمطاعم.',
    },
    highlights: [
      { en: 'Touch terminals', ar: 'أجهزة بشاشة لمس' },
      { en: 'Receipt printers', ar: 'طابعات فواتير' },
      { en: 'Barcode scanners', ar: 'ماسحات باركود' },
    ],
    accent: ['#C2410C', '#FB923C'],
  },
  {
    slug: 'attendance',
    name: { en: 'Time Attendance', ar: 'أجهزة الحضور والانصراف' },
    subcategories: [
      { slug: 'fingerprint', name: { en: 'Fingerprint', ar: 'بصمة' } },
      { slug: 'face', name: { en: 'Face Recognition', ar: 'التعرف على الوجه' } },
      { slug: 'card', name: { en: 'Card Terminals', ar: 'أجهزة كروت' } },
      { slug: 'pin', name: { en: 'PIN/Password', ar: 'رقم سري' } },
    ],
    tagline: { en: 'Accurate hours without the paperwork', ar: 'ساعات دقيقة بدون ورق' },
    summary: {
      en: 'Fingerprint, face and card terminals that export clean reports for HR and payroll.',
      ar: 'أجهزة بصمة ووجه وكروت بتصدر تقارير منظمة للموارد البشرية والمرتبات.',
    },
    highlights: [
      { en: 'Fingerprint terminals', ar: 'أجهزة بصمة' },
      { en: 'Face recognition', ar: 'التعرف على الوجه' },
      { en: 'Card terminals', ar: 'أجهزة كروت' },
    ],
    accent: ['#7C3AED', '#B794FF'],
  },
  {
    slug: 'access-control',
    name: { en: 'Access Control', ar: 'التحكم في الدخول' },
    subcategories: [
      { slug: 'card-readers', name: { en: 'Card and Face Readers', ar: 'قارئات كروت ووجه' } },
      { slug: 'electric-locks', name: { en: 'Electric Locks', ar: 'أقفال كهربائية' } },
      { slug: 'controllers', name: { en: 'Controllers', ar: 'كنترولرات' } },
      { slug: 'turnstiles', name: { en: 'Turnstiles and Barriers', ar: 'بوابات دوارة وحواجز' } },
    ],
    tagline: { en: 'The right people, at the right time', ar: 'الداخل الصح في الوقت الصالح' },
    summary: {
      en: 'Card and face readers, electric locks, controllers, turnstiles and barriers for doors, gates and parking.',
      ar: 'قارئات كروت ووجه وأقفال كهربائية وكنترولرات وبوابات دوارة وحواجز للأبواب والبوابات والجراجات.',
    },
    highlights: [
      { en: 'Card & face readers', ar: 'قارئات كروت ووجه' },
      { en: 'Electric locks', ar: 'أقفال كهربائية' },
      { en: 'Turnstiles & barriers', ar: 'بوابات دوارة وحواجز' },
    ],
    accent: ['#B91C1C', '#F87171'],
  },
  {
    slug: 'sound',
    name: { en: 'Sound Systems', ar: 'أنظمة الصوت' },
    subcategories: [
      { slug: 'ceiling-wall-speakers', name: { en: 'Ceiling & Wall Speakers', ar: 'سماعات سقف وحوائط' } },
      { slug: 'amplifiers-mixers', name: { en: 'Amplifiers & Mixers', ar: 'مكبرات وميكسرات' } },
      { slug: 'paging-systems', name: { en: 'Paging Systems', ar: 'أنظمة نداء' } },
    ],
    tagline: { en: 'Clear announcements, even coverage', ar: 'إعلانات واضحة وتغطية متوازنة' },
    summary: {
      en: 'Speakers, amplifiers, mixers and paging systems for halls, schools, shops and places of worship.',
      ar: 'سماعات ومكبرات وميكسرات وأنظمة نداء للقاعات والمدارس والمحلات ودور العبادة.',
    },
    highlights: [
      { en: 'Ceiling & wall speakers', ar: 'سماعات سقف وحوائط' },
      { en: 'Amplifiers & mixers', ar: 'مكبرات وميكسرات' },
      { en: 'Paging systems', ar: 'أنظمة نداء' },
    ],
    accent: ['#0F766E', '#2DD4BF'],
  },
  {
    slug: 'communication',
    name: { en: 'Communication Systems', ar: 'أنظمة الاتصال' },
    subcategories: [
      { slug: 'two-way-radios', name: { en: 'Two-Way Radios', ar: 'أجهزة لاسلكي' } },
      { slug: 'pbx-extensions', name: { en: 'PBX & Extensions', ar: 'سنترال وتحويلات' } },
      { slug: 'headsets', name: { en: 'Headsets', ar: 'سماعات رأس' } },
    ],
    tagline: { en: 'Keep the team talking', ar: 'خلي الفريق على تواصل' },
    summary: {
      en: 'Two-way radios, PBX systems, headsets and call handling for sites, warehouses and front desks.',
      ar: 'أجهزة لاسلكي ومراكز تليفونات وسماعات وإدارة مكالمات للمواقع والمخازن والاستقبال.',
    },
    highlights: [
      { en: 'Two-way radios', ar: 'أجهزة لاسلكي' },
      { en: 'PBX & extensions', ar: 'سنترال وتحويلات' },
      { en: 'Headsets', ar: 'سماعات رأس' },
    ],
    accent: ['#1D4ED8', '#60A5FA'],
  },
  {
    slug: 'ups',
    name: { en: 'UPS Units', ar: 'وحدات UPS' },
    subcategories: [
      { slug: 'line-interactive', name: { en: 'Line-Interactive UPS', ar: 'UPS تفاعلية' } },
      { slug: 'online-ups', name: { en: 'Online UPS', ar: 'UPS أونلاين' } },
      { slug: 'replacement-batteries', name: { en: 'Replacement Batteries', ar: 'بطاريات بديلة' } },
    ],
    tagline: { en: 'Ride out the outage and keep working', ar: 'عدّي انقطاع الكهرباء وكمّل شغل' },
    summary: {
      en: 'Line-interactive and online UPS units with batteries sized to your load and the runtime you need.',
      ar: 'وحدات UPS تفاعلية وأونلاين مع بطاريات محسوبة على الحمل ومدة التشغيل المطلوبة.',
    },
    highlights: [
      { en: 'Line-interactive UPS', ar: 'UPS تفاعلي' },
      { en: 'Online UPS', ar: 'UPS أونلاين' },
      { en: 'Replacement batteries', ar: 'بطاريات بديلة' },
    ],
    accent: ['#A16207', '#FACC15'],
  },
  {
    slug: 'accessories',
    name: { en: 'Accessories', ar: 'الإكسسوارات' },
    subcategories: [
      { slug: 'power-supplies', name: { en: 'Power Supplies', ar: 'وحدات تغذية' } },
      { slug: 'mounts-brackets', name: { en: 'Mounts & Brackets', ar: 'حوامل وتثبيت' } },
      { slug: 'cables-connectors', name: { en: 'Cables & Connectors', ar: 'كابلات وموصلات' } },
    ],
    tagline: { en: 'The small parts that finish the job', ar: 'القطع الصغيرة اللي بتكمّل الشغل' },
    summary: {
      en: 'Power supplies, mounts, connectors, cables and adapters so an installation looks and lasts like it should.',
      ar: 'وحدات تغذية وحوامل وموصلات وكابلات ومحولات تخلي التركيب شكله حلو ويعيش.',
    },
    highlights: [
      { en: 'Power supplies', ar: 'وحدات تغذية' },
      { en: 'Mounts & brackets', ar: 'حوامل وتثبيت' },
      { en: 'Cables & connectors', ar: 'كابلات وموصلات' },
    ],
    accent: ['#334155', '#94A3B8'],
  },
]
