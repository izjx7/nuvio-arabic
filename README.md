# Arabic Nuvio Mega Addon (ArabP2P + ArabSource + 48 Arabic Providers)

إضافة Nuvio جاهزة للمسلسلات/الأفلام العربية — مجمّعة في `manifest.json` واحد.

## وش فيها
- **ArabP2P** (`providers/arabp2p.js`) — تراكر خاص (يحتاج كوكي جلسة). يرجّع روابط magnet/torrent.
- **ArabSource** (`providers/arabsource.js`) — سقالة قابلة للتهيئة (حدد الدومين الحقيقي في الإعدادات).
- **+48 مزود** (مجلد `providers/`) منسوبة لمشروع [SafaaSalam/Arabic-Nuvio](https://github.com/SafaaSalam/Arabic-Nuvio) (MIT) — أمثلة: Akwam, FaselHD, Shahid4u, MyCima, CimaClub, EgyDead, 3isk, AlooyTV, Anime4Up, وغيرها (عربي/أنمي/رياضة).

الإجمالي: **50 مزود** داخل `manifest.json`.

## التركيب (GitHub — الموصى به)
1. ارفع محتويات هذا المجلد إلى مستودع GitHub.
2. في Nuvio: **Settings → Plugins → Add Repository** والصق:
   `https://raw.githubusercontent.com/<USER>/<REPO>/main/manifest.json`

## إعداد ArabP2P (مهم)
1. سجّل دخول ArabP2P في المتصفح.
2. DevTools → Network → افتح طلب لـ `https://www.arabp2p.net` → انسخ الهيدر `Cookie` **كامل** (لازم يشمل `uid`, `pass`, وغالباً `xbtit_sid`, `SMFCookie216`).
3. Nuvio → إعدادات مزود **ArabP2P** → الصقه في `Session Cookie`، وتأكد الدومين `https://www.arabp2p.net`.
4. ملاحظة: ArabP2P يعطي magnet/torrent — التشغيل يعتمد على دعم المشغل/الـ debrid عندك.

## إعداد ArabSource
- غيّر `Base URL` في إعدادات المزود إلى الدومين الحقيقي لموقع ArabSource الذي تقصده، وعدّل `Search path` إذا لزم (`/?s={q}` الافتراضي).

## ملاحظات
- بعض المصادر قد تكون محجوبة جغرافياً/متوقفة من وقت لآخر (هذا طبيعي). جرّب مزود ثاني.
- لا تضع الكوكيز داخل الملفات المرفوعة للعامة — ضعها فقط في إعدادات Nuvio.
- حقوق مزودي `Arabic-Nuvio` تعود لأصحابها (رخصة MIT ضمن مستودعهم). استخدم المحتوى الذي تملك حق الوصول له.
