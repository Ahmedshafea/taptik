import { Send } from 'lucide-react';
import { waSendLink, type WaOrder } from '@/lib/whatsapp-order';

const GREEN = '#25D366';

/**
 * "Send the order on WhatsApp": opens the guest's WhatsApp on the shop's chat with
 * the order written in.
 * The colours are WhatsApp's own, whatever the menu's theme, so the guest knows where it goes.
 */
export function WhatsAppCard({ order, chat, labels }: { order: WaOrder; chat: string; labels: { send: string; hint: string } }) {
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
    </section>
  );
}
