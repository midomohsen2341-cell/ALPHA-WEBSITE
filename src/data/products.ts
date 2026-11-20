import type { Product } from '@/lib/catalog'

// Placeholder seed catalogue. Prices are indicative and shown as such in the UI.
// Each product has sample images pointing to /public/products/{slug}/{num}.jpg.
// Real images will be added manually by the project owner.
const catalogProducts: Product[] = [
  {
    slug: 'wifi-dome-camera-4mp',
    // No photos in public/products/wifi-dome-camera-4mp/ yet — hidden until they arrive.
    status: 'draft',
    category: 'surveillance',
    subcategory: 'wifi-cameras',
    brand: 'ezviz',
    name: { en: 'WiFi Dome Camera 4MP', ar: 'كاميرا واي فاي داخلية 4 ميجابكسل' },
    summary: {
      en: 'Indoor dome camera with two-way audio and motion alerts on your phone.',
      ar: 'كاميرا داخلية بصوت ثنائي الاتجاه وتنبيهات حركة على الموبايل.',
    },
    specs: [
      { en: '4MP, 2.8mm lens', ar: '4 ميجابكسل، عدسة 2.8 مم' },
      { en: 'IR night vision', ar: 'رؤية ليلية بالأشعة' },
      { en: 'MicroSD up to 256GB', ar: 'بطاقة حتى 256 جيجا' },
    ],
    price: 1850,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: [],
  },
  {
    slug: 'ip-bullet-camera-8mp',
    category: 'surveillance',
    subcategory: 'cctv-ip-cameras',
    brand: 'hikvision',
    name: { en: 'IP Bullet Camera 8MP', ar: 'كاميرا IP خارجية 8 ميجابكسل' },
    summary: {
      en: 'Weatherproof outdoor camera with PoE power and person detection.',
      ar: 'كاميرا خارجية مقاومة للجو بتغذية PoE وتمييز للأشخاص.',
    },
    specs: [
      { en: '8MP, 4mm lens', ar: '8 ميجابكسل، عدسة 4 مم' },
      { en: 'IP67 housing', ar: 'هيكل مقاوم IP67' },
      { en: 'PoE powered', ar: 'تغذية PoE' },
    ],
    price: 3200,
    discount: 0,
    isNew: true,
    isFeatured: true,
    images: ['/public/products/ip-bullet-camera-8mp/1.webp'],
  },
  {
    slug: 'nvr-8-channel-2tb',
    category: 'surveillance',
    subcategory: 'nvrs-dvrs',
    brand: 'zkteco',
    name: { en: '8-Channel NVR with 2TB', ar: 'مسجل NVR ثماني القنوات بسعة 2 تيرا' },
    summary: {
      en: 'Recorder for eight IP cameras with a pre-installed surveillance drive.',
      ar: 'مسجل لثماني كاميرات IP مع هارد ديسك مراقبة مثبت مسبقاً.',
    },
    specs: [
      { en: '8 PoE ports', ar: '8 منافذ PoE' },
      { en: '2TB surveillance drive', ar: 'هارد 2 تيرا للمراقبة' },
      { en: 'Mobile & desktop apps', ar: 'تطبيقات موبايل وكمبيوتر' },
    ],
    price: 6750,
    discount: 0,
    isNew: false,
    isFeatured: true,
    images: ['/public/products/nvr-8-channel-2tb/1.jpg'],
  },
  {
    slug: 'gigabit-switch-24-port',
    category: 'networks',
    subcategory: 'switches',
    brand: 'tp-link',
    name: { en: '24-Port Gigabit Switch', ar: 'سويتش جيجابت 24 منفذ' },
    summary: {
      en: 'Rack-mount switch for offices that run cameras, phones and workstations.',
      ar: 'سويتش للرفوف للمكاتب اللي فيها كاميرات وتليفونات وأجهزة عمل.',
    },
    specs: [
      { en: '24 × 1GbE ports', ar: '24 منفذ جيجابت' },
      { en: '2 × SFP uplinks', ar: 'منفذا SFP' },
      { en: 'Fanless option', ar: 'نسخة بدون مروحة' },
    ],
    price: 4400,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: ['/public/products/gigabit-switch-24-port/1.jpg'],
  },
  {
    slug: 'ceiling-access-point',
    category: 'networks',
    subcategory: 'access-points',
    brand: 'tp-link',
    name: { en: 'Dual-Band Ceiling Access Point', ar: 'نقطة وصول سقفية ثنائية النطاق' },
    summary: {
      en: 'WiFi 6 access point that covers a floor without dead spots.',
      ar: 'نقطة وصول WiFi 6 تغطي دور كامل بدون مناطق ميتة.',
    },
    specs: [
      { en: 'WiFi 6, dual band', ar: 'WiFi 6 ثنائي النطاق' },
      { en: 'PoE powered', ar: 'تغذية PoE' },
      { en: 'Central management', ar: 'إدارة مركزية' },
    ],
    price: 1950,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: ['/public/products/ceiling-access-point/1.jpg'],
  },
  {
    slug: 'video-intercom-7-inch',
    category: 'intercoms',
    subcategory: 'video-intercom',
    brand: 'commax',
    name: { en: '7-Inch Video Intercom Kit', ar: 'طقم إنتركم فيديو 7 بوصة' },
    summary: {
      en: 'Two-unit kit with a colour screen, night vision and door release.',
      ar: 'طقم بوحدتين بشاشة ملونة ورؤية ليلية وفتح للباب.',
    },
    specs: [
      { en: '7-inch colour screen', ar: 'شاشة 7 بوصة ملونة' },
      { en: 'Night vision camera', ar: 'كاميرا برؤية ليلية' },
      { en: 'Electric lock output', ar: 'خرج لقفل كهربائي' },
    ],
    price: 5600,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: ['/public/products/video-intercom-7-inch/1.jpg'],
  },
  {
    slug: 'touch-pos-terminal-15',
    category: 'pos',
    subcategory: 'touch-terminals',
    brand: 'xprinter',
    name: { en: '15-Inch Touch POS Terminal', ar: 'جهاز كاشير بشاشة لمس 15 بوصة' },
    summary: {
      en: 'All-in-one terminal with a receipt printer and cash drawer support.',
      ar: 'جهاز متكامل بيدعم طابعة فواتير ودرج نقدية.',
    },
    specs: [
      { en: '15-inch capacitive touch', ar: 'شاشة لمس 15 بوصة' },
      { en: 'Intel-class processor', ar: 'معالج من فئة Intel' },
      { en: 'Windows or Android', ar: 'ويندوز أو أندرويد' },
    ],
    price: 12900,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: ['/public/products/touch-pos-terminal-15/1.jpg', '/public/products/touch-pos-terminal-15/2.jpg', '/public/products/touch-pos-terminal-15/3.jpg'],
  },
  {
    slug: 'face-attendance-terminal',
    category: 'attendance',
    subcategory: 'face',
    brand: 'zkteco',
    name: { en: 'Face Recognition Attendance Terminal', ar: 'جهاز حضور بالتعرف على الوجه' },
    summary: {
      en: 'Touchless clock-in that exports monthly reports for payroll.',
      ar: 'تسجيل حضور بدون تلامس مع تصدير تقارير شهرية للمرتبات.',
    },
    specs: [
      { en: 'Face + card + PIN', ar: 'وجه وكارت ورقم سري' },
      { en: '3,000 face capacity', ar: 'سعة 3000 وجه' },
      { en: 'Excel & PDF export', ar: 'تصدير Excel وPDF' },
    ],
    price: 4150,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: ['/public/products/face-attendance-terminal/1.jpg', '/public/products/face-attendance-terminal/2.jpg', '/public/products/face-attendance-terminal/3.jpg'],
  },
  {
    slug: 'rfid-door-access-kit',
    // No photos in public/products/rfid-door-access-kit/ yet — hidden until they arrive.
    status: 'draft',
    category: 'access-control',
    subcategory: 'card-readers',
    brand: 'datalogic',
    name: { en: 'RFID Door Access Kit', ar: 'طقم تحكم دخول بكروت RFID' },
    summary: {
      en: 'Reader, controller, electric lock and exit button for one door.',
      ar: 'قارئ وكنترولر وقفل كهربائي وزر خروج لباب واحد.',
    },
    specs: [
      { en: '1,000 card capacity', ar: 'سعة 1000 كارت' },
      { en: 'Fail-safe lock', ar: 'قفل آمن عند الانقطاع' },
      { en: 'Exit button included', ar: 'زر خروج ضمن الطقم' },
    ],
    price: 3850,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: [],
  },
  {
    slug: 'paging-amplifier-60w',
    category: 'sound',
    subcategory: 'amplifiers-mixers',
    brand: 'cyber',
    name: { en: '60W Paging Amplifier', ar: 'مكبر نداء 60 واط' },
    summary: {
      en: 'Rack amplifier with microphone priority for shops and small halls.',
      ar: 'مكبر للرفوف بأولوية للميكروفون للمحلات والقاعات الصغيرة.',
    },
    specs: [
      { en: '60W RMS output', ar: 'قدرة 60 واط' },
      { en: '4 zone outputs', ar: '4 مخارج مناطق' },
      { en: 'Mic priority input', ar: 'مدخل ميكروفون بأولوية' },
    ],
    price: 2700,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: ['/public/products/paging-amplifier-60w/1.jpg', '/public/products/paging-amplifier-60w/2.jpg'],
  },
  {
    slug: 'ups-1500va',
    category: 'ups',
    subcategory: 'line-interactive',
    brand: 'rongta',
    name: { en: '1500VA Line-Interactive UPS', ar: 'وحدة UPS تفاعلية 1500 فولت أمبير' },
    summary: {
      en: 'Keeps a router, NVR and a few workstations alive through short outages.',
      ar: 'بيحافظ على الراوتر والمسجل وشوية أجهزة عمل أثناء الانقطاعات القصيرة.',
    },
    specs: [
      { en: '1500VA / 900W', ar: '1500 فولت أمبير / 900 واط' },
      { en: 'LCD status display', ar: 'شاشة حالة LCD' },
      { en: 'Surge protection', ar: 'حماية من التذبذب' },
    ],
    price: 5300,
    discount: 0,
    isNew: false,
    isFeatured: true,
    images: ['/public/products/ups-1500va/1.jpg'],
  },
  {
    slug: 'cat6-cable-box-305m',
    category: 'accessories',
    subcategory: 'cables-connectors',
    brand: 'syble',
    name: { en: 'CAT6 Cable Box 305m', ar: 'بكرة كابل CAT6 بطول 305 متر' },
    summary: {
      en: 'Solid copper cable for camera and network runs, sold by the box.',
      ar: 'كابل نحاس صلب لتمديدات الكاميرات والشبكات، بيتباع بالبكرة.',
    },
    specs: [
      { en: '305m box', ar: 'بكرة 305 متر' },
      { en: '23AWG solid copper', ar: 'نحاس صلب 23AWG' },
      { en: 'Indoor rated', ar: 'مناسب للتركيب الداخلي' },
    ],
    price: 2250,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: ['/public/products/cat6-cable-box-305m/1.jpg'],
  },
  {
    slug: 'ups-6kva-online',
    category: 'ups',
    subcategory: 'online-ups',
    brand: 'tp-link',
    name: { en: '6kVA Online UPS', ar: 'وحدة UPS أونلاين 6 كيلو فولت أمبير' },
    summary: {
      en: 'Online double-conversion UPS for servers and main workstations.',
      ar: 'UPS تحول مزدوج الأونلاين للخوادم وأجهزة العمل الرئيسية.',
    },
    specs: [
      { en: '6kVA / 6kW', ar: '6 كيلو فولت أمبير / 6 كيلو واط' },
      { en: 'Runtime 20 min at full load', ar: 'أ runtime 20 دقيقة على الحمل الكامل' },
      { en: 'Automatic voltage regulation', ar: 'تنظيم الجهد التلقائي' },
    ],
    price: 12800,
    discount: 15,
    isNew: true,
    isFeatured: false,
    images: ['/public/products/ups-6kva-online/1.jpg'],
  },
  {
    slug: 'wireless-router-wifi6',
    category: 'networks',
    subcategory: 'routers',
    brand: 'tp-link',
    name: { en: 'WiFi 6 Wireless Router', ar: 'موجه لاسلكي WiFi 6' },
    summary: {
      en: 'High-speed router for homes and small offices with parental controls.',
      ar: 'موجه عالي السرعة للمنازل والمكاتب الصغيرة بأبواق أبوية.',
    },
    specs: [
      { en: 'WiFi 6, up to 3Gbps', ar: 'WiFi 6 حتى 3 جيجابت' },
      { en: '4× GE LAN ports', ar: '4 منافذ GE LAN' },
      { en: 'Beamforming', ar: 'تشكيل الشعاع' },
    ],
    price: 890,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: ['/public/products/wireless-router-wifi6/1.jpg'],
  },
  {
    slug: 'two-way-radio-8ch',
    // No photos in public/products/two-way-radio-8ch/ yet — hidden until they arrive.
    status: 'draft',
    category: 'communication',
    subcategory: 'two-way-radios',
    brand: 'cyber',
    name: { en: '8-Channel Two-Way Radio', ar: 'لاسلكي قنوات 8' },
    summary: {
      en: 'Professional two-way radios for sites, warehouses and front desks.',
      ar: 'راديوين لاسلكي احترافي للمواقع والمخازن والاستقبال.',
    },
    specs: [
      { en: '8 channels, 5W output', ar: '8 قنوات، طاقة 5 واط' },
      { en: 'VOX function', ar: 'وظيفة VOX' },
      { en: 'Rechargeable battery', ar: 'بطارية قابلة لإعادة الشحن' },
    ],
    price: 650,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: [],
  },
  {
    slug: 'pbx-extension-module',
    category: 'communication',
    subcategory: 'pbx-extensions',
    brand: 'hikvision',
    name: { en: 'PBX Extension Module', ar: 'وحدة تمديدات سنترال' },
    summary: {
      en: 'Adds 8 extra extensions to an existing PBX system.',
      ar: 'وحدة تضيف 8 تمديدات إضافية لنظام سنترال موجود.',
    },
    specs: [
      { en: '8 additional extensions', ar: '8 تمديدات إضافية' },
      { en: 'Compatibility with Hikvision PBX', ar: 'توافق مع أنظمة Hikvision PBX' },
      { en: 'Web configuration', ar: 'إعدادات عبر الويب' },
    ],
    price: 420,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: ['/public/products/pbx-extension-module/1.jpg', '/public/products/pbx-extension-module/2.jpg'],
  },
  {
    slug: 'ceiling-speaker-pair',
    category: 'sound',
    subcategory: 'ceiling-wall-speakers',
    brand: 'ezviz',
    name: { en: 'Ceiling Speaker Pair', ar: 'زوج سماعات سقف' },
    summary: {
      en: 'Pair of ceiling-mounted speakers for clear announcements.',
      ar: 'زوج سماعات سقف معلقة لإعلانات واضحة.',
    },
    specs: [
      { en: '100W handling', ar: 'قدرة 100 واط' },
      { en: '8Ω impedance', ar: 'إ impedance 8 أوم' },
      { en: 'Mounting bracket included', ar: 'ب تركيب شاملة' },
    ],
    price: 850,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: ['/public/products/ceiling-speaker-pair/1.jpg', '/public/products/ceiling-speaker-pair/2.jpg', '/public/products/ceiling-speaker-pair/3.jpg'],
  },
  {
    slug: 'access-control-reader',
    category: 'access-control',
    subcategory: 'card-readers',
    brand: 'zkteco',
    name: { en: 'Face Recognition Access Reader', ar: 'قارئ تحكم دخول بالتعرف على الوجه' },
    summary: {
      en: 'Standalone reader with 1:1 verification and door relay output.',
      ar: 'قارئ مستقل للتحقق 1:1 وإخراج relais الباب.',
    },
    specs: [
      { en: 'Face capacity 500', ar: 'سعة وجوه 500' },
      { en: 'Fast 0.2s recognition', ar: 'تعرف أسرع 0.2 ثانية' },
      { en: 'Wiegand output', ar: 'إخراج Wiegand' },
    ],
    price: 1450,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: ['/public/products/access-control-reader/1.jpg', '/public/products/access-control-reader/2.jpg'],
  },
  {
    slug: 'electric-lock-magnetic',
    // No photos in public/products/electric-lock-magnetic/ yet — hidden until they arrive.
    status: 'draft',
    category: 'access-control',
    subcategory: 'electric-locks',
    brand: 'datalogic',
    name: { en: 'Maglock 12V 500kg', ar: 'قفل مغناطيسي 12 فولت 500 كغ' },
    summary: {
      en: 'Fail-safe magnetic lock for doors and gates.',
      ar: 'قفل مغناطيسي آمن للفشل للأبواب والجراجات.',
    },
    specs: [
      { en: '12V / 500kg holding force', ar: '12 فولت / قوة شد 500 كغ' },
      { en: 'Fail-safe design', ar: 'تصميم آمن عند الانقطاع' },
      { en: 'Surface mount', ar: 'ثبيت سطحي' },
    ],
    price: 1100,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: [],
  },
  {
    slug: 'time-card-pack-50',
    category: 'attendance',
    subcategory: 'card',
    brand: 'xprinter',
    name: { en: 'Time Card Pack (50 cards)', ar: 'باقة بطاقات وقت (50 بطاقة)' },
    summary: {
      en: 'Pre-printed time cards for manual clock-in tracking.',
      ar: 'بطاقات وقت مطبوعة مسبقاً لتسجيل الحضور يدوياً.',
    },
    specs: [
      { en: '50 pre-printed cards', ar: '50 بطاقة مطبوعة مسبقاً' },
      { en: 'A5 size', ar: 'مقاس A5' },
      { en: 'Date and time fields', ar: 'حقول التاريخ والوقت' },
    ],
    price: 350,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: ['/public/products/time-card-pack-50/1.jpg'],
  },
  {
    slug: 'power-supply-24v-5a',
    category: 'accessories',
    subcategory: 'power-supplies',
    brand: 'syble',
    name: { en: '24V 5A Power Supply', ar: 'وحدة تغذية 24V 5A' },
    summary: {
      en: 'Stabilized power supply for CCTV cameras and access control.',
      ar: 'وحدة تغذية مستقرة للكاميرات وأجهزة التحكم في الدخول.',
    },
    specs: [
      { en: '24V 5A output', ar: 'خرج 24V 5A' },
      { en: 'Overload protection', ar: 'حماية من التحميل الزائد' },
      { en: '2.1mm barrel connector', ar: 'اتصال بارrel 2.1مم' },
    ],
    price: 280,
    discount: 0,
    isNew: false,
    isFeatured: false,
    images: ['/public/products/power-supply-24v-5a/1.jpg'],
  },
  // Phase 1.8 sample products (placeholder data to keep subcategory sections populated)
  {
    slug: 'thermal-receipt-printer-80mm',
    category: 'pos',
    subcategory: 'receipt-printers',
    brand: 'xprinter',
    name: { en: '80mm Thermal Receipt Printer (Sample)', ar: 'طابعة فواتير حرارية 80مم (عينة)' },
    summary: {
      en: 'Fast thermal receipt printer for retail counters and cafés. Sample catalogue entry.',
      ar: 'طابعة فواتير حرارية سريعة للكاشير والكافيهات. منتج عينة في الكتالوج.',
    },
    specs: [
      { en: '80mm paper width', ar: 'عرض ورق 80مم' },
      { en: 'USB + LAN options', ar: 'خيارات USB + LAN' },
      { en: 'Auto cutter', ar: 'قاطع تلقائي' },
    ],
    price: 2450,
    discount: 0,
    isNew: false,
    isFeatured: false,
    isSample: true,
    images: ['/public/products/thermal-receipt-printer-80mm/1.jpg', '/public/products/thermal-receipt-printer-80mm/2.jpg', '/public/products/thermal-receipt-printer-80mm/3.jpg'],
  },
  {
    slug: 'handheld-barcode-scanner-2d',
    category: 'pos',
    subcategory: 'barcode-scanners',
    brand: 'datalogic',
    name: { en: '2D Handheld Barcode Scanner (Sample)', ar: 'ماسح باركود يدوي ثنائي الأبعاد (عينة)' },
    summary: {
      en: 'Handheld 1D/2D scanner for checkout and inventory. Sample catalogue entry.',
      ar: 'ماسح يدوي 1D/2D للكاشير والمخزون. منتج عينة في الكتالوج.',
    },
    specs: [
      { en: '1D/2D decoding', ar: 'قراءة 1D/2D' },
      { en: 'USB plug-and-play', ar: 'USB تشغيل مباشر' },
      { en: 'Drop resistant housing', ar: 'هيكل مقاوم للسقوط' },
    ],
    price: 1850,
    discount: 0,
    isNew: false,
    isFeatured: false,
    isSample: true,
    images: ['/public/products/handheld-barcode-scanner-2d/1.jpg', '/public/products/handheld-barcode-scanner-2d/2.jpg', '/public/products/handheld-barcode-scanner-2d/3.jpg'],
  },
  {
    slug: 'cash-drawer-heavy-duty',
    category: 'pos',
    subcategory: 'cash-drawers',
    brand: 'rongta',
    name: { en: 'Heavy-Duty Cash Drawer (Sample)', ar: 'درج نقدية متين (عينة)' },
    summary: {
      en: 'Steel cash drawer with bill/coin compartments and printer trigger. Sample catalogue entry.',
      ar: 'درج نقدية صلب بأقسام أوراق وعملات ومخرج للطابعة. منتج عينة في الكتالوج.',
    },
    specs: [
      { en: '5 bill / 8 coin compartments', ar: '5 أقسام أوراق / 8 عملات' },
      { en: 'RJ11 printer trigger', ar: 'تشغيل RJ11 من الطابعة' },
      { en: 'Key lock', ar: 'قفل بمفتاح' },
    ],
    price: 1650,
    discount: 0,
    isNew: false,
    isFeatured: false,
    isSample: true,
    images: ['/public/products/cash-drawer-heavy-duty/1.jpg', '/public/products/cash-drawer-heavy-duty/2.jpg'],
  },
  {
    slug: 'fingerprint-attendance-terminal',
    category: 'attendance',
    subcategory: 'fingerprint',
    brand: 'zkteco',
    name: { en: 'Fingerprint Attendance Terminal (Sample)', ar: 'جهاز حضور وانصراف بالبصمة (عينة)' },
    summary: {
      en: 'Fingerprint time attendance terminal with basic reporting. Sample catalogue entry.',
      ar: 'جهاز حضور وانصراف بالبصمة مع تقارير أساسية. منتج عينة في الكتالوج.',
    },
    specs: [
      { en: 'Fingerprint verification', ar: 'تحقق بالبصمة' },
      { en: 'USB data export', ar: 'تصدير بيانات USB' },
      { en: 'LCD display', ar: 'شاشة LCD' },
    ],
    price: 2200,
    discount: 0,
    isNew: false,
    isFeatured: false,
    isSample: true,
    images: ['/public/products/fingerprint-attendance-terminal/1.jpg'],
  },
]

/**
 * Storefront catalogue. Entries flagged `status: 'draft'` stay in this file so
 * they are easy to finish later, but they are never exported — so the product
 * pages, category counts, search index, featured picks and sitemap all skip them.
 */
export const products: Product[] = catalogProducts.filter((product) => product.status !== 'draft')

/**
 * Slugs that must stay hidden even when the database serves them: the catalogue
 * on the live site comes from Supabase, so the data layer consults this list too.
 */
export const draftProductSlugs: ReadonlySet<string> = new Set(
  catalogProducts.filter((product) => product.status === 'draft').map((product) => product.slug),
)

/**
 * Entries that stay in this file and stay published in Supabase, but must not
 * appear on the storefront yet — the placeholder "(Sample)" rows.
 *
 * This is the code-only switch: no row is deleted or unpublished, and the data
 * layer's visibility guard consults this list for every surface (listings,
 * category counts, related products, featured rows, search index, wishlist and
 * sitemap), while the product pages answer 404. Remove a slug to publish it.
 *
 * `SHOW_SAMPLE_PRODUCTS=1` restores them on a development/staging machine only;
 * production ignores the flag and always hides this list.
 */
export const heldBackProductSlugs: ReadonlySet<string> = new Set([
  'thermal-receipt-printer-80mm',
  'handheld-barcode-scanner-2d',
  'cash-drawer-heavy-duty',
  'fingerprint-attendance-terminal',
])

/** All products inside one category. */
export function productsByCategory(slug: string): Product[] {
  return products.filter((product) => product.category === slug)
}

/** All products inside one subcategory. */
export function productsBySubcategory(slug: string): Product[] {
  return products.filter((product) => product.subcategory === slug)
}

/** All products from one brand. */
export function productsByBrand(slug: string): Product[] {
  return products.filter((product) => product.brand === slug)
}