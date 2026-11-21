/**
 * M10.3 — the one provider registry for external social platforms.
 *
 * This module is the single source of truth for platform identity: official
 * name, brand mark colour, what the platform's own API is documented to do,
 * and where BizConnect's own connector for it stands. Nothing else in the app
 * may re-declare these platforms; the Business Inbox channel type in
 * `src/lib/domain/types.ts` stays a *message origin* label and is deliberately
 * separate from a *connection*, which is why `inboxChannel` below only records
 * which channel the same platform appears on.
 *
 * Two independent axes are described here, and they must never be conflated:
 *
 *   `capabilities[].support` — what the platform's official API allows for a
 *   business account, as documented by that platform's own developer docs.
 *
 *   `stage` — how far BizConnect's own connector for this platform has got.
 *   Every entry is `beta` or `coming-soon` because this build ships no OAuth
 *   app, no credentials and no hosted token storage, so no platform is wired
 *   end to end. A platform with a perfect official API is still not connected
 *   here, and the UI has to say so.
 *
 * Claims are kept at the altitude the official documentation supports: no
 * endpoint names, permission strings, rate limits or pricing tiers are quoted,
 * because inventing those would be exactly the kind of false integration claim
 * this milestone forbids. `docsUrl` values are the platforms' official
 * developer documentation.
 */

import type { Platform } from "../domain/types";

/* ------------------------------------------------------------------ */
/* Ids and labels                                                      */
/* ------------------------------------------------------------------ */

export type SocialProviderId =
  | "instagram"
  | "whatsapp"
  | "facebook"
  | "youtube"
  | "linkedin"
  | "x";

export const SOCIAL_PROVIDER_IDS: SocialProviderId[] = [
  "instagram",
  "whatsapp",
  "facebook",
  "youtube",
  "linkedin",
  "x",
];

/** Narrows an untrusted string (a URL param, a stored row) to a known provider. */
export function isSocialProviderId(value: unknown): value is SocialProviderId {
  return (
    typeof value === "string" &&
    (SOCIAL_PROVIDER_IDS as string[]).includes(value)
  );
}

export type SocialCapabilityId = "messaging" | "publishing" | "analytics";

export const SOCIAL_CAPABILITY_LABELS: Record<SocialCapabilityId, string> = {
  messaging: "Messaging",
  publishing: "Publishing",
  analytics: "Analytics",
};

/**
 * What the platform itself allows. This is a statement about the platform's
 * official API, never a statement that BizConnect can do it today.
 *
 *   documented — an official API covers this for a normal business account.
 *   restricted — it exists, but only behind extra approval or a paid tier.
 *   none       — the platform documents no API for this at all.
 */
export type PlatformApiSupport = "documented" | "restricted" | "none";

export const PLATFORM_API_SUPPORT_LABELS: Record<PlatformApiSupport, string> = {
  documented: "Official API",
  restricted: "Needs extra approval",
  none: "No official API",
};

/**
 * How far BizConnect's own connector has got.
 *
 *   beta        — being built now; the surfaces around it are already shaped
 *                 for this platform, but there is still no working sign-in.
 *   coming-soon — not started; listed so the plan is visible, nothing more.
 */
export type SocialStage = "beta" | "coming-soon";

export const SOCIAL_STAGE_LABELS: Record<SocialStage, string> = {
  beta: "Beta",
  "coming-soon": "Coming soon",
};

/* ------------------------------------------------------------------ */
/* Shape                                                              */
/* ------------------------------------------------------------------ */

export interface SocialCapability {
  id: SocialCapabilityId;
  support: PlatformApiSupport;
  /** One honest sentence about what the platform's API does here. */
  note: string;
}

export interface SocialProvider {
  id: SocialProviderId;
  /** The platform's own name, spelled the way the platform spells it. */
  name: string;
  blurb: string;
  /** The account type the platform requires before any of this is possible. */
  accountRequirement: string;
  stage: SocialStage;
  /** Why this stage, in terms of what BizConnect has or has not built. */
  stageNote: string;
  capabilities: SocialCapability[];
  /** What a real, authorised connection would make possible. Future tense. */
  enablementPreview: string[];
  /** Official developer documentation for the platform. */
  docsUrl: string;
  /** Brand colour used for the mark; never a status colour. */
  color: string;
  /** Channel this platform appears on inside the Business Inbox, if any. */
  inboxChannel?: Platform;
}

/* ------------------------------------------------------------------ */
/* Registry                                                           */
/* ------------------------------------------------------------------ */

export const SOCIAL_PROVIDERS: SocialProvider[] = [
  {
    id: "instagram",
    name: "Instagram",
    blurb: "Posts, Reels and Stories, plus the DMs customers send first.",
    accountRequirement:
      "An Instagram Business or Creator account linked to a Facebook Page.",
    stage: "beta",
    stageNote:
      "BizConnect's inbox already models Instagram enquiries, so this connector is the next one to build. The sign-in itself does not exist yet.",
    capabilities: [
      {
        id: "publishing",
        support: "documented",
        note: "Instagram's Graph API covers publishing media for business accounts.",
      },
      {
        id: "messaging",
        support: "restricted",
        note: "Direct messages come through the Instagram messaging product, which is granted per app after review.",
      },
      {
        id: "analytics",
        support: "documented",
        note: "Insights for professional accounts cover the account and individual media.",
      },
    ],
    enablementPreview: [
      "Real customer DMs land in the Business Inbox instead of the simulated demo thread.",
      "An approved reply is recorded against the actual conversation it answers.",
      "Reach and profile insights sit next to leads and revenue in one place.",
    ],
    docsUrl: "https://developers.facebook.com/docs/instagram-api",
    color: "#E4405F",
    inboxChannel: "instagram",
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    blurb: "The channel customers expect a shop to answer on, one message at a time.",
    accountRequirement:
      "A WhatsApp Business Account on a number you own, with the business verified.",
    stage: "beta",
    stageNote:
      "WhatsApp enquiries are already a modelled inbox channel, but BizConnect has no registered business, no number and no approved message templates.",
    capabilities: [
      {
        id: "messaging",
        support: "documented",
        note: "The WhatsApp Business Platform documents sending and receiving messages for a business number.",
      },
      {
        id: "publishing",
        support: "none",
        note: "There is no API that publishes to a WhatsApp profile; broadcast-style messages run through approved templates.",
      },
      {
        id: "analytics",
        support: "restricted",
        note: "Per-message status comes back with the conversation; wider reporting lives in Business Manager.",
      },
    ],
    enablementPreview: [
      "Inbound WhatsApp messages appear in the same inbox as every other channel.",
      "One reply view across DMs, WhatsApp and the website chat.",
      "Response times become measurable because the real timestamps arrive.",
    ],
    docsUrl: "https://developers.facebook.com/docs/whatsapp",
    color: "#25D366",
    inboxChannel: "whatsapp",
  },
  {
    id: "facebook",
    name: "Facebook",
    blurb: "Your Page, its posts and the messages people leave on it.",
    accountRequirement:
      "A Facebook Page you manage, plus an app approved for the Page permissions.",
    stage: "beta",
    stageNote:
      "Page enquiries are a modelled inbox channel. Page access needs an app that has passed Meta's review, which this build does not have.",
    capabilities: [
      {
        id: "publishing",
        support: "documented",
        note: "The Pages product in the Graph API covers publishing posts to a Page you manage.",
      },
      {
        id: "messaging",
        support: "restricted",
        note: "Page conversations use the Messenger product, which is opened to an app after review.",
      },
      {
        id: "analytics",
        support: "documented",
        note: "Page insights cover the Page and its published posts.",
      },
    ],
    enablementPreview: [
      "Page comments and messages are triaged in the Business Inbox.",
      "A post drafted in BizConnect publishes to the Page instead of being copied out by hand.",
      "Page growth is tracked beside the enquiries it produces.",
    ],
    docsUrl: "https://developers.facebook.com/docs/graph-api",
    color: "#1877F2",
    inboxChannel: "facebook",
  },
  {
    id: "youtube",
    name: "YouTube",
    blurb: "Long-form and Shorts, with the comments that turn into enquiries.",
    accountRequirement:
      "A Google account with a channel, and an OAuth consent screen cleared through Google's verification.",
    stage: "coming-soon",
    stageNote:
      "Not started. Video uploads and channel verification are a different shape of work from the inbox connectors, so they sit behind the Meta trio.",
    capabilities: [
      {
        id: "publishing",
        support: "documented",
        note: "The YouTube Data API covers uploading and managing videos on a channel.",
      },
      {
        id: "analytics",
        support: "documented",
        note: "A separate YouTube reporting API covers channel and video metrics.",
      },
      {
        id: "messaging",
        support: "none",
        note: "Channels have no direct-message API; comment threads are the closest thing to a conversation.",
      },
    ],
    enablementPreview: [
      "Uploads scheduled in BizConnect would go out to the channel.",
      "Comment threads that ask about a product would surface as leads.",
      "Watch-time and subscriber trends beside the sales they influenced.",
    ],
    docsUrl: "https://developers.google.com/youtube",
    color: "#FF0000",
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    blurb: "Company updates and the professional audience that reads them.",
    accountRequirement:
      "A LinkedIn organisation Page you administer, plus an app approved for the sharing products.",
    stage: "coming-soon",
    stageNote:
      "Not started. Posting to a member profile is straightforward; posting to an organisation Page needs product access BizConnect has not applied for.",
    capabilities: [
      {
        id: "publishing",
        support: "restricted",
        note: "Sharing as a member is open through the API; posting to an organisation Page needs approved product access.",
      },
      {
        id: "analytics",
        support: "restricted",
        note: "Page statistics arrive with the same approved products, not with a basic app.",
      },
      {
        id: "messaging",
        support: "none",
        note: "LinkedIn does not open its private messaging to third-party apps for ordinary businesses.",
      },
    ],
    enablementPreview: [
      "One composer for the company Page, scheduled with the rest of the calendar.",
      "Page visitors from a campaign attributed to the enquiry they eventually sent.",
      "Follower and engagement trends without exporting them by hand.",
    ],
    docsUrl: "https://developer.linkedin.com",
    color: "#0A66C2",
  },
  {
    id: "x",
    name: "X",
    blurb: "Public posts, replies and the announcements people reply to.",
    accountRequirement:
      "A developer app on an X API access tier that allows writing, with user-authorised sign-in.",
    stage: "coming-soon",
    stageNote:
      "Not started. Access is tied to a paid API tier, so BizConnect has nothing to build against until one is chosen.",
    capabilities: [
      {
        id: "publishing",
        support: "documented",
        note: "The X API documents posting on behalf of an authorised user.",
      },
      {
        id: "analytics",
        support: "restricted",
        note: "Post metrics are available, but only on the access tiers that include them.",
      },
      {
        id: "messaging",
        support: "restricted",
        note: "Direct-message endpoints exist for approved apps with the right user authorisation.",
      },
    ],
    enablementPreview: [
      "Announcements queued in BizConnect would post to the account.",
      "Replies that ask about price or stock would raise a lead.",
      "Impressions and engagement tracked against the campaign that caused them.",
    ],
    docsUrl: "https://docs.x.com",
    color: "#000000",
  },
];

/* ------------------------------------------------------------------ */
/* Accessors                                                         */
/* ------------------------------------------------------------------ */

export const SOCIAL_PROVIDER_BY_ID: Record<SocialProviderId, SocialProvider> =
  SOCIAL_PROVIDERS.reduce(
    (acc, provider) => {
      acc[provider.id] = provider;
      return acc;
    },
    {} as Record<SocialProviderId, SocialProvider>
  );

export function getSocialProvider(id: unknown): SocialProvider | null {
  return isSocialProviderId(id) ? SOCIAL_PROVIDER_BY_ID[id] : null;
}
