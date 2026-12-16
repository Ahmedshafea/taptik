import { MessageCircle, Send } from 'lucide-react';
import { waSendLink, type WaOrder } from '@/lib/whatsapp-order';

const GREEN = '#25D366';
const DARK = '#075E54';
const CHAT_BG = '#E7DED6';

/**
 * "Send the order on WhatsApp": a preview of the message as the shop will get it,
 * and the button that opens the guest's WhatsApp on the shop's chat with it written in.
 * The colours are WhatsApp's own, whatever the menu's theme, so the guest knows where it goes.
 */
export function WhatsAppCard({ order, chat, shopName, labels }: { order: WaOrder; chat: string; shopName: string; labels: { send: string; hint: string; preview: string } }) {
  return (
    <section className="no-print mx-4 mt-4" data-testid="wa-order">
      <a
        href={waSendLink(chat, order)}
        target="_blank"
        rel="noopener noreferrer"
        className="flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-base font-bold text-white shadow-sm transition active:scale-[.99]"
        style={{ backgroundColor: GREEN }}
        data-testid="wa-send"
      >
        <Send className="h-5 w-5" />
        {labels.send}
      </a>
      <p className="mt-1.5 text-center text-[11px] opacity-70">{labels.hint}</p>

      <div className="mt-3 overflow-hidden rounded-3xl border" style={{ borderColor: `${GREEN}55` }} dir="rtl" aria-label={labels.preview}>
        <div className="flex items-center gap-3 px-4 py-3 text-white" style={{ backgroundColor: GREEN }}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/25">
            <MessageCircle className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold">{shopName}</span>
            <span className="block text-[11px] opacity-90">WhatsApp</span>
          </span>
        </div>
        <div className="px-3 py-4" style={{ backgroundColor: CHAT_BG }}>
          <div className="me-6 rounded-2xl rounded-ss-sm bg-white px-4 py-3 text-[13px] leading-6 text-neutral-800 shadow-sm" data-testid="wa-preview">
            <p className="font-bold" style={{ color: DARK }}>{order.title}</p>
            <p className="text-[12px] text-neutral-500">رقم الطلب {order.number}</p>
            <ul className="mt-1.5">
              {order.lines.map((line, index) => (
                <li key={index}>
                  {line.qty ? <span className="num">{line.qty}× </span> : null}
                  {line.name}
                  {line.amount ? <span className="text-neutral-500"> — <span className="num">{line.amount}</span></span> : null}
                  {line.detail ? <span className="block text-[11px] text-neutral-500">{line.detail}</span> : null}
                </li>
              ))}
            </ul>
            <div className="my-2 border-t border-neutral-200" />
            {order.totals.map((total) => (
              <p key={total.label} className={total.strong ? 'font-bold' : 'text-neutral-600'} style={total.strong ? { color: DARK } : undefined}>
                {total.label}: <span className="num">{total.amount}</span>
              </p>
            ))}
            <div className="mt-2 text-[12px] text-neutral-600">
              {order.place.map((line) => <p key={line}>{line}</p>)}
              {order.note ? <p>📝 {order.note}</p> : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
