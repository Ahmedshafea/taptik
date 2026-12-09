import { productName } from './product';

/**
 * Built-in terms, privacy and refund text, shown until the platform admin writes
 * their own from the landing page console. A shop pays every month and guests hand
 * over a name and a phone number, so neither page may be a 404 while the admin
 * has not got round to writing one. The admin's own text always wins.
 */
export type LegalKind = 'terms' | 'privacy' | 'refunds';

const AR: Record<LegalKind, string> = {
  terms: `الخدمة
{app} خدمة اشتراك شهرية للمطاعم والكافيهات: منيو إلكتروني بكود QR، واستقبال طلبات، وبرامج ولاء حسب الباقة المختارة. الاشتراك شهري ويُدفع مقدماً، وبدون عمولة على الطلبات.

التجربة والتفعيل
يبدأ الحساب بتجربة مجانية على الباقة اللي تختارها. بعد انتهاء التجربة أو المدة المدفوعة يتوقف استقبال الطلبات لحد ما يتم التجديد، وبياناتك كلها محفوظة.

الأسعار والتغيير
السعر المعروض في صفحة الأسعار وقت التجديد هو السعر الساري. أي تغيير في السعر بنعلنه قبل موعد التجديد، ومش بيسري على مدة مدفوعة بالفعل.

الإلغاء
تقدر تلغي في أي وقت بعدم التجديد. مفيش غرامة ومفيش التزام بمدة. بعد انتهاء المدة المدفوعة (وفترة السماح إن وجدت) يتوقف استقبال الطلبات ويفضل المنيو ظاهر حسب إعداد المنصة.

مسؤوليتك
أنت مسؤول عن دقة الأسعار والأصناف والصور في منيوك، وعن الالتزام بقوانين بلدك في البيع والتوصيل. الخدمة مقدمة كما هي، وبنعمل على تشغيلها باستمرار لكن مش بنضمن إنقطاعها أبداً.

التواصل
لأي استفسار أو مشكلة في الاشتراك، كلّمنا على الرقم الموجود في صفحة الاشتراك داخل حسابك.`,
  privacy: `البيانات اللي بنجمعها
من صاحب المطعم: الاسم، البريد الإلكتروني، رقم الموبايل، وبيانات المحل زي الاسم والعنوان والفروع.
من عملاء المطعم: الاسم ورقم الموبايل اللي بيدخله العميل عشان يطلب أو ينضم لكارت الولاء، وسجل الطلبات والنقاط.

ليه بنجمعها
لتشغيل الخدمة: عرض المنيو، توصيل الطلب للمطعم، حساب النقاط والمكافآت، وإرسال تقرير يومي لصاحب المطعم. مش بنبيع البيانات ومش بنشاركها مع طرف تالت لأغراض تسويقية.

مين يشوف إيه
كل مطعم بيشوف بياناته وبيانات عملائه بس. فريق المنصة بيشوف بيانات الاشتراك وبيانات تشغيلية محدودة لخدمة العملاء والدعم.

الاحتفاظ والحذف
بنحتفظ بالبيانات طول مدة الاشتراك. لو طلبت حذف حسابك، بنحذف بيانات المحل خلال مدة معقولة، ما عدا اللي القانون بيلزمنا نحتفظ بيه.

حقوقك
تقدر تطلب نسخة من بياناتك أو تصحيحها أو حذفها بالتواصل معنا من صفحة الاشتراك داخل حسابك.

التواصل
لأي طلب متعلق بالبيانات، كلّمنا على الرقم الموجود في صفحة الاشتراك.`,
  refunds: `طبيعة الخدمة
{app} خدمة اشتراك شهرية مدفوعة مقدماً: منيو إلكتروني وطلبات وبرامج ولاء حسب الباقة المختارة. مفيش عمولة على الطلبات، والسعر بيغطي استخدام الخدمة خلال المدة المدفوعة.

قبل التفعيل
لو دفعت وما اتشغّلش حسابك، بنرد المبلغ كامل.

أول 14 يوم
لو فيه عيب جوهري في الخدمة بيمنعك من استخدامها وإحنا مش قادرين نصلحه، تقدر تطلب استرداد كامل خلال 14 يوم من أول دفعة.

بعد كده
الاشتراك الشهري مش بيترد بعد استهلاك المدة. أي مبلغ مدفوع لمدة لسه ما بدأتش يتحول رصيد للمدة الجديدة، أو يترد لو طلبت ده قبل بداية المدة.

التجديد والإلغاء
الاشتراك بيتجدد في نهاية كل مدة. لو مش عايز تجدد، بلّغنا قبل موعد التجديد بـ 48 ساعة على الأقل. مفيش غرامة على الإلغاء ومفيش التزام بمدة.

تغيير الباقة
لو نزلت لباقة أرخص، التغيير بيسري من أول مدة جديدة والفرق المدفوع لمدة لسه ما بدأتش يتحول رصيد. لو طلعت لباقة أغلى، بتدفع الفرق.

الاستبدال
الخدمة رقمية ومفيش فيها سلع تتبدل، فالاستبدال المتاح هو تغيير الباقة أو ترحيل المبلغ رصيد.

طريقة الاسترداد
بنرد بنفس وسيلة الدفع خلال 14 يوم عمل من قبول الطلب. لو الدفع كان بتحويل بنكي، بنرد على نفس الحساب اللي حوّلت منه.

إزاي تطلب استرداد
كلّمنا على بيانات التواصل الموجودة أسفل الصفحة، وابعت اسم المحل ورقم الحساب أو رقم عملية الدفع.`,
};

const EN: Record<LegalKind, string> = {
  terms: `The service
{app} is a monthly subscription for restaurants and cafes: a digital menu with a QR code, order taking, and loyalty programmes depending on the plan you choose. The subscription is monthly, paid in advance, with no commission on orders.

Trial and activation
Every account starts on a free trial of the plan you pick. When the trial or the paid period ends, ordering stops until the subscription is renewed. Your data is kept.

Prices and changes
The price shown on the pricing page at renewal time is the price that applies. We announce a price change before the renewal date, and it never applies to a period already paid for.

Cancelling
You can stop at any time by not renewing. There is no penalty and no minimum term. After the paid period (and any grace days) ordering stops, and the menu stays visible only if the platform is configured that way.

Your responsibility
You are responsible for the accuracy of the prices, items and photos on your menu, and for following the laws of your country on selling and delivery. The service is provided as it is: we work to keep it running, but we cannot promise it never stops.

Contact
For any question or subscription problem, use the number on the subscription page inside your account.`,
  privacy: `What we collect
From the shop owner: name, email address, mobile number, and shop details such as name, address and branches.
From the shop's guests: the name and mobile number a guest enters to order or to join a loyalty card, and their order and points history.

Why we collect it
To run the service: show the menu, pass the order to the shop, count points and rewards, and send the owner a daily report. We do not sell the data and we do not share it with third parties for marketing.

Who sees what
Each shop sees only its own data and its own guests. The platform team sees subscription data and limited operational data for support.

Keeping and deleting
We keep the data for as long as the subscription runs. If you ask us to delete your account, we delete the shop's data within a reasonable period, except what the law requires us to keep.

Your rights
You can ask for a copy of your data, ask us to correct it, or ask us to delete it, by contacting us from the subscription page inside your account.

Contact
For any data request, use the number on the subscription page.`,
  refunds: `The service
{app} is a monthly subscription paid in advance: a digital menu, orders and loyalty programmes depending on the plan you choose. There is no commission on orders, and the price covers using the service for the paid period.

Before activation
If you paid and your account was never activated, we refund the full amount.

The first 14 days
If a serious fault in the service stops you using it and we cannot fix it, you can ask for a full refund within 14 days of the first payment.

After that
A monthly subscription is not refunded once the period has been used. Money paid for a period that has not started yet is carried as credit to the next period, or refunded if you ask before that period begins.

Renewal and cancelling
The subscription renews at the end of each period. If you do not want to renew, tell us at least 48 hours before the renewal date. There is no cancellation fee and no minimum term.

Changing plan
Moving to a cheaper plan takes effect from the next period, and money already paid for a period that has not started is carried as credit. Moving to a dearer plan means paying the difference.

Exchanges
The service is digital and has no goods to exchange, so the exchange available is changing the plan or carrying the amount as credit.

How a refund is paid
We refund to the same payment method within 14 working days of approving the request. If you paid by bank transfer, we refund to the account you transferred from.

How to ask
Use the contact details at the bottom of this page, and send the shop name plus the account or payment reference.`,
};

export async function defaultLegalText(kind: LegalKind, locale: string): Promise<string> {
  const app = await productName(locale);
  const text = (locale === 'en' ? EN : AR)[kind];
  return text.replace(/\{app\}/g, app);
}
