import { getCardByCode } from '@/lib/repo';
import { appBaseUrl, getWalletState, publicBaseUrl } from '@/lib/wallet/config';
import { buildLoyaltyObject, buildSaveJwtClaims, saveUrlFor } from '@/lib/wallet/builders';
import { signJwtRs256 } from '@/lib/wallet/jwt';
import { heroImageUrl, programClassBody, syncProgramClass } from '@/lib/wallet/sync';
import { one } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The "Add to Google Wallet" target: builds the LoyaltyObject, signs the save
 * JWT with the service account (RS256) and redirects to Google's save URL.
 * The object is embedded in the token, so saving also works when the earlier
 * API push has not gone through yet.
 */
export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get('code') ?? '';
  const state = await getWalletState();

  if (!state.configured) {
    return Response.json(
      { error: 'not_configured', message: 'محفظة Google مش متظبطة. لازم Issuer ID ومفتاح حساب الخدمة الأول.' },
      { status: 409 }
    );
  }

  // a localhost base means no heroImage (heroImageUrl gets null); the save still works
  const base = publicBaseUrl();

  const found = code ? await getCardByCode(code) : null;
  if (!found) return Response.json({ error: 'card_not_found' }, { status: 404 });

  const { card, customer, program, merchant } = found;
  const object = buildLoyaltyObject({
    issuerId: state.config.issuerId,
    program: {
      id: program.id,
      name: program.name,
      type: program.type,
      background_color: program.background_color,
      text_color: program.text_color,
      reward_title: program.reward_title,
      stamps_required: program.stamps_required,
      reward_cost_points: program.reward_cost_points,
      slug: program.slug,
    },
    merchant: {
      id: merchant.id,
      name: merchant.name,
      country: merchant.country,
      currency: merchant.currency,
    },
    card: {
      id: card.id,
      card_number: card.card_number,
      card_code: card.card_code ?? code,
      points: card.points,
      stamps: card.stamps,
      customer_name: customer.full_name,
    },
    heroImageUrl: heroImageUrl(
      base,
      {
        id: program.id,
        name: program.name,
        type: program.type,
        background_color: program.background_color,
        text_color: program.text_color,
        reward_title: program.reward_title,
        stamps_required: program.stamps_required,
        reward_cost_points: program.reward_cost_points,
        slug: program.slug,
      },
      { id: card.id, card_number: card.card_number, card_code: card.card_code ?? code, points: card.points, stamps: card.stamps, customer_name: customer.full_name }
    ),
  });

  // the card's program needs its class at Google. A program made with the shop at sign-up
  // (or before Wallet was set up) may have none: make it now, and also send it inside the
  // token, so Google makes it itself if that call did not go through.
  // (only then: the token travels in the address, so it stays short when the class is there)
  const classState = await one<{ wallet_class_status: string | null }>('select wallet_class_status from programs where id = ?', [program.id]);
  let classReady = classState?.wallet_class_status === 'synced';
  if (base && !classReady) classReady = (await syncProgramClass(merchant.id, program.id).catch(() => ({ ok: false }))).ok;
  const loyaltyClass = base && !classReady ? await programClassBody(merchant.id, program.id, base).catch(() => null) : null;

  const claims = buildSaveJwtClaims({
    clientEmail: state.config.serviceAccount.client_email,
    object,
    loyaltyClass,
    origins: [new URL(appBaseUrl()).origin],
  });
  const jwt = signJwtRs256(claims, state.config.serviceAccount.private_key);

  return Response.redirect(saveUrlFor(jwt), 302);
}
