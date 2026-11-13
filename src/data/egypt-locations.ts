/**
 * Egyptian governorates and representative cities for checkout.
 * Shipping rates are resolved from `shipping_rates` (governorate-level, optional city).
 * Keep names in English keys for DB matching; labels are bilingual for UI.
 */
export type Gov = { id: string; name: { en: string; ar: string }; cities: { id: string; name: { en: string; ar: string } }[] }

export const EGYPT_GOVERNORATES: Gov[] = [
  { id: 'Cairo', name: { en: 'Cairo', ar: 'القاهرة' }, cities: [{ id: 'Nasr City', name: { en: 'Nasr City', ar: 'مدينة نصر' } }, { id: 'Heliopolis', name: { en: 'Heliopolis', ar: 'مصر الجديدة' } }, { id: 'Maadi', name: { en: 'Maadi', ar: 'المعادي' } }, { id: 'New Cairo', name: { en: 'New Cairo', ar: 'القاهرة الجديدة' } }, { id: 'Downtown', name: { en: 'Downtown', ar: 'وسط البلد' } }, { id: 'Shubra', name: { en: 'Shubra', ar: 'شبرا' } }] },
  { id: 'Giza', name: { en: 'Giza', ar: 'الجيزة' }, cities: [{ id: 'Dokki', name: { en: 'Dokki', ar: 'الدقي' } }, { id: 'Mohandessin', name: { en: 'Mohandessin', ar: 'المهندسين' } }, { id: '6th of October', name: { en: '6th of October', ar: 'السادس من أكتوبر' } }, { id: 'Sheikh Zayed', name: { en: 'Sheikh Zayed', ar: 'الشيخ زايد' } }, { id: 'Haram', name: { en: 'Haram', ar: 'الهرم' } }, { id: 'Faisal', name: { en: 'Faisal', ar: 'فيصل' } }] },
  { id: 'Alexandria', name: { en: 'Alexandria', ar: 'الإسكندرية' }, cities: [{ id: 'Smouha', name: { en: 'Smouha', ar: 'سموحة' } }, { id: 'Miami', name: { en: 'Miami', ar: 'ميامي' } }, { id: 'Stanley', name: { en: 'Stanley', ar: 'ستانلي' } }, { id: 'Agami', name: { en: 'Agami', ar: 'العجمي' } }, { id: 'Montaza', name: { en: 'Montaza', ar: 'المنتزه' } }] },
  { id: 'Qalyubia', name: { en: 'Qalyubia', ar: 'القليوبية' }, cities: [{ id: 'Banha', name: { en: 'Banha', ar: 'بنها' } }, { id: 'Shubra El Kheima', name: { en: 'Shubra El Kheima', ar: 'شبرا الخيمة' } }, { id: 'Obour', name: { en: 'Obour', ar: 'العبور' } }] },
  { id: 'Dakahlia', name: { en: 'Dakahlia', ar: 'الدقهلية' }, cities: [{ id: 'Mansoura', name: { en: 'Mansoura', ar: 'المنصورة' } }, { id: 'Mit Ghamr', name: { en: 'Mit Ghamr', ar: 'ميت غمر' } }] },
  { id: 'Sharqia', name: { en: 'Sharqia', ar: 'الشرقية' }, cities: [{ id: 'Zagazig', name: { en: 'Zagazig', ar: 'الزقازيق' } }, { id: '10th of Ramadan', name: { en: '10th of Ramadan', ar: 'العاشر من رمضان' } }] },
  { id: 'Gharbia', name: { en: 'Gharbia', ar: 'الغربية' }, cities: [{ id: 'Tanta', name: { en: 'Tanta', ar: 'طنطا' } }, { id: 'Mahalla', name: { en: 'Mahalla', ar: 'المحلة الكبرى' } }] },
  { id: 'Monufia', name: { en: 'Monufia', ar: 'المنوفية' }, cities: [{ id: 'Shebin El Kom', name: { en: 'Shebin El Kom', ar: 'شبين الكوم' } }, { id: 'Sadat City', name: { en: 'Sadat City', ar: 'مدينة السادات' } }] },
  { id: 'Beheira', name: { en: 'Beheira', ar: 'البحيرة' }, cities: [{ id: 'Damanhur', name: { en: 'Damanhur', ar: 'دمنهور' } }, { id: 'Kafr El Dawwar', name: { en: 'Kafr El Dawwar', ar: 'كفر الدوار' } }] },
  { id: 'Kafr El Sheikh', name: { en: 'Kafr El Sheikh', ar: 'كفر الشيخ' }, cities: [{ id: 'Kafr El Sheikh City', name: { en: 'Kafr El Sheikh', ar: 'كفر الشيخ' } }] },
  { id: 'Damietta', name: { en: 'Damietta', ar: 'دمياط' }, cities: [{ id: 'Damietta City', name: { en: 'Damietta', ar: 'دمياط' } }, { id: 'New Damietta', name: { en: 'New Damietta', ar: 'دمياط الجديدة' } }] },
  { id: 'Port Said', name: { en: 'Port Said', ar: 'بورسعيد' }, cities: [{ id: 'Port Said City', name: { en: 'Port Said', ar: 'بورسعيد' } }] },
  { id: 'Ismailia', name: { en: 'Ismailia', ar: 'الإسماعيلية' }, cities: [{ id: 'Ismailia City', name: { en: 'Ismailia', ar: 'الإسماعيلية' } }] },
  { id: 'Suez', name: { en: 'Suez', ar: 'السويس' }, cities: [{ id: 'Suez City', name: { en: 'Suez', ar: 'السويس' } }] },
  { id: 'Faiyum', name: { en: 'Faiyum', ar: 'الفيوم' }, cities: [{ id: 'Faiyum City', name: { en: 'Faiyum', ar: 'الفيوم' } }] },
  { id: 'Beni Suef', name: { en: 'Beni Suef', ar: 'بني سويف' }, cities: [{ id: 'Beni Suef City', name: { en: 'Beni Suef', ar: 'بني سويف' } }] },
  { id: 'Minya', name: { en: 'Minya', ar: 'المنيا' }, cities: [{ id: 'Minya City', name: { en: 'Minya', ar: 'المنيا' } }] },
  { id: 'Asyut', name: { en: 'Asyut', ar: 'أسيوط' }, cities: [{ id: 'Asyut City', name: { en: 'Asyut', ar: 'أسيوط' } }] },
  { id: 'Sohag', name: { en: 'Sohag', ar: 'سوهاج' }, cities: [{ id: 'Sohag City', name: { en: 'Sohag', ar: 'سوهاج' } }] },
  { id: 'Qena', name: { en: 'Qena', ar: 'قنا' }, cities: [{ id: 'Qena City', name: { en: 'Qena', ar: 'قنا' } }] },
  { id: 'Luxor', name: { en: 'Luxor', ar: 'الأقصر' }, cities: [{ id: 'Luxor City', name: { en: 'Luxor', ar: 'الأقصر' } }] },
  { id: 'Aswan', name: { en: 'Aswan', ar: 'أسوان' }, cities: [{ id: 'Aswan City', name: { en: 'Aswan', ar: 'أسوان' } }] },
  { id: 'Red Sea', name: { en: 'Red Sea', ar: 'البحر الأحمر' }, cities: [{ id: 'Hurghada', name: { en: 'Hurghada', ar: 'الغردقة' } }, { id: 'Safaga', name: { en: 'Safaga', ar: 'سفاجا' } }] },
  { id: 'New Valley', name: { en: 'New Valley', ar: 'الوادي الجديد' }, cities: [{ id: 'Kharga', name: { en: 'Kharga', ar: 'الخارجة' } }] },
  { id: 'Matrouh', name: { en: 'Matrouh', ar: 'مطروح' }, cities: [{ id: 'Marsa Matrouh', name: { en: 'Marsa Matrouh', ar: 'مرسى مطروح' } }] },
  { id: 'North Sinai', name: { en: 'North Sinai', ar: 'شمال سيناء' }, cities: [{ id: 'Arish', name: { en: 'Arish', ar: 'العريش' } }] },
  { id: 'South Sinai', name: { en: 'South Sinai', ar: 'جنوب سيناء' }, cities: [{ id: 'Sharm El Sheikh', name: { en: 'Sharm El Sheikh', ar: 'شرم الشيخ' } }, { id: 'Dahab', name: { en: 'Dahab', ar: 'دهب' } }] },
]
