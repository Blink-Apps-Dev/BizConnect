export type Persona = {
  id: string;
  name: string;
  handle: string;
  role: string;
  avatar: string;
  color: string;
};

export type Story = {
  id: string;
  name: string;
  avatar: string;
  viewed: boolean;
  live?: boolean;
};

export type Post = {
  id: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string;
  authorRole: string;
  verified: boolean;
  timeAgo: string;
  hashtags: string[];
  mediaKind: "image" | "video";
  mediaUrl: string;
  mediaLabel: string;
  caption: string;
  likes: number;
  comments: number;
  ctaLabel: "Connect" | "Contact Builder" | "Order Now" | "Hire Me";
  priceBadge?: string;
  location?: string;
};

export type MarketplaceItem = {
  id: string;
  name: string;
  imageUrl: string;
  category:
    | "Ready-Made Apps"
    | "Custom AI Chatbots"
    | "Website Setups"
    | "E-Commerce Scripts";
  description: string;
  price: number;
  priceINR: number;
  originalPrice?: number;
  rating: number;
  sales: number;
  sellerName: string;
  sellerAvatar: string;
  fastDelivery?: boolean;
  bestSeller?: boolean;
};

export type ChatMessage = {
  id: string;
  from: "me" | "them";
  text: string;
  time: string;
};

export type Chat = {
  id: string;
  name: string;
  avatar: string;
  role: string;
  online: boolean;
  lastMessage: string;
  lastTime: string;
  unread: number;
  messages: ChatMessage[];
};

/* ------------------------------------------------------------------ */
/* Shared Unsplash image ids                                           */
/* ------------------------------------------------------------------ */

const U = (id: string, w = 800) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;

const FACE = (id: string, w = 200) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&h=${w}&crop=faces&q=80`;

export const IMG = {
  // faces
  faceWoman1: FACE("photo-1494790108377-be9c29b29330"),
  faceWoman2: FACE("photo-1534528741775-53994a69daeb"),
  faceWoman3: FACE("photo-1544005313-94ddf0286df2"),
  faceMan1: FACE("photo-1507003211169-0a1dd7228f2d"),
  faceMan2: FACE("photo-1500648767791-00dcc994a43e"),
  faceMan3: FACE("photo-1506794778202-cad84cf45f1d"),
  faceCreator: FACE("photo-1521119989659-a83eee488004"),
  faceStudio: FACE("photo-1522071820081-009f0129c71c"),
  faceAvatarDefault: FACE("photo-1531746020798-e6953c6e8e04"),

  // commerce media
  electronics: U("photo-1531297484001-80022131f5a1"),
  smartHome: U("photo-1558002038-1055907df827"),
  bakery: U("photo-1509440159596-0249088772ff"),
  chatbotCode: U("photo-1555949963-aa79dcee981c"),
  wellness: U("photo-1544367567-0f2fcb009e0b"),
  officeTeam: U("photo-1522071820081-009f0129c71c"),
  cake: U("photo-1578985545062-69928b1d9587"),
  fashion: U("photo-1441986300917-64674bd600d8"),
  boutique: U("photo-1441984904996-e0b6ba687e04"),
  codeDark: U("photo-1461749280684-dccba630e2f6"),
  laptopDesk: U("photo-1498050108023-c5249f4df085"),
  restaurant: U("photo-1517248135467-4c7edcad34c4"),
  skincare: U("photo-1556228720-195a672e8a03"),
  hardware: U("photo-1518770660439-4636190af475"),
  cartAbandon: U("photo-1556742049-0cfed4f6a45d"),
  booking: U("photo-1454165804606-c3d57bc86b40"),
};

/* ------------------------------------------------------------------ */
/* Stories                                                             */
/* ------------------------------------------------------------------ */

export const STORIES: Story[] = [
  { id: "s1", name: "Your Story", avatar: IMG.faceAvatarDefault, viewed: true },
  { id: "s2", name: "Nora.fit", avatar: IMG.faceWoman2, viewed: false, live: true },
  { id: "s3", name: "UrbanCart", avatar: IMG.faceMan3, viewed: false },
  { id: "s4", name: "Maya.dev", avatar: IMG.faceWoman1, viewed: false },
  { id: "s5", name: "ChipHive", avatar: IMG.faceMan1, viewed: false },
  { id: "s6", name: "Bake&Co", avatar: IMG.faceCreator, viewed: true },
  { id: "s7", name: "Sam.builds", avatar: IMG.faceMan2, viewed: false },
  { id: "s8", name: "GlowSkin", avatar: IMG.faceWoman3, viewed: false },
];

/* ------------------------------------------------------------------ */
/* Posts                                                               */
/* ------------------------------------------------------------------ */

export const POSTS: Post[] = [
  {
    id: "p1",
    authorName: "UrbanCart Electronics",
    authorHandle: "@urbancart",
    authorAvatar: IMG.faceMan3,
    authorRole: "Electronics Retail",
    verified: true,
    timeAgo: "2h",
    hashtags: ["#electronics", "#flashsale", "#retailtech"],
    mediaKind: "video",
    mediaUrl: IMG.smartHome,
    mediaLabel: "FLASH SALE — 40% OFF Smart Home Kits",
    caption:
      "Our new auto-reply bot handled 132 after-hours questions last night without waking anyone up. Ask us how!",
    likes: 342,
    comments: 28,
    ctaLabel: "Order Now",
    priceBadge: "$49.99 · ₹4,199",
    location: "Downtown · Open until 9 PM",
  },
  {
    id: "p2",
    authorName: "Maya Codes",
    authorHandle: "@maya.dev",
    authorAvatar: IMG.faceWoman1,
    authorRole: "App & AI Builder",
    verified: true,
    timeAgo: "4h",
    hashtags: ["#chatbot", "#ai", "#buildinpublic"],
    mediaKind: "image",
    mediaUrl: IMG.chatbotCode,
    mediaLabel: "Restaurant Ordering Chatbot — Live Demo",
    caption:
      "Shipped a WhatsApp ordering bot for a bakery chain. Setup took 3 days, ROI in the first week. DMs open for projects!",
    likes: 891,
    comments: 74,
    ctaLabel: "Contact Builder",
    priceBadge: "from $899 · ₹74,500",
  },
  {
    id: "p3",
    authorName: "Nora Chen",
    authorHandle: "@nora.fit",
    authorAvatar: IMG.faceWoman2,
    authorRole: "Creator · Wellness",
    verified: false,
    timeAgo: "6h",
    hashtags: ["#creator", "#wellness", "#branddeal"],
    mediaKind: "video",
    mediaUrl: IMG.wellness,
    mediaLabel: "Morning Routine Reel — Brand Collab Drop",
    caption:
      "Biggest lesson from my first brand collab: a clean landing page converts 3× better than a link-in-bio wall. Happy to intro you to my builder!",
    likes: 1204,
    comments: 96,
    ctaLabel: "Connect",
  },
  {
    id: "p4",
    authorName: "Sam Founder",
    authorHandle: "@sam.builds",
    authorAvatar: IMG.faceMan2,
    authorRole: "Startup Founder",
    verified: true,
    timeAgo: "9h",
    hashtags: ["#hiring", "#founderlife", "#buildteam"],
    mediaKind: "image",
    mediaUrl: IMG.officeTeam,
    mediaLabel: "We're hiring: 2 devs, 1 designer",
    caption:
      "Matched with two full-stack devs through the AI Studio Matchmaker in under 48 hours. If you're building a team, use it.",
    likes: 517,
    comments: 43,
    ctaLabel: "Connect",
  },
  {
    id: "p5",
    authorName: "Bake & Co Studio",
    authorHandle: "@bakeandco",
    authorAvatar: IMG.faceCreator,
    authorRole: "Food & Bakery",
    verified: false,
    timeAgo: "1d",
    hashtags: ["#bakery", "#automate", "#smallbusiness"],
    mediaKind: "image",
    mediaUrl: IMG.bakery,
    mediaLabel: "Custom Order Tracker — Now Automated",
    caption:
      "Every custom cake order now lands in one dashboard with auto reminders. Zero missed pickups this month.",
    likes: 276,
    comments: 19,
    ctaLabel: "Order Now",
    priceBadge: "$24.00 · ₹1,999",
    location: "Riverside · Closes at 7 PM",
  },
];

/* ------------------------------------------------------------------ */
/* Marketplace                                                         */
/* ------------------------------------------------------------------ */

export const MARKETPLACE_ITEMS: MarketplaceItem[] = [
  {
    id: "m1",
    name: "InventoryFlow Pro",
    imageUrl: IMG.laptopDesk,
    category: "Ready-Made Apps",
    description: "Full inventory + POS dashboard for small retail, deployable in one click.",
    price: 79,
    priceINR: 6599,
    originalPrice: 129,
    rating: 4.9,
    sales: 312,
    sellerName: "Maya Codes",
    sellerAvatar: IMG.faceWoman1,
    fastDelivery: true,
    bestSeller: true,
  },
  {
    id: "m2",
    name: "Storefront AI Chatbot",
    imageUrl: IMG.codeDark,
    category: "Custom AI Chatbots",
    description: "24/7 after-hours sales bot trained on your catalog, sizes and delivery rules.",
    price: 149,
    priceINR: 12400,
    originalPrice: 249,
    rating: 4.8,
    sales: 204,
    sellerName: "Dev Kraft",
    sellerAvatar: IMG.faceMan1,
    bestSeller: true,
  },
  {
    id: "m3",
    name: "Landing Page Starter",
    imageUrl: IMG.electronics,
    category: "Website Setups",
    description: "Conversion-ready one-pager with booking form, gallery and SEO basics.",
    price: 199,
    priceINR: 16500,
    rating: 4.7,
    sales: 168,
    sellerName: "Pixelforge",
    sellerAvatar: IMG.faceStudio,
    fastDelivery: true,
  },
  {
    id: "m4",
    name: "Shopify Upsell Suite",
    imageUrl: IMG.cartAbandon,
    category: "E-Commerce Scripts",
    description: "Cart upsell + bundle script that raised AOV 22% across pilot stores.",
    price: 59,
    priceINR: 4899,
    originalPrice: 89,
    rating: 4.6,
    sales: 402,
    sellerName: "CartLab",
    sellerAvatar: IMG.faceWoman3,
  },
  {
    id: "m5",
    name: "Booking App for Salons",
    imageUrl: IMG.booking,
    category: "Ready-Made Apps",
    description: "Appointment scheduling, reminders and no-show protection, white-labeled.",
    price: 99,
    priceINR: 8200,
    rating: 4.8,
    sales: 141,
    sellerName: "Maya Codes",
    sellerAvatar: IMG.faceWoman1,
  },
  {
    id: "m6",
    name: "FAQ Support Bot",
    imageUrl: IMG.hardware,
    category: "Custom AI Chatbots",
    description: "Deflects 70% of support DMs with instant answers and handoff to a human.",
    price: 129,
    priceINR: 10700,
    rating: 4.7,
    sales: 96,
    sellerName: "BotSmith",
    sellerAvatar: IMG.faceMan2,
    fastDelivery: true,
  },
  {
    id: "m7",
    name: "Restaurant Menu Site",
    imageUrl: IMG.restaurant,
    category: "Website Setups",
    description: "Digital menu with QR ordering, reviews and Google Maps integration.",
    price: 149,
    priceINR: 12400,
    originalPrice: 199,
    rating: 4.5,
    sales: 87,
    sellerName: "Pixelforge",
    sellerAvatar: IMG.faceStudio,
  },
  {
    id: "m8",
    name: "Abandoned Cart Recovery",
    imageUrl: IMG.fashion,
    category: "E-Commerce Scripts",
    description: "Smart email + WhatsApp recovery flow with discount automation.",
    price: 69,
    priceINR: 5700,
    rating: 4.6,
    sales: 233,
    sellerName: "CartLab",
    sellerAvatar: IMG.faceWoman3,
  },
];

/* ------------------------------------------------------------------ */
/* Chats                                                               */
/* ------------------------------------------------------------------ */

export const CHATS: Chat[] = [
  {
    id: "c1",
    name: "Maya Codes",
    avatar: IMG.faceWoman1,
    role: "App & AI Builder",
    online: true,
    lastMessage: "The bot draft is ready — want a demo call?",
    lastTime: "2m",
    unread: 2,
    messages: [
      { id: "c1m1", from: "them", text: "Hey Alex! I saw your post about after-hours DMs — I build exactly that.", time: "10:02 AM" },
      { id: "c1m2", from: "me", text: "Oh nice! We lose orders every night after 9 PM honestly.", time: "10:05 AM" },
      { id: "c1m3", from: "them", text: "The bot handles sizes, prices, and delivery — I can have a draft ready tomorrow.", time: "10:06 AM" },
      { id: "c1m4", from: "me", text: "That sounds perfect. What's the timeline?", time: "10:07 AM" },
      { id: "c1m5", from: "them", text: "The bot draft is ready — want a demo call?", time: "10:12 AM" },
    ],
  },
  {
    id: "c2",
    name: "UrbanCart Electronics",
    avatar: IMG.faceMan3,
    role: "Electronics Retail",
    online: false,
    lastMessage: "Bundle deal is live — thanks for the script!",
    lastTime: "1h",
    unread: 0,
    messages: [
      { id: "c2m1", from: "me", text: "Did the upsell script land okay?", time: "9:14 AM" },
      { id: "c2m2", from: "them", text: "Yes! Installed it last night, bundle deal is live — thanks for the script!", time: "9:40 AM" },
      { id: "c2m3", from: "them", text: "AOV already up 12% since launch.", time: "9:41 AM" },
    ],
  },
  {
    id: "c3",
    name: "Sam Founder",
    avatar: IMG.faceMan2,
    role: "Startup Founder",
    online: true,
    lastMessage: "Can we jump on a quick video call today?",
    lastTime: "3h",
    unread: 1,
    messages: [
      { id: "c3m1", from: "them", text: "Loved your marketplace listing. Can we jump on a quick video call today?", time: "8:30 AM" },
      { id: "c3m2", from: "me", text: "Sure — after 4 PM works best for me.", time: "8:45 AM" },
    ],
  },
  {
    id: "c4",
    name: "Bake & Co Studio",
    avatar: IMG.faceCreator,
    role: "Food & Bakery",
    online: false,
    lastMessage: "Sending the cake mockups tonight",
    lastTime: "1d",
    unread: 0,
    messages: [
      { id: "c4m1", from: "them", text: "Order tracker is a game changer, wedding season is saved.", time: "Yesterday" },
      { id: "c4m2", from: "me", text: "So glad to hear it! Send photos of the first automated pickups.", time: "Yesterday" },
      { id: "c4m3", from: "them", text: "Sending the cake mockups tonight.", time: "Yesterday" },
    ],
  },
  {
    id: "c5",
    name: "GlowSkin Care",
    avatar: IMG.faceWoman3,
    role: "Beauty & Salon",
    online: false,
    lastMessage: "Booking app looks great on our end",
    lastTime: "2d",
    unread: 0,
    messages: [
      { id: "c5m1", from: "them", text: "The booking app looks great on our end — no-shows dropped already.", time: "Mon" },
    ],
  },
];

export const CALL_HISTORY: { name: string; avatar: string; type: "voice" | "video"; when: string; missed?: boolean }[] = [
  { name: "Maya Codes", avatar: IMG.faceWoman1, type: "video", when: "Yesterday, 6:32 PM" },
  { name: "Sam Founder", avatar: IMG.faceMan2, type: "voice", when: "Tue, 11:15 AM", missed: true },
  { name: "UrbanCart Electronics", avatar: IMG.faceMan3, type: "voice", when: "Mon, 2:04 PM" },
];

/* ------------------------------------------------------------------ */
/* Comments seed (avatar-based)                                        */
/* ------------------------------------------------------------------ */

export type Comment = {
  id: string;
  author: string;
  avatar: string;
  text: string;
  time: string;
};

export const SEED_COMMENTS: Record<string, Comment[]> = {
  p1: [
    { id: "c1", author: "Nora Chen", avatar: IMG.faceWoman2, text: "Grabbed two kits during the last sale — quality is unreal.", time: "1h" },
    { id: "c2", author: "Sam Founder", avatar: IMG.faceMan2, text: "How's the bot handling refund questions after hours?", time: "45m" },
  ],
  p2: [
    { id: "c3", author: "Bake & Co", avatar: IMG.faceCreator, text: "Can confirm — our ordering bot paid for itself in 9 days.", time: "2h" },
  ],
  p3: [
    { id: "c4", author: "GlowSkin", avatar: IMG.faceWoman3, text: "The landing page tip is gold. Collab soon?", time: "3h" },
    { id: "c5", author: "ChipHive", avatar: IMG.faceMan1, text: "Which builder did you use? DM me the contact please!", time: "2h" },
  ],
};

/* ------------------------------------------------------------------ */
/* Pricing helpers — $ primary, ₹ secondary                            */
/* ------------------------------------------------------------------ */

export function formatPrice(n: number) {
  return `$${n.toLocaleString("en-US")}`;
}

export function formatPriceINR(n: number) {
  return `₹${n.toLocaleString("en-IN")}`;
}

export function dualPrice(usd: number, inr: number) {
  return `${formatPrice(usd)} · ${formatPriceINR(inr)}`;
}
