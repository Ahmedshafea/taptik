/**
 * The exact JSON bodies sent to the Google Wallet API. Pure functions, so the
 * tests can print and inspect them without any network.
 *
 * Field names follow the current reference:
 *   https://developers.google.com/wallet/reference/rest/v1/loyaltyclass
 *   https://developers.google.com/wallet/reference/rest/v1/loyaltyobject
 */

export interface WalletProgram {
  id: string;
  name: string;
  type: string;
  background_color: string;
  text_color: string;
  reward_title: string | null;
  stamps_required: number | null;
  reward_cost_points: number;
  slug: string | null;
}

export interface WalletMerchant {
  id: string;
  name: string;
  country: string;
  currency: string;
}

export interface WalletCard {
  id: string;
  card_number: string;
  card_code: string;
  points: number;
  stamps: number;
  customer_name: string;
}

export function classIdFor(issuerId: string, programId: string): string {
  return `${issuerId}.program_${programId}`;
}

export function objectIdFor(issuerId: string, cardId: string): string {
  return `${issuerId}.card_${cardId}`;
}

function contentDescription(language: string, value: string) {
  return { defaultValue: { language, value } };
}

export function buildLoyaltyClass(input: {
  issuerId: string;
  program: WalletProgram;
  merchant: WalletMerchant;
  logoUrl: string;
  joinUrl: string | null;
}): Record<string, unknown> {
  const { issuerId, program, merchant } = input;
  const body: Record<string, unknown> = {
    id: classIdFor(issuerId, program.id),
    issuerName: merchant.name,
    programName: program.name,
    programLogo: {
      sourceUri: { uri: input.logoUrl },
      contentDescription: contentDescription('ar', merchant.name),
    },
    hexBackgroundColor: program.background_color,
    // a class must be written as underReview (or draft); Google moves it to
    // approved on its own, and a draft class cannot be used to create objects
    reviewStatus: 'UNDER_REVIEW',
  };

  if (merchant.country && merchant.country.length === 2) body.countryCode = merchant.country.toUpperCase();

  const reward = program.reward_title?.trim();
  if (reward) body.textModulesData = [{ header: 'المكافأة', body: reward, id: 'reward' }];

  if (input.joinUrl) {
    body.linksModuleData = { uris: [{ uri: input.joinUrl, description: 'صفحة البرنامج' }] };
  }

  return body;
}

/** What the wallet shows on the card face: stamps read "6 / 9", points read the balance. */
export function loyaltyPointsFor(program: WalletProgram, card: WalletCard) {
  if (program.type === 'stamps') {
    const total = program.stamps_required ?? 0;
    const count = card.stamps;
    const label = total > 0 ? `${count} / ${total}` : String(count);
    return { label: label.slice(0, 9), balance: { int: count } };
  }
  return { label: 'نقاط', balance: { int: card.points } };
}

export function buildLoyaltyObject(input: {
  issuerId: string;
  program: WalletProgram;
  merchant: WalletMerchant;
  card: WalletCard;
  heroImageUrl: string | null;
}): Record<string, unknown> {
  const { issuerId, program, card } = input;
  const body: Record<string, unknown> = {
    id: objectIdFor(issuerId, card.id),
    classId: classIdFor(issuerId, program.id),
    state: 'ACTIVE',
    accountName: card.customer_name,
    accountId: card.card_number,
    loyaltyPoints: loyaltyPointsFor(program, card),
    barcode: {
      type: 'QR_CODE',
      value: card.card_code,
      alternateText: card.card_number,
    },
  };

  if (input.heroImageUrl) {
    body.heroImage = {
      sourceUri: { uri: input.heroImageUrl },
      contentDescription: contentDescription('ar', `${card.customer_name} - ${program.name}`),
    };
  }

  const reward = program.reward_title?.trim();
  if (reward) body.textModulesData = [{ header: 'المكافأة', body: reward, id: 'reward' }];

  return body;
}

/**
 * The body of updateWalletPass: only the fields that move. `heroImage: null`
 * clears an image that is no longer valid (for example when the base URL stops
 * being public), which is how the PATCH API removes a field.
 */
export function buildObjectPatch(input: {
  program: WalletProgram;
  card: WalletCard;
  heroImageUrl: string | null;
  hadHeroImage: boolean;
}): Record<string, unknown> {
  const patch: Record<string, unknown> = {
    loyaltyPoints: loyaltyPointsFor(input.program, input.card),
    accountName: input.card.customer_name,
  };

  if (input.heroImageUrl) {
    patch.heroImage = {
      sourceUri: { uri: input.heroImageUrl },
      contentDescription: contentDescription('ar', `${input.card.customer_name} - ${input.program.name}`),
    };
  } else if (input.hadHeroImage) {
    patch.heroImage = null;
  }

  return patch;
}

/** Save link payload: https://developers.google.com/wallet/retail/loyalty-cards/use-cases/jwt */
export function buildSaveJwtClaims(input: {
  clientEmail: string;
  object: Record<string, unknown>;
  /** the program's class: Google makes it from here if it has none yet, so the save never fails on it */
  loyaltyClass?: Record<string, unknown> | null;
  origins: string[];
  issuedAt?: number;
}): Record<string, unknown> {
  const iat = input.issuedAt ?? Math.floor(Date.now() / 1000);
  return {
    iss: input.clientEmail,
    aud: 'google',
    typ: 'savetowallet',
    iat,
    origins: input.origins,
    payload: input.loyaltyClass ? { loyaltyClasses: [input.loyaltyClass], loyaltyObjects: [input.object] } : { loyaltyObjects: [input.object] },
  };
}

export function saveUrlFor(jwt: string): string {
  return `https://pay.google.com/gp/v/save/${jwt}`;
}
