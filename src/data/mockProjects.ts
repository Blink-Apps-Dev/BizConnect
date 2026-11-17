export interface ProjectRequest {
  id: string;
  title: string;
  client: {
    name: string;
    avatar: string;
    company: string;
    verified: boolean;
    rating: number;
    spent: string;
  };
  description: string;
  category: "AI Agents" | "Full-Stack SaaS" | "Automation" | "Design Systems" | "Mobile & 3D";
  tags: string[];
  budget: {
    min: number;
    max: number;
    currency: string;
    type: "Fixed" | "Hourly";
  };
  timeline: string;
  postedAgo: string;
  bidsCount: number;
  featured?: boolean;
  urgency: "Urgent" | "Normal" | "Open";
}

export const MOCK_PROJECTS: ProjectRequest[] = [
  {
    id: "proj-101",
    title: "Autonomous Multimodal Scraping & Intelligence Agent",
    client: {
      name: "Dr. Elena Rostova",
      avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
      company: "CognitiveFlow Labs",
      verified: true,
      rating: 4.98,
      spent: "$84k+",
    },
    description: "Looking for an expert to engineer a resilient agentic scraping pipeline utilizing Playwright, Vision LLMs, and Redis Queue to extract and synthesize unstructured financial filings in real-time.",
    category: "AI Agents",
    tags: ["Python", "LangGraph", "Playwright", "FastAPI", "Redis"],
    budget: {
      min: 4500,
      max: 7500,
      currency: "USD",
      type: "Fixed",
    },
    timeline: "3 Weeks",
    postedAgo: "2 hours ago",
    bidsCount: 8,
    featured: true,
    urgency: "Urgent",
  },
  {
    id: "proj-102",
    title: "Next.js 15 E-Commerce Platform with Real-Time AI Recommender",
    client: {
      name: "Marcus Vance",
      avatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80",
      company: "Vance Luxury Goods",
      verified: true,
      rating: 4.92,
      spent: "$120k+",
    },
    description: "Need a high-converting, sub-50ms TTFB storefront built with Next.js App Router, Tailwind CSS, Stripe Embedded Checkout, and a vector-similarity product recommendation widget.",
    category: "Full-Stack SaaS",
    tags: ["Next.js 15", "Tailwind CSS", "Stripe", "Pinecone", "TypeScript"],
    budget: {
      min: 6000,
      max: 9500,
      currency: "USD",
      type: "Fixed",
    },
    timeline: "4 Weeks",
    postedAgo: "4 hours ago",
    bidsCount: 14,
    featured: true,
    urgency: "Normal",
  },
  {
    id: "proj-103",
    title: "Enterprise Zapier & Make Automation to n8n Self-Hosted Migration",
    client: {
      name: "Sarah Chen",
      avatar: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80",
      company: "AuraHealth B2B",
      verified: true,
      rating: 5.0,
      spent: "$32k+",
    },
    description: "Migrate 48 complex multi-branch automations from Zapier to self-hosted n8n instances on AWS ECS, integrating custom webhooks and HIPAA compliant data sanitization.",
    category: "Automation",
    tags: ["n8n", "Docker", "AWS", "Webhooks", "PostgreSQL"],
    budget: {
      min: 3500,
      max: 5200,
      currency: "USD",
      type: "Fixed",
    },
    timeline: "2 Weeks",
    postedAgo: "6 hours ago",
    bidsCount: 6,
    urgency: "Normal",
  },
  {
    id: "proj-104",
    title: "Interactive 3D WebGL Configurator with Three.js & Tailwind",
    client: {
      name: "David K.",
      avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80",
      company: "HyperSpatial Audio",
      verified: true,
      rating: 4.87,
      spent: "$55k+",
    },
    description: "Build an interactive 3D product customization interface allowing buyers to inspect headphones in 360 degrees, customize materials, and render real-time lighting with Drei/R3F.",
    category: "Mobile & 3D",
    tags: ["Three.js", "React Three Fiber", "GLSL Shaders", "Tailwind"],
    budget: {
      min: 5000,
      max: 8000,
      currency: "USD",
      type: "Fixed",
    },
    timeline: "3 Weeks",
    postedAgo: "8 hours ago",
    bidsCount: 11,
    urgency: "Open",
  },
  {
    id: "proj-105",
    title: "Dark-Mode Glassmorphic Design System & React Component Library",
    client: {
      name: "Chloe Dupont",
      avatar: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=150&auto=format&fit=crop&q=80",
      company: "Aetherial OS",
      verified: true,
      rating: 4.95,
      spent: "$41k+",
    },
    description: "Design and implement 35+ production-grade accessible React/Tailwind components with Framer Motion animations, comprehensive Storybook documentation, and NPM package publishing.",
    category: "Design Systems",
    tags: ["Tailwind CSS", "Framer Motion", "Storybook", "Radix UI", "TypeScript"],
    budget: {
      min: 4000,
      max: 6500,
      currency: "USD",
      type: "Fixed",
    },
    timeline: "3 Weeks",
    postedAgo: "12 hours ago",
    bidsCount: 19,
    featured: false,
    urgency: "Normal",
  },
  {
    id: "proj-106",
    title: "AI Voice & Real-Time Audio Translation Desktop Assistant",
    client: {
      name: "Tariq Mansoor",
      avatar: "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=150&auto=format&fit=crop&q=80",
      company: "Polyglot Tech",
      verified: true,
      rating: 4.99,
      spent: "$190k+",
    },
    description: "Seeking a senior Rust / Tauri / Electron engineer to craft a low-latency floating desktop widget for instant multilingual voice translation using local Whisper and ElevenLabs streaming.",
    category: "AI Agents",
    tags: ["Rust", "Tauri", "WebSockets", "Whisper", "ElevenLabs"],
    budget: {
      min: 8000,
      max: 14000,
      currency: "USD",
      type: "Fixed",
    },
    timeline: "6 Weeks",
    postedAgo: "1 day ago",
    bidsCount: 22,
    featured: true,
    urgency: "Urgent",
  },
];

