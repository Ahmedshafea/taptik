import { productName } from './product';

/**
 * Built-in terms, privacy and refund text, shown until the platform admin writes
 * their own from the landing page console. A shop pays every month and guests hand
 * over a name and a phone number, so neither page may be a 404 while the admin
 * has not got round to writing one. The admin's own text always wins.
 */
export type LegalKind = 'terms' | 'privacy' | 'refunds';

const AR: Record<LegalKind, string> = {
  terms: `**آخر تحديث: 14 ديسمبر 2026**

مرحبًا بك في TapTik.

تحكم هذه الشروط والأحكام استخدام منصة TapTik وخدماتها الرقمية، بما في ذلك الموقع الإلكتروني ولوحة التحكم والمنيو الإلكتروني وإدارة الطلبات والفروع وأي خدمات أو خصائص أخرى تقدمها المنصة.

باستخدامك للمنصة أو إنشاء حساب عليها أو الاشتراك في أي من خدماتها، فإنك تقر بأنك قرأت هذه الشروط والأحكام وفهمتها ووافقت على الالتزام بها.

إذا كنت لا توافق على هذه الشروط والأحكام، يرجى عدم استخدام المنصة.

## 1. التعريفات

لأغراض هذه الشروط والأحكام، يكون للمصطلحات التالية المعاني الموضحة أمام كل منها:

- **TapTik أو المنصة:** منصة TapTik الرقمية وما تتضمنه من برمجيات وأنظمة وخدمات وأدوات.
- **التاجر:** المطعم أو الكافيه أو النشاط التجاري الذي يقوم بإنشاء حساب واستخدام خدمات TapTik.
- **المستخدم:** الشخص الذي يقوم بإنشاء حساب أو الدخول إلى لوحة التحكم أو استخدام خدمات المنصة نيابة عن التاجر.
- **الحساب الرئيسي:** الحساب الأساسي الخاص بالنشاط التجاري، والذي تتم من خلاله إدارة الفروع والمستخدمين والإعدادات.
- **الفرع:** أي موقع أو فرع تابع للنشاط التجاري تتم إدارته من خلال الحساب الرئيسي.
- **العميل النهائي:** الشخص الذي يستخدم المنيو الإلكتروني للاطلاع على المنتجات أو تقديم طلب إلى التاجر.
- **الخدمات:** جميع الخصائص والأدوات التي توفرها TapTik للتاجر.
- **الاشتراك:** الخطة المدفوعة التي تتيح للتاجر استخدام خدمات المنصة خلال مدة محددة ووفقًا لحدود الباقة المختارة.

## 2. طبيعة خدمات TapTik

TapTik منصة تقنية تهدف إلى مساعدة المطاعم والكافيهات والأنشطة التجارية على إدارة عملياتها الرقمية وتسهيل عرض المنتجات واستقبال الطلبات وإدارتها.

قد تشمل الخدمات، وفقًا للباقة والخصائص المتاحة:

1. إنشاء وإدارة المنيو الإلكتروني.
2. عرض المنتجات والأسعار والصور والأوصاف.
3. إضافة أحجام وخيارات وإضافات للمنتجات.
4. استقبال الطلبات الإلكترونية وإدارتها.
5. إنشاء وإدارة عدة فروع من خلال حساب رئيسي واحد.
6. تخصيص شكل المنيو واختيار التصميم المناسب.
7. عرض معلومات النشاط التجاري والفروع وساعات العمل.
8. التحكم في حالة استقبال الطلبات وتوافر المنتجات.
9. أدوات وبرامج الولاء والعروض الترويجية عند توفرها.
10. أي خصائص أو خدمات إضافية يتم إطلاقها مستقبلًا.

تحتفظ TapTik بحق تطوير الخدمات أو تحسينها أو إضافة خصائص جديدة أو تعديل الخصائص الحالية بما يتناسب مع متطلبات التشغيل والتطوير، مع مراعاة حقوق المشتركين والتزامات المنصة.

## 3. إنشاء الحساب والتسجيل

عند إنشاء حساب على TapTik، يلتزم التاجر بما يلي:

- تقديم بيانات صحيحة ودقيقة وحديثة.
- امتلاك الصلاحية القانونية لإنشاء الحساب وإدارة النشاط التجاري، أو الحصول على تفويض من صاحبه.
- تقديم عنوان بريد إلكتروني صالح للاستخدام واستقبال الإشعارات.
- المحافظة على سرية بيانات تسجيل الدخول.
- عدم مشاركة بيانات الدخول مع أشخاص غير مصرح لهم.
- إخطار TapTik فور اكتشاف أي استخدام غير مصرح به للحساب.
- تحديث بيانات الحساب عند حدوث أي تغيير.

يتحمل التاجر مسؤولية جميع الأنشطة التي تتم من خلال حسابه، بما في ذلك الأنشطة التي يقوم بها الموظفون أو الأشخاص الذين منحهم صلاحية الوصول.

يجوز لـ TapTik طلب معلومات أو مستندات إضافية للتحقق من هوية التاجر أو صلاحياته متى اقتضت الحاجة ذلك.

## 4. الحساب الرئيسي وإدارة الفروع

تعتمد TapTik نظام الحساب الرئيسي الواحد لكل نشاط تجاري، والذي يتيح للتاجر إدارة عدة فروع تابعة لنفس النشاط من خلال لوحة تحكم واحدة.

يكون الحساب الرئيسي مسؤولًا عن إدارة الفروع والمستخدمين والصلاحيات والإعدادات، مع إمكانية تخصيص بيانات ومنيو وإعدادات كل فرع وفقًا للخصائص المتاحة في الباقة.

يلتزم التاجر بما يلي:

- التأكد من صحة بيانات كل فرع.
- تحديد المنتجات والأسعار المتاحة في كل فرع.
- إدارة صلاحيات الموظفين والمستخدمين التابعين له.
- متابعة الطلبات الخاصة بكل فرع.
- الالتزام بالحد الأقصى لعدد الفروع المسموح به في الباقة.

لا يجوز استخدام الحساب الرئيسي لإدارة أنشطة تجارية مستقلة لا تربطها علاقة ملكية أو إدارة مشروعة، إلا بموافقة TapTik.

## 5. الاشتراكات والباقات

توفر TapTik باقات اشتراك مختلفة تتناسب مع احتياجات وأحجام الأنشطة التجارية.

قد تتضمن كل باقة حدودًا معينة للاستخدام، مثل:

- عدد الفروع.
- عدد المنتجات أو عناصر المنيو.
- عدد المستخدمين وحسابات الفريق.
- عدد الترابيزات.
- عدد عملاء برنامج الولاء.
- أو أي حدود أخرى تظهر في الباقة.

تظهر تفاصيل كل باقة وسعرها وحدود استخدامها على الموقع الإلكتروني أو داخل المنصة.

يلتزم التاجر بحدود الباقة التي اختارها، ولا يجوز له تجاوز هذه الحدود أو التحايل عليها.

تحتفظ TapTik بحق تعديل الباقات أو أسعارها أو حدود الاستخدام مستقبلًا، على أن يتم إخطار المشتركين بالتغييرات التي تؤثر على اشتراكاتهم، مع مراعاة الالتزامات القانونية والتعاقدية القائمة.

## 6. مدة الاشتراك والتجديد وفترة السماح

يتم التجديد يدويًا، إلا إذا اختار التاجر حفظ بطاقته للتجديد التلقائي.

يلتزم التاجر بتجديد اشتراكه وسداد الرسوم المستحقة قبل انتهاء مدة الاشتراك أو خلال فترة السماح المحددة.

وتطبق الأحكام التالية:

1. يبدأ الاشتراك من تاريخ تفعيله ويستمر طوال المدة المحددة في الباقة.
2. عند انتهاء الاشتراك، تمنح TapTik التاجر فترة سماح مدتها **7 أيام تقويمية** تبدأ من اليوم التالي لتاريخ انتهاء الاشتراك.
3. خلال فترة السماح، يستمر الحساب في العمل، مع ضرورة تجديد الاشتراك لتجنب توقف الخدمات.
4. يتم إرسال تنبيهات تذكيرية قبل انتهاء الاشتراك وبعده طوال فترة السماح (7 أيام بعد تاريخ الانتهاء)، من خلال:
   - إشعارات تظهر داخل لوحة التحكم.
   - رسائل بريد إلكتروني إلى عنوان البريد المسجل للمستخدم.
5. في حالة عدم تجديد الاشتراك وسداد الرسوم المستحقة قبل انتهاء فترة السماح، يتم إيقاف الحساب مؤقتًا.
6. عند إيقاف الحساب يتوقف استقبال الطلبات وخدمات الولاء، وقد يتوقف عرض المنيو للعملاء، مع بقاء الدخول إلى لوحة التحكم متاحًا لإتمام التجديد.
7. تتم إعادة تفعيل الحساب والخدمات بعد إتمام تجديد الاشتراك وسداد الرسوم المستحقة.

تقع مسؤولية متابعة حالة الاشتراك وتجديده في الموعد المحدد على عاتق التاجر، ولا يعفيه عدم الاطلاع على التنبيهات من الالتزام بالتجديد.

## 7. الفترة التجريبية

1. يبدأ كل حساب جديد بفترة تجريبية مجانية مدتها **7 أيام**، أو المدة التي تحددها TapTik وتظهر للتاجر عند التسجيل أو داخل لوحة التحكم.
2. تعمل خلال الفترة التجريبية خصائص الباقة المختارة وحدودها، ما لم تحدد TapTik غير ذلك.
3. لا يتم تحصيل أي رسوم عن الفترة التجريبية.
4. عند انتهاء الفترة التجريبية دون اشتراك، تسري أحكام فترة السماح والإيقاف الواردة في البند 6، ويتوقف استقبال الطلبات وخدمات الولاء حتى يتم الاشتراك، مع بقاء بيانات الحساب محفوظة.

## 8. الدفع والرسوم

يلتزم التاجر بسداد رسوم الاشتراك وفقًا للسعر ومدة الاشتراك وطريقة الدفع الموضحة عند إتمام عملية الاشتراك أو التجديد.

تعتبر عملية الاشتراك أو التجديد مكتملة بعد استلام TapTik للمبلغ المستحق والتحقق من نجاح عملية السداد.

قد يتم تعديل أسعار الاشتراكات أو الرسوم مستقبلًا وفقًا لسياسة التسعير الخاصة بالمنصة، مع إخطار المشتركين بالتغييرات التي تؤثر على اشتراكاتهم.

لا يترتب على التاجر أي حق تلقائي في استرداد رسوم الفترة غير المستخدمة بعد تفعيل الاشتراك، إلا في الحالات الواردة في سياسة الاستبدال والاسترجاع المنشورة على الموقع، أو إذا نص القانون المعمول به أو اتفاق مكتوب على خلاف ذلك.

## 9. مسؤولية التاجر عن المحتوى والمنتجات

يتحمل التاجر المسؤولية الكاملة عن جميع المعلومات والمحتويات التي يقوم بإضافتها أو نشرها من خلال المنصة، بما في ذلك:

- أسماء المنتجات وأوصافها.
- الأسعار والأحجام والإضافات.
- الصور والمواد المرئية.
- المكونات والمعلومات الغذائية.
- توافر المنتجات وحالة المخزون.
- العروض والخصومات.
- بيانات النشاط التجاري والفروع.
- ساعات العمل ووسائل التواصل.

يلتزم التاجر بالتأكد من دقة هذه المعلومات وتحديثها باستمرار.

كما يتحمل التاجر المسؤولية عن قانونية المنتجات والخدمات التي يعرضها، وعن جودة وسلامة المنتجات الغذائية والتراخيص اللازمة لمزاولة نشاطه.

لا تتحمل TapTik مسؤولية أي أخطاء أو خسائر ناتجة عن معلومات غير صحيحة أو غير محدثة أدخلها التاجر.

## 10. الطلبات والمعاملات التجارية

توفر TapTik أدوات تقنية تتيح للعملاء الاطلاع على المنيو الإلكتروني وإرسال الطلبات إلى التاجر.

وتقتصر وظيفة المنصة على توفير الوسيلة التقنية اللازمة لعرض المنتجات ونقل الطلبات وإدارتها.

يكون التاجر مسؤولًا بصورة كاملة عن:

- مراجعة الطلبات الواردة.
- قبول الطلبات أو رفضها.
- التأكد من توافر المنتجات.
- تجهيز الطلبات وتنفيذها.
- تحديد أوقات التجهيز والتسليم.
- التعامل مع شكاوى العملاء.
- معالجة طلبات الإلغاء والاستبدال والاسترداد.
- الالتزام بالأسعار والمعلومات المعروضة للعملاء.

لا تعتبر TapTik طرفًا في المعاملة التجارية التي تتم بين التاجر والعميل النهائي، ولا تتحمل مسؤولية جودة المنتجات أو تنفيذ الطلبات أو النزاعات الناشئة عن هذه المعاملات.

## 11. المدفوعات بين التاجر والعملاء

TapTik منصة تقنية لإدارة المنيو والطلبات، وليست جهة تحصيل أو وسيطًا ماليًا لاستقبال مدفوعات العملاء نيابة عن التجار.

وبناءً عليه:

- لا تستقبل TapTik قيمة الطلبات نيابة عن المطاعم أو الكافيهات.
- لا تحتفظ TapTik بأموال العملاء لصالح التجار.
- تتم المدفوعات مباشرة بين العميل والتاجر باستخدام وسائل الدفع التي يحددها التاجر.
- يتحمل التاجر مسؤولية تحصيل قيمة الطلبات وإدارة عمليات الدفع والاسترداد والنزاعات المالية مع العملاء.

تقتصر مسؤولية TapTik على توفير الأدوات التقنية المتاحة في المنصة، ولا تتحمل أي التزامات مالية ناشئة عن المعاملات بين التاجر والعملاء.

## 12. برامج الولاء

توفر TapTik أدوات لإدارة برامج الولاء، مثل جمع النقاط أو الأختام، وتحديد المكافآت وقيمتها، وانتهاء صلاحية النقاط، وصرف المكافآت عند الكاشير أو من خلال الطلب الإلكتروني.

وبناءً عليه:

- يكون التاجر وحده المسؤول أمام عملائه عن شروط برنامج الولاء الخاص به، بما في ذلك طريقة احتساب النقاط أو الأختام، وقيمة المكافآت ومدة صلاحيتها، وأي تعديل عليها أو إيقاف للبرنامج.
- عند استخدام العميل لمكافأة من خلال الطلب، يتم حجز النقاط أو الأختام المطلوبة على الطلب، وخصمها نهائيًا عند تسليمه، وإعادتها إذا تم إلغاؤه، وذلك وفقًا لما تسجله المنصة.
- يلتزم التاجر بتسليم المكافآت التي يحق لعملائه الحصول عليها وفقًا لشروط برنامجه.
- يقتصر دور TapTik على توفير الأداة التقنية لتسجيل النقاط والمكافآت، ولا تعتبر طرفًا في برنامج الولاء، ولا تتحمل أي التزام مالي أو غيره تجاه عملاء التاجر بسبب البرنامج.

## 13. رسائل العملاء والإشعارات

تتيح المنصة للتاجر إرسال رسائل وعروض إلى عملائه، بما في ذلك الرسائل اليدوية والرسائل التلقائية للعملاء الذين انقطعوا عن الزيارة، والإشعارات على بطاقة الولاء.

- تصل هذه الرسائل فقط إلى العملاء الذين وافقوا على تلقي الإشعارات على بطاقتهم، أو أضافوا البطاقة إلى محفظة Google، ويمكن للعميل إيقافها في أي وقت.
- يلتزم التاجر بأن تكون الرسائل متعلقة بنشاطه وعروضه، وأن تكون صحيحة وغير مضللة.
- يُحظر استخدام الرسائل للإزعاج، أو بكثرة غير معقولة، أو لإرسال محتوى لا يتعلق بنشاط التاجر.
- يجوز لـ TapTik وضع حدود لعدد الرسائل أو تكرارها، وإيقاف خاصية الرسائل عند إساءة استخدامها.

## 14. الاستخدام المقبول للمنصة

يلتزم المستخدم باستخدام TapTik للأغراض التجارية المشروعة ووفقًا لهذه الشروط والأحكام.

ويُحظر عليه:

1. استخدام المنصة في أي نشاط مخالف للقوانين.
2. نشر محتوى غير قانوني أو مضلل أو ينتهك حقوق الآخرين.
3. محاولة اختراق المنصة أو التأثير على أمنها أو أدائها.
4. إجراء هندسة عكسية للبرمجيات أو نسخ مكوناتها.
5. محاولة الوصول غير المصرح به إلى حسابات أو بيانات مستخدمين آخرين.
6. استخدام المنصة لإرسال رسائل مزعجة أو محتوى غير مرغوب فيه.
7. بيع الحساب أو تأجيره أو مشاركة الوصول إليه مع أطراف غير مصرح لها.
8. تجاوز حدود الاستخدام أو التحايل على القيود الفنية المفروضة على الاشتراك.
9. استخدام المنصة بطريقة تؤثر سلبًا على المستخدمين الآخرين أو البنية التقنية للخدمة.

يجوز لـ TapTik اتخاذ الإجراءات المناسبة عند اكتشاف أي مخالفة، بما في ذلك تقييد الوصول أو تعليق الحساب أو إنهاؤه وفقًا لهذه الشروط.

## 15. الملكية الفكرية

جميع حقوق الملكية الفكرية المتعلقة بمنصة TapTik، بما في ذلك:

- البرمجيات والأكواد المصدرية.
- التصميمات والقوالب.
- واجهات الاستخدام.
- العلامات التجارية والشعارات.
- المحتوى والمواد التقنية.
- قواعد البيانات والبنية التقنية.
- الخصائص والوظائف البرمجية.

تظل ملكًا لـ TapTik أو الجهات المرخصة لها.

يُمنح التاجر حقًا محدودًا وغير حصري وغير قابل للتحويل لاستخدام المنصة طوال مدة اشتراكه ووفقًا لهذه الشروط والأحكام.

لا يجوز نسخ المنصة أو إعادة بيعها أو استغلال مكوناتها أو إنشاء منتجات مشتقة منها دون موافقة كتابية مسبقة من TapTik.

ويحتفظ التاجر بحقوق الملكية الخاصة بالمحتوى والصور والبيانات التي يقوم برفعها، مع منح TapTik ترخيصًا محدودًا لاستخدامها بالقدر اللازم لتقديم الخدمات وتشغيل المنصة.

## 16. البيانات والخصوصية

تحترم TapTik خصوصية التجار والمستخدمين والعملاء النهائيين، وتلتزم باتخاذ التدابير المناسبة لحماية البيانات التي تتم معالجتها من خلال المنصة.

قد تقوم TapTik بجمع ومعالجة البيانات اللازمة لتقديم الخدمات، بما في ذلك:

- بيانات الحساب والتسجيل.
- بيانات النشاط التجاري والفروع.
- بيانات المنتجات والمنيو.
- بيانات الطلبات وسجلاتها.
- بيانات العملاء التي يتم إدخالها أو جمعها من خلال المنصة.
- البيانات التقنية اللازمة لتشغيل الخدمة وتأمينها.

تُستخدم البيانات لأغراض تشغيل المنصة وتقديم الخدمات والدعم الفني وتحسين الأداء وحماية الحسابات والامتثال للالتزامات القانونية.

يكون التاجر مسؤولًا عن مشروعية جمع بيانات عملائه وإدخالها إلى المنصة واستخدامها، وعن الحصول على الموافقات اللازمة متى تطلب القانون ذلك.

تخضع معالجة البيانات الشخصية لسياسة الخصوصية الخاصة بـ TapTik والقوانين المعمول بها، بما في ذلك قانون حماية البيانات الشخصية المصري رقم 151 لسنة 2020، بحسب نطاق انطباقه.

## 17. الاحتفاظ بالبيانات وطلبات استردادها بعد انتهاء الاشتراك

تحتفظ TapTik بسجلات الطلبات والبيانات المرتبطة بحساب التاجر طوال فترة اشتراكه واستخدامه للمنصة.

عند إلغاء الاشتراك أو انتهاء الحساب، تطبق الأحكام التالية:

1. يحق للتاجر طلب الحصول على نسخة من بياناته وسجلات طلباته خلال مدة لا تتجاوز **30 يومًا من تاريخ إلغاء الاشتراك أو انتهاء الحساب**.
2. يجب تقديم طلب الحصول على البيانات من خلال قنوات التواصل الرسمية الخاصة بـ TapTik.
3. يلتزم التاجر بتقديم المعلومات اللازمة للتحقق من هويته وصلاحيته في طلب البيانات.
4. تتم إتاحة البيانات وفقًا للإمكانيات الفنية المتوفرة والصيغ التي تحددها TapTik.
5. بعد انقضاء مدة الثلاثين يومًا دون تقديم طلب، يحق لـ TapTik حذف بيانات الحساب وسجلاته من أنظمتها.
6. لا يسري الحذف على البيانات التي يتطلب القانون الاحتفاظ بها، أو التي يلزم الاحتفاظ بها لأغراض قانونية مشروعة، وذلك بالقدر والمدة اللازمين.

تقع مسؤولية تقديم طلب استرداد البيانات خلال المدة المحددة على التاجر.

## 18. الخدمات والأطراف الخارجية

قد تعتمد بعض خصائص TapTik على خدمات أو بنية تحتية أو مزودي خدمات خارجيين، مثل خدمات الاستضافة وقواعد البيانات والبريد الإلكتروني وبوابات الدفع ومحفظة Google وغيرها من الخدمات التقنية.

فعلى سبيل المثال، تخضع بطاقات الولاء في محفظة Google لشروط Google وموافقتها، وقد يتأخر إصدار البطاقات أو تحديثها أو يتوقف بسبب Google دون أن يكون ذلك بيد TapTik. وفي هذه الحالة تظل بطاقة الولاء متاحة للعميل من خلال رابطها على الموقع.

تسعى TapTik إلى اختيار مزودي خدمات مناسبين والمحافظة على استقرار التكاملات التقنية معهم.

ومع ذلك، لا تتحمل TapTik المسؤولية عن الأعطال أو الانقطاعات الناتجة مباشرة عن خدمات خارجية لا تقع تحت سيطرتها، مع بذل الجهود المعقولة لمعالجة المشكلات والتنسيق مع مقدمي تلك الخدمات متى أمكن.

ويخضع استخدام أي خدمات خارجية لشروط وسياسات الجهات المقدمة لها.

## 19. توافر الخدمة والصيانة والتحديثات

تسعى TapTik إلى توفير خدمات مستقرة ومتاحة باستمرار، لكنها لا تضمن عدم حدوث انقطاعات أو أعطال تقنية بشكل كامل.

يجوز إجراء أعمال صيانة أو تحديثات دورية أو طارئة قد تؤثر مؤقتًا على توافر بعض الخدمات.

وتسعى TapTik، متى أمكن، إلى إخطار المستخدمين مسبقًا بأعمال الصيانة المخطط لها.

لا تتحمل TapTik مسؤولية الانقطاعات الناتجة عن ظروف خارجة عن سيطرتها، بما في ذلك أعطال مزودي الإنترنت أو الاستضافة أو الكوارث أو الظروف القاهرة.

## 20. تعليق الحساب أو إنهاء استخدام المنصة

يجوز لـ TapTik تعليق الحساب أو تقييد بعض الخدمات أو إنهاء استخدام المنصة في الحالات التالية:

- مخالفة هذه الشروط والأحكام.
- استخدام المنصة في أنشطة غير قانونية.
- تقديم بيانات مضللة أو مزورة.
- محاولة الإضرار بأمن المنصة أو أنظمتها.
- عدم تجديد الاشتراك وسداد الرسوم المستحقة بعد انتهاء فترة السماح.
- إساءة استخدام الخدمات أو تجاوز القيود المفروضة عليها.

وحيثما كان ذلك ممكنًا، يتم إخطار التاجر بالمخالفة ومنحه فرصة مناسبة لمعالجتها قبل اتخاذ إجراء التعليق أو الإنهاء، باستثناء الحالات التي تستدعي إجراءً فوريًا لحماية المنصة أو المستخدمين أو الامتثال للقانون.

يجوز للتاجر طلب إلغاء اشتراكه وفقًا لإجراءات الإلغاء المتاحة.

ولا يؤثر إلغاء الاشتراك على الالتزامات التي نشأت قبل تاريخ الإلغاء، بما في ذلك الالتزامات المالية أو القانونية المستحقة.

## 21. حدود المسؤولية

إلى أقصى حد يسمح به القانون، لا تتحمل TapTik المسؤولية عن:

- الخسائر الناتجة عن إدخال بيانات غير صحيحة من جانب التاجر.
- عدم تنفيذ الطلبات أو تأخر تجهيزها أو تسليمها.
- جودة المنتجات أو سلامتها أو مطابقتها للوصف.
- النزاعات التجارية بين التاجر والعملاء.
- الخسائر أو الأرباح غير المباشرة أو الفرص التجارية الضائعة.
- الأعطال الناتجة عن أطراف خارجية أو ظروف خارجة عن سيطرة TapTik.
- الاستخدام غير المصرح به للحساب نتيجة إهمال التاجر في حماية بيانات الدخول.
- أي أضرار ناتجة عن عدم التزام التاجر بهذه الشروط والأحكام.

ولا تهدف هذه المادة إلى استبعاد أي مسؤولية لا يجوز استبعادها بموجب القانون المعمول به.

## 22. التعويض

يتحمل التاجر المسؤولية عن المطالبات أو الأضرار أو المصروفات التي تنشأ نتيجة مخالفته لهذه الشروط أو انتهاكه حقوق الغير أو استخدامه غير المشروع للمنصة، وذلك في حدود ما يسمح به القانون.

ولا يسري ذلك على الأضرار التي تكون ناشئة عن خطأ أو تقصير من جانب TapTik.

## 23. تعديل الشروط والأحكام

يجوز لـ TapTik تعديل هذه الشروط والأحكام من وقت لآخر لمواكبة التطورات التقنية أو التشغيلية أو القانونية.

يتم نشر النسخة المحدثة على الموقع الإلكتروني أو داخل المنصة، مع توضيح تاريخ آخر تحديث.

تسري التعديلات من التاريخ المحدد فيها، مع مراعاة إخطار المستخدمين بأي تغييرات جوهرية وفقًا للقانون والالتزامات التعاقدية.

ويُعد استمرار استخدام المنصة بعد سريان التعديلات قبولًا بها، بالقدر الذي يسمح به القانون.

## 24. القانون الواجب التطبيق وتسوية النزاعات

تخضع هذه الشروط والأحكام للقوانين المعمول بها في جمهورية مصر العربية، ما لم يتم الاتفاق على خلاف ذلك بصورة مشروعة.

في حالة نشوء أي نزاع يتعلق باستخدام المنصة أو تفسير هذه الشروط، يسعى الطرفان إلى تسويته وديًا أولًا.

وفي حالة تعذر الوصول إلى تسوية ودية، يتم اللجوء إلى الجهات القضائية المختصة وفقًا للقوانين المعمول بها.

## 25. أحكام عامة

- إذا تبين أن أي بند من هذه الشروط غير صالح أو غير قابل للتنفيذ، فلا يؤثر ذلك على صلاحية باقي البنود.
- لا يُعد عدم ممارسة TapTik لأي حق من حقوقها تنازلًا عن ذلك الحق.
- لا يجوز للتاجر التنازل عن حقوقه أو التزاماته الناشئة عن هذه الشروط إلى طرف آخر دون موافقة TapTik، إلا إذا أجاز القانون ذلك.
- تمثل هذه الشروط والأحكام الاتفاق الأساسي المنظم لاستخدام خدمات TapTik، إلى جانب سياسة الخصوصية وأي اتفاقيات أو ملاحق إضافية يتم الاتفاق عليها.

## 26. التواصل والدعم الفني

للاستفسارات أو الشكاوى أو طلبات الدعم الفني أو طلبات الحصول على البيانات، يمكن التواصل مع فريق TapTik من خلال قنوات التواصل الرسمية المنشورة على الموقع الإلكتروني.

**الموقع الإلكتروني:** https://taptikapp.com

**البريد الإلكتروني:** Info@taptikapp.com

---

باستخدام منصة TapTik، يقر المستخدم بأنه قرأ هذه الشروط والأحكام وفهمها ووافق على الالتزام بها.`,
  privacy: `**آخر تحديث: 14 ديسمبر 2026**

توضح هذه السياسة البيانات التي تتعامل معها منصة TapTik، وسبب ذلك، ومن يطّلع عليها، وكيف تُحفظ. وتخضع معالجة البيانات الشخصية لقانون حماية البيانات الشخصية المصري رقم 151 لسنة 2020، بحسب نطاق انطباقه.

## 1. البيانات التي نجمعها

**من صاحب المطعم وفريقه:** الاسم، والبريد الإلكتروني، ورقم الهاتف المحمول، وبيانات النشاط التجاري مثل الاسم والعنوان والفروع والشعار، وبيانات الاشتراك والدفع.

**من عملاء المطعم:** الاسم ورقم الهاتف المحمول اللذان يُدخلهما العميل لتقديم طلب أو للانضمام إلى بطاقة الولاء، وعنوان التوصيل عند طلب الدليفري، وسجل الطلبات والنقاط والأختام والمكافآت.

**بيانات تقنية:** بيانات تشغيلية لازمة لتأمين الخدمة وتشغيلها، مثل سجلات الأخطاء وعنوان الاتصال، لمنع الاستخدام المسيء وإصلاح الأعطال.

## 2. ما يُحفظ على موبايل العميل

لا يحتاج عميل المطعم إلى إنشاء حساب أو كلمة مرور. ولتسهيل الاستخدام، يحفظ متصفح العميل على جهازه:

- رابط بطاقة الولاء الخاصة به، ليعرض له رصيده ومكافآته داخل المنيو.
- روابط الطلبات التي قام بها من نفس الجهاز خلال آخر 30 يومًا، ليتمكن من متابعتها والرجوع إليها.

تبقى هذه البيانات على جهاز العميل نفسه، ويمكنه حذفها في أي وقت بمسح بيانات الموقع من إعدادات المتصفح.

## 3. الإشعارات والرسائل

- لا تصل إشعارات بطاقة الولاء إلا بعد أن يوافق العميل عليها بنفسه من صفحة البطاقة، ويمكنه إيقافها في أي وقت.
- لا تصل رسائل البطاقة في محفظة Google إلا للعميل الذي أضاف البطاقة إلى محفظته.
- يرسل المطعم هذه الرسائل عن عروضه ونشاطه فقط، ولا تستخدمها TapTik لإرسال إعلانات لحسابها أو لحساب أي طرف آخر.

## 4. سبب جمع البيانات

نستخدم البيانات لتشغيل الخدمة فقط: عرض المنيو، وإيصال الطلب إلى المطعم ومتابعته، واحتساب النقاط والمكافآت، وإرسال الإشعارات التي وافق عليها العميل، وإرسال التقارير والتنبيهات إلى صاحب المطعم، والدعم الفني، وحماية الحسابات.

ولا نبيع البيانات، ولا نشاركها مع أي طرف ثالث لأغراض تسويقية.

## 5. من يطّلع على البيانات

- كل مطعم يرى بياناته وبيانات عملائه فقط، ولا يرى بيانات أي مطعم آخر.
- يرى فريق المنصة بيانات الاشتراك وبيانات تشغيلية محدودة لأغراض الدعم وخدمة العملاء.

## 6. مقدمو الخدمة

تعتمد TapTik على مقدمي خدمات خارجيين لتشغيل المنصة، ويقتصر اطلاعهم على البيانات على القدر اللازم لتقديم خدماتهم:

- **Vercel:** استضافة الموقع وتشغيله.
- **Supabase:** قاعدة البيانات التي تُحفظ فيها بيانات المنصة.
- **Sentry:** رصد الأخطاء التقنية لإصلاحها.
- **مزود البريد الإلكتروني:** إرسال رسائل البريد مثل التنبيهات والتقارير.
- **Google (محفظة Google وخدمة الإشعارات):** إصدار بطاقات الولاء في المحفظة، وإيصال الإشعارات إلى أجهزة أندرويد. وتوصل Apple الإشعارات إلى أجهزة آيفون.
- **Paymob:** معالجة مدفوعات الاشتراك عند الدفع الإلكتروني. ولا تحتفظ TapTik ببيانات البطاقات، وإذا اختار التاجر حفظ بطاقته للتجديد التلقائي يُحفظ لدى Paymob رمز يمثلها فقط.

وقد تُعالَج بعض هذه البيانات على خوادم خارج جمهورية مصر العربية، لدى مقدمي خدمات يلتزمون بمعايير حماية مناسبة.

## 7. الاحتفاظ والحذف

نحتفظ بالبيانات طوال مدة الاشتراك. وبعد إلغاء الاشتراك أو انتهاء الحساب، يحق للتاجر طلب نسخة من بياناته خلال 30 يومًا، وبعدها يحق لـ TapTik حذفها، باستثناء ما يلزمنا القانون بالاحتفاظ به، وفقًا لما ورد في الشروط والأحكام.

## 8. حقوقك

يمكنك طلب نسخة من بياناتك أو تصحيحها أو حذفها. ويمكن لعميل المطعم طلب ذلك من المطعم نفسه، أو التواصل معنا مباشرة.

## 9. التواصل

لأي طلب متعلق بالبيانات: **Info@taptikapp.com**

**الموقع الإلكتروني:** https://taptikapp.com`,
  refunds: `**آخر تحديث: 14 ديسمبر 2026**

توضح هذه السياسة متى يحق للتاجر استرداد ما دفعه لاشتراك TapTik، وكيف يتم ذلك. وهي جزء مكمل للشروط والأحكام، وبخاصة البنود 6 و7 و8 منها.

## 1. طبيعة الخدمة

TapTik خدمة اشتراك رقمية تُدفع مقدمًا عن كل مدة، وتشمل المنيو الإلكتروني والطلبات وبرامج الولاء بحسب الباقة المختارة. ولا تُحتسب أي عمولة على الطلبات، ويغطي سعر الاشتراك استخدام الخدمة طوال المدة المدفوعة.

## 2. الفترة التجريبية

الفترة التجريبية مجانية، ولا يُحصَّل عنها أي مبلغ، وبالتالي لا يترتب عليها أي استرداد.

## 3. التجديد

- **التجديد يدوي:** في نهاية كل مدة، يجدد التاجر اشتراكه بنفسه ويدفع قيمة المدة الجديدة. ولا يُخصم أي مبلغ دون أن يدفعه التاجر بنفسه.
- **التجديد التلقائي:** يكون فقط إذا اختار التاجر حفظ بطاقته لهذا الغرض. وفي هذه الحالة تُخصم قيمة المدة الجديدة من البطاقة المحفوظة خلال الأيام الثلاثة السابقة لانتهاء الاشتراك.
- **إيقاف التجديد التلقائي:** يمكن للتاجر طلب إيقافه وحذف البطاقة المحفوظة في أي وقت، بالتواصل معنا قبل موعد الخصم.
- تُرسَل تنبيهات قبل انتهاء الاشتراك وبعده طوال فترة السماح (7 أيام)، داخل لوحة التحكم وعلى البريد الإلكتروني.

## 4. الإلغاء

- يمكن للتاجر التوقف عن الاشتراك في أي وقت، دون غرامة ودون التزام بمدة.
- عند التوقف، تستمر الخدمة حتى نهاية المدة المدفوعة، ثم تسري أحكام فترة السماح والإيقاف الواردة في البند 6 من الشروط والأحكام.
- لا يُرد المبلغ المدفوع عن مدة بدأت بالفعل، إلا في الحالات المذكورة في البند 5.

## 5. حالات الاسترداد

يحق للتاجر استرداد المبلغ في الحالات التالية:

1. **الدفع دون تفعيل:** إذا دفع التاجر ولم يتم تفعيل اشتراكه، يُرد المبلغ كاملًا.
2. **عيب جوهري:** إذا وُجد عيب جوهري في الخدمة يمنع التاجر من استخدامها، ولم نتمكن من إصلاحه، يحق له طلب استرداد كامل خلال 14 يومًا من أول دفعة.
3. **الدفع المكرر أو الخاطئ:** إذا دُفع المبلغ نفسه أكثر من مرة، أو خُصم مبلغ بالخطأ، يُرد المبلغ الزائد كاملًا.
4. **التجديد التلقائي غير المرغوب:** إذا خُصمت قيمة التجديد من البطاقة المحفوظة وطلب التاجر استردادها قبل أن تبدأ المدة الجديدة، تُرد كاملة ويُوقف التجديد التلقائي.

## 6. تغيير الباقة

- **الترقية إلى باقة أعلى:** تسري فورًا، ويدفع التاجر فرق السعر عن الأيام المتبقية من المدة الحالية فقط، ويبقى تاريخ انتهاء الاشتراك كما هو.
- **الانتقال إلى باقة أقل:** يسري فورًا، ويُحتسب السعر الجديد من التجديد التالي. ولا يُرد فرق السعر عن المدة الحالية.
- الخدمة رقمية ولا تتضمن سلعًا قابلة للاستبدال، ولذلك يكون الاستبدال المتاح هو تغيير الباقة.

## 7. طريقة الاسترداد ومدته

- يتم الرد بنفس وسيلة الدفع خلال 14 يوم عمل من قبول الطلب.
- إذا كان الدفع بتحويل بنكي أو محفظة إلكترونية، يتم الرد إلى نفس الحساب أو المحفظة التي تم التحويل منها.
- قد يستغرق ظهور المبلغ في حساب التاجر مدة إضافية بحسب البنك أو مزود الدفع.

## 8. كيفية تقديم الطلب

يرسل التاجر طلبه إلى البريد الإلكتروني **Info@taptikapp.com**، متضمنًا:

- اسم النشاط التجاري والبريد الإلكتروني المسجل به.
- رقم عملية الدفع أو تاريخها وقيمتها.
- سبب الطلب.

ونرد على الطلب خلال 3 أيام عمل.

## 9. طلبات عملاء المطعم

تختص هذه السياسة باشتراك التاجر في TapTik فقط. أما استرداد قيمة الطلبات أو استبدالها لعملاء المطعم، فهي مسؤولية المطعم وفق سياسته الخاصة، كما ورد في البندين 10 و11 من الشروط والأحكام.

**الموقع الإلكتروني:** https://taptikapp.com`,
};

const EN: Record<LegalKind, string> = {
  terms: `**Last updated: 14 December 2026**

Welcome to TapTik.

These terms and conditions govern the use of the TapTik platform and its digital services. They cover the website, the dashboard, the digital menu, order and branch management, and any other service or feature the platform offers.

By using the platform, creating an account on it or subscribing to any of its services, you confirm that you have read, understood and agreed to these terms and conditions.

If you do not agree to these terms and conditions, please do not use the platform.

## 1. Definitions

In these terms and conditions, the following words have the meanings given here:

- **TapTik or the Platform:** the TapTik digital platform and the software, systems, services and tools it includes.
- **Merchant:** the restaurant, café or business that creates an account and uses TapTik's services.
- **User:** a person who creates an account, signs in to the dashboard or uses the platform's services on behalf of a merchant.
- **Main Account:** the business's primary account, through which branches, users and settings are managed.
- **Branch:** any location or branch of the business managed through the main account.
- **End Customer:** a person who uses the digital menu to view products or place an order with the merchant.
- **Services:** all the features and tools TapTik provides to the merchant.
- **Subscription:** the paid plan that lets the merchant use the platform's services for a set period and within the limits of the chosen plan.

## 2. Nature of TapTik's services

TapTik is a technology platform that helps restaurants, cafés and other businesses run their digital operations, present their products, and receive and manage orders.

Depending on the plan and the features available, the services may include:

1. Creating and managing a digital menu.
2. Showing products with prices, photos and descriptions.
3. Adding sizes, options and add-ons to products.
4. Receiving and managing online orders.
5. Creating and managing several branches from one main account.
6. Customising the menu's look and choosing a design.
7. Showing business and branch information and opening hours.
8. Controlling whether orders are accepted and which products are available.
9. Loyalty tools and promotions, where available.
10. Any additional features or services launched in the future.

TapTik may develop, improve, add or change features as operation and development require, with due regard to subscribers' rights and the platform's obligations.

## 3. Creating an account

When creating an account on TapTik, the merchant agrees to:

- Provide true, accurate and current information.
- Have the legal authority to create the account and manage the business, or the owner's authorisation to do so.
- Provide a valid email address that can receive notices.
- Keep the sign-in details confidential.
- Not share sign-in details with unauthorised people.
- Notify TapTik immediately of any unauthorised use of the account.
- Update the account information whenever it changes.

The merchant is responsible for all activity through their account, including activity by staff or anyone they gave access to.

TapTik may ask for additional information or documents to verify the merchant's identity or authority when needed.

## 4. Main account and branches

TapTik uses one main account per business. Through it, the merchant manages several branches of the same business from one dashboard.

The main account manages branches, users, permissions and settings. Each branch's details, menu and settings can be customised within the features of the plan.

The merchant agrees to:

- Make sure each branch's details are correct.
- Set the products and prices available in each branch.
- Manage the permissions of their staff and users.
- Follow up the orders of each branch.
- Stay within the maximum number of branches allowed by the plan.

The main account may not be used to manage independent businesses with no lawful ownership or management link, unless TapTik agrees.

## 5. Subscriptions and plans

TapTik offers subscription plans suited to businesses of different needs and sizes.

Each plan may include usage limits, such as:

- The number of branches.
- The number of products or menu items.
- The number of users and team accounts.
- The number of tables.
- The number of loyalty program customers.
- Any other limits shown in the plan.

Each plan's details, price and limits are shown on the website or inside the platform.

The merchant must stay within the limits of the chosen plan and may not exceed or work around them.

TapTik may change plans, prices or usage limits in the future. Subscribers will be notified of changes that affect their subscriptions, with due regard to existing legal and contractual obligations.

## 6. Subscription period, renewal and grace period

Renewal is manual, unless the merchant chooses to save their card for automatic renewal.

The merchant must renew the subscription and pay the fees due before the subscription ends or within the grace period.

The following applies:

1. The subscription starts on its activation date and lasts for the period of the plan.
2. When the subscription ends, TapTik gives the merchant a grace period of **7 calendar days**, starting the day after the end date.
3. During the grace period the account keeps working, but the subscription must be renewed to avoid the services stopping.
4. Reminders are sent before the subscription ends and after it, throughout the grace period (7 days after the end date), through:
   - notices shown in the dashboard;
   - emails to the user's registered email address.
5. If the subscription is not renewed and paid before the grace period ends, the account is suspended.
6. When the account is suspended, orders and loyalty services stop, and the menu may stop being shown to customers. Access to the dashboard remains available so that the merchant can renew.
7. The account and services are reactivated once the subscription is renewed and the fees are paid.

The merchant is responsible for following the subscription status and renewing on time. Not reading the reminders does not release the merchant from the obligation to renew.

## 7. Trial period

1. Every new account starts with a free trial of **7 days**, or the period TapTik sets and shows to the merchant at sign-up or in the dashboard.
2. During the trial, the features and limits of the chosen plan apply, unless TapTik states otherwise.
3. No fees are charged for the trial.
4. If the trial ends without a subscription, the grace period and suspension rules in clause 6 apply. Orders and loyalty services stop until the merchant subscribes, and the account data is kept.

## 8. Payment and fees

The merchant must pay the subscription fees according to the price, period and payment method shown when subscribing or renewing.

A subscription or renewal is complete once TapTik has received the amount due and confirmed that the payment succeeded.

Subscription prices or fees may change in the future under the platform's pricing policy. Subscribers will be notified of changes that affect their subscriptions.

After a subscription is activated, the merchant has no automatic right to a refund for the unused period. The exceptions are the cases in the refund and exchange policy published on the website, or where applicable law or a written agreement provides otherwise.

## 9. The merchant's responsibility for content and products

The merchant is fully responsible for all information and content they add or publish through the platform, including:

- Product names and descriptions.
- Prices, sizes and add-ons.
- Photos and visual material.
- Ingredients and nutritional information.
- Product availability and stock.
- Offers and discounts.
- Business and branch details.
- Opening hours and contact details.

The merchant must make sure this information is accurate and kept up to date.

The merchant is also responsible for the legality of the products and services they offer, for the quality and safety of their food products, and for the licences their business requires.

TapTik is not responsible for errors or losses caused by incorrect or outdated information entered by the merchant.

## 10. Orders and transactions

TapTik provides technical tools that let customers view the digital menu and send orders to the merchant.

The platform's role is limited to providing the technical means to show products and to pass on and manage orders.

The merchant is fully responsible for:

- Reviewing incoming orders.
- Accepting or refusing orders.
- Making sure products are available.
- Preparing and fulfilling orders.
- Setting preparation and delivery times.
- Handling customer complaints.
- Handling cancellations, exchanges and refunds.
- Honouring the prices and information shown to customers.

TapTik is not a party to the transaction between the merchant and the end customer. It is not responsible for product quality, order fulfilment or disputes arising from these transactions.

## 11. Payments between merchants and customers

TapTik is a technology platform for menus and orders. It is not a collection agent or financial intermediary that receives customers' payments on behalf of merchants.

Accordingly:

- TapTik does not receive the value of orders on behalf of restaurants or cafés.
- TapTik does not hold customers' money for merchants.
- Payments are made directly between the customer and the merchant, by the payment methods the merchant chooses.
- The merchant is responsible for collecting the value of orders and for managing payments, refunds and payment disputes with customers.

TapTik's responsibility is limited to providing the technical tools available on the platform. It bears no financial obligations arising from transactions between the merchant and customers.

## 12. Loyalty programs

TapTik provides tools to run loyalty programs. These include collecting points or stamps, setting rewards and their value, points expiry, and redeeming rewards at the cashier or through online orders.

Accordingly:

- The merchant alone is responsible to their customers for the terms of their loyalty program. This includes how points or stamps are earned, the value and validity of rewards, and any change to the program or its suspension.
- When a customer uses a reward through an order, the points or stamps needed are held on the order. They are deducted for good when the order is delivered, and returned if the order is cancelled, as recorded by the platform.
- The merchant must give customers the rewards they are entitled to under the program's terms.
- TapTik only provides the technical tool to record points and rewards. It is not a party to the loyalty program and has no financial or other obligation to the merchant's customers because of it.

## 13. Customer messages and notifications

The platform lets the merchant send messages and offers to their customers. These include manual messages, automatic messages to customers who have stopped visiting, and notifications on the loyalty card.

- These messages reach only customers who agreed to receive notifications on their card or who added the card to Google Wallet. The customer can turn them off at any time.
- Messages must relate to the merchant's business and offers, and must be accurate and not misleading.
- Messages may not be used for spam, sent unreasonably often, or carry content unrelated to the merchant's business.
- TapTik may limit the number or frequency of messages, and may turn off messaging when it is misused.

## 14. Acceptable use

The user must use TapTik for lawful business purposes and in line with these terms and conditions.

The user may not:

1. Use the platform for any unlawful activity.
2. Publish unlawful or misleading content, or content that infringes the rights of others.
3. Try to breach the platform or affect its security or performance.
4. Reverse-engineer the software or copy its components.
5. Try to access other users' accounts or data without authorisation.
6. Use the platform to send spam or unwanted content.
7. Sell, rent or share access to the account with unauthorised parties.
8. Exceed usage limits or work around the technical limits of the subscription.
9. Use the platform in a way that harms other users or the service's infrastructure.

TapTik may take appropriate action when it finds a breach, including restricting access, or suspending or ending the account under these terms.

## 15. Intellectual property

All intellectual property rights in the TapTik platform remain with TapTik or its licensors. This includes:

- Software and source code.
- Designs and templates.
- User interfaces.
- Trademarks and logos.
- Content and technical material.
- Databases and technical architecture.
- Features and software functions.

The merchant receives a limited, non-exclusive, non-transferable right to use the platform for the duration of their subscription and under these terms and conditions.

The platform may not be copied, resold, exploited or used to create derivative products without TapTik's prior written consent.

The merchant keeps the rights to the content, photos and data they upload. They grant TapTik a limited licence to use them as far as needed to provide the services and run the platform.

## 16. Data and privacy

TapTik respects the privacy of merchants, users and end customers, and takes appropriate measures to protect the data processed through the platform.

TapTik may collect and process the data needed to provide the services, including:

- Account and registration data.
- Business and branch data.
- Product and menu data.
- Order data and records.
- Customer data entered or collected through the platform.
- Technical data needed to run and secure the service.

Data is used to run the platform, provide the services and technical support, improve performance, protect accounts and meet legal obligations.

The merchant is responsible for the lawfulness of collecting their customers' data, entering it into the platform and using it, and for obtaining consent where the law requires it.

Personal data is processed under TapTik's privacy policy and applicable law, including Egypt's Personal Data Protection Law No. 151 of 2020, to the extent it applies.

## 17. Keeping data, and data requests after the subscription ends

TapTik keeps order records and the data linked to the merchant's account for as long as the merchant subscribes to and uses the platform.

When the subscription is cancelled or the account ends, the following applies:

1. The merchant may request a copy of their data and order records within **30 days of the cancellation of the subscription or the end of the account**.
2. The request must be made through TapTik's official contact channels.
3. The merchant must provide the information needed to verify their identity and authority to make the request.
4. The data is provided as technically possible and in the formats TapTik decides.
5. If no request is made within the 30 days, TapTik may delete the account's data and records from its systems.
6. Deletion does not apply to data that the law requires to be kept, or that must be kept for legitimate legal purposes, to the extent and for the time needed.

The merchant is responsible for making the data request within the set period.

## 18. Third-party services

Some TapTik features rely on external services, infrastructure or providers. These include hosting, databases, email, payment gateways, Google Wallet and other technical services.

For example, Google Wallet loyalty passes are subject to Google's terms and approval. Issuing or updating passes may be delayed or stopped by Google, which is outside TapTik's control. In that case the loyalty card stays available to the customer through its link on the website.

TapTik aims to choose suitable providers and to keep its technical integrations with them stable.

TapTik is not responsible for faults or interruptions caused directly by external services outside its control. It makes reasonable efforts to fix problems and to work with those providers where possible.

The use of any external service is subject to the terms and policies of its provider.

## 19. Availability, maintenance and updates

TapTik aims to provide stable, continuously available services, but does not guarantee that interruptions or technical faults will never occur.

Scheduled or urgent maintenance and updates may temporarily affect the availability of some services.

Where possible, TapTik aims to notify users of planned maintenance in advance.

TapTik is not responsible for interruptions caused by circumstances outside its control, including failures of internet or hosting providers, disasters or force majeure.

## 20. Suspending or ending use of the platform

TapTik may suspend the account, restrict some services or end the use of the platform in these cases:

- A breach of these terms and conditions.
- Use of the platform for unlawful activities.
- Providing misleading or false information.
- Trying to harm the security of the platform or its systems.
- Not renewing the subscription and paying the fees due after the grace period ends.
- Misusing the services or exceeding their limits.

Where possible, the merchant is notified of the breach and given a reasonable chance to remedy it before suspension or termination. The exception is a case that requires immediate action to protect the platform or its users, or to comply with the law.

The merchant may request to cancel their subscription through the available cancellation procedure.

Cancelling the subscription does not affect obligations that arose before the cancellation date, including outstanding financial or legal obligations.

## 21. Limitation of liability

To the fullest extent the law allows, TapTik is not liable for:

- Losses caused by incorrect data entered by the merchant.
- Orders not being fulfilled, or delays in preparing or delivering them.
- The quality or safety of products, or whether they match their description.
- Commercial disputes between the merchant and customers.
- Indirect losses, lost profits or lost business opportunities.
- Faults caused by third parties or circumstances outside TapTik's control.
- Unauthorised use of the account caused by the merchant's failure to protect their sign-in details.
- Any damage caused by the merchant not complying with these terms and conditions.

This clause does not aim to exclude any liability that cannot be excluded under applicable law.

## 22. Indemnity

The merchant is responsible, to the extent the law allows, for claims, damages or expenses that arise from their breach of these terms, their infringement of others' rights or their unlawful use of the platform.

This does not apply to damages caused by an error or failure on TapTik's part.

## 23. Changes to these terms

TapTik may change these terms and conditions from time to time to keep up with technical, operational or legal developments.

The updated version is published on the website or inside the platform, with the date of the last update.

Changes take effect from the date stated in them. Users are notified of material changes as the law and contractual obligations require.

Continuing to use the platform after changes take effect counts as accepting them, to the extent the law allows.

## 24. Governing law and disputes

These terms and conditions are governed by the laws in force in the Arab Republic of Egypt, unless otherwise lawfully agreed.

If a dispute arises about the use of the platform or the interpretation of these terms, both parties will first try to settle it amicably.

If an amicable settlement is not reached, the dispute goes to the competent courts under applicable law.

## 25. General

- If any clause of these terms is found invalid or unenforceable, the validity of the other clauses is not affected.
- TapTik not exercising any of its rights is not a waiver of that right.
- The merchant may not transfer their rights or obligations under these terms to another party without TapTik's consent, unless the law allows it.
- These terms and conditions are the main agreement governing the use of TapTik's services, together with the privacy policy and any additional agreements or annexes agreed.
- If the Arabic and English versions differ, the Arabic version prevails.

## 26. Contact and support

For enquiries, complaints, support or data requests, contact the TapTik team through the official contact channels published on the website.

**Website:** https://taptikapp.com

**Email:** Info@taptikapp.com

---

By using the TapTik platform, the user confirms that they have read, understood and agreed to these terms and conditions.`,
  privacy: `**Last updated: 14 December 2026**

This policy explains what data the TapTik platform handles, why, who sees it and how it is kept. Personal data is processed under Egypt's Personal Data Protection Law No. 151 of 2020, to the extent it applies.

## 1. Data we collect

**From the restaurant owner and their team:** name, email address, mobile number, business details such as the name, address, branches and logo, and subscription and payment details.

**From the restaurant's customers:**
- the name and mobile number a customer enters to place an order or join the loyalty card;
- the delivery address for delivery orders;
- the history of orders, points, stamps and rewards.

**Technical data:** operational data needed to secure and run the service, such as error logs and connection addresses. It is used to prevent abuse and fix faults.

## 2. What is kept on the customer's phone

A restaurant's customer does not need an account or a password. To make things easier, the customer's browser keeps on their own device:

- The link to their loyalty card, so the menu can show their balance and rewards.
- Links to the orders placed from the same device in the last 30 days, so they can follow and return to them.

This data stays on the customer's own device. The customer can delete it at any time by clearing the site's data in the browser settings.

## 3. Notifications and messages

- Loyalty card notifications are sent only after the customer turns them on from the card page. They can turn them off at any time.
- Card messages in Google Wallet reach only customers who added the card to their wallet.
- The restaurant sends these messages about its own offers and business only. TapTik does not use them to advertise for itself or for anyone else.

## 4. Why we collect data

We use data only to run the service:

- showing the menu;
- passing the order to the restaurant and following it;
- counting points and rewards;
- sending notifications the customer agreed to;
- sending reports and alerts to the restaurant owner;
- technical support;
- protecting accounts.

We do not sell data, and we do not share it with any third party for marketing.

## 5. Who sees the data

- Each restaurant sees only its own data and its own customers' data, never another restaurant's.
- The platform team sees subscription data and limited operational data for support and customer service.

## 6. Service providers

TapTik relies on external service providers to run the platform. Each sees data only as far as needed to provide its service:

- **Vercel:** hosting and running the website.
- **Supabase:** the database where the platform's data is kept.
- **Sentry:** monitoring technical errors so they can be fixed.
- **The email provider:** sending emails such as alerts and reports.
- **Google (Google Wallet and its notification service):** issuing loyalty passes in the wallet, and delivering notifications to Android devices. Apple delivers notifications to iPhones.
- **Paymob:** processing subscription payments made online. TapTik does not keep card details. If a merchant chooses to save their card for automatic renewal, Paymob keeps only a token that represents it.

Some of this data may be processed on servers outside the Arab Republic of Egypt, by providers that apply suitable protection standards.

## 7. Retention and deletion

We keep data for as long as the subscription lasts. After the subscription is cancelled or the account ends, the merchant may request a copy of their data within 30 days. After that, TapTik may delete it, except what the law requires us to keep, as set out in the terms and conditions.

## 8. Your rights

You can ask for a copy of your data, or for it to be corrected or deleted. A restaurant's customer can ask the restaurant itself, or contact us directly.

## 9. Contact

For any request about data: **Info@taptikapp.com**

**Website:** https://taptikapp.com

If the Arabic and English versions of this policy differ, the Arabic version prevails.`,
  refunds: `**Last updated: 14 December 2026**

This policy explains when a merchant can get back what they paid for a TapTik subscription, and how. It completes the terms and conditions, in particular clauses 6, 7 and 8.

## 1. Nature of the service

TapTik is a digital subscription paid in advance for each period. It includes the digital menu, orders and loyalty programs, depending on the plan chosen. No commission is charged on orders, and the subscription price covers the use of the service for the whole paid period.

## 2. Trial period

The trial period is free. Nothing is charged for it, so there is nothing to refund.

## 3. Renewal

- **Renewal is manual:** at the end of each period, the merchant renews the subscription themselves and pays for the new period. No amount is charged unless the merchant pays it themselves.
- **Automatic renewal** happens only if the merchant chooses to save their card for it. The new period is then charged to the saved card in the three days before the subscription ends.
- **Stopping automatic renewal:** the merchant can ask at any time to stop automatic renewal and delete the saved card, by contacting us before the charge date.
- Reminders are sent before the subscription ends and after it, throughout the grace period (7 days), in the dashboard and by email.

## 4. Cancellation

- The merchant can stop subscribing at any time, with no penalty and no minimum term.
- When they stop, the service continues until the end of the paid period. After that, the grace period and suspension rules in clause 6 of the terms and conditions apply.
- An amount paid for a period that has already started is not refunded, except in the cases in section 5.

## 5. Refund cases

The merchant is entitled to a refund in these cases:

1. **Paid but not activated:** if the merchant paid and their subscription was not activated, the full amount is refunded.
2. **Material defect:** the merchant can ask for a full refund within 14 days of the first payment, if both of these apply:
   - the service has a material defect that prevents them from using it;
   - we could not fix it.
3. **Duplicate or wrong charge:** if the same amount was paid more than once, or an amount was charged by mistake, the extra amount is refunded in full.
4. **Unwanted automatic renewal:** if the renewal was charged to the saved card and the merchant asks for a refund before the new period starts, it is refunded in full and automatic renewal is stopped.

## 6. Changing plans

- **Upgrading to a higher plan:** takes effect at once. The merchant pays the price difference for the remaining days of the current period only, and the subscription end date stays the same.
- **Moving to a lower plan:** takes effect at once, and the new price applies from the next renewal. The price difference for the current period is not refunded.
- The service is digital and includes no physical goods to exchange, so the exchange available is a change of plan.

## 7. Refund method and timing

- Refunds are made by the same payment method within 14 working days of the request being accepted.
- If payment was by bank transfer or mobile wallet, the refund goes to the same account or wallet the payment came from.
- The amount may take longer to appear in the merchant's account, depending on the bank or payment provider.

## 8. How to make a request

The merchant sends the request to **Info@taptikapp.com**, including:

- The business name and the email address it is registered with.
- The payment reference, or its date and amount.
- The reason for the request.

We reply within 3 working days.

## 9. Restaurant customers' orders

This policy covers only the merchant's subscription to TapTik. Refunds or exchanges for orders placed by the restaurant's customers are the restaurant's responsibility under its own policy, as set out in clauses 10 and 11 of the terms and conditions.

**Website:** https://taptikapp.com

If the Arabic and English versions of this policy differ, the Arabic version prevails.`,
};

export async function defaultLegalText(kind: LegalKind, locale: string): Promise<string> {
  const app = await productName(locale);
  const text = (locale === 'en' ? EN : AR)[kind];
  return text.replace(/\{app\}/g, app);
}
