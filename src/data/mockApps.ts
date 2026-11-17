export interface ShowcaseApp {
  id: string;
  name: string;
  tagline: string;
  creator: {
    name: string;
    avatar: string;
    handle: string;
    badge: "Top Builder" | "Rising Star" | "Core Dev" | "AI Pioneer";
    hourlyRate: string;
    availability: "Available for Hire" | "In High Demand";
  };
  category: "Creative AI" | "Dev Tools" | "Productivity" | "Micro-SaaS" | "Design & UI";
  rating: number;
  reviewsCount: number;
  upvotes: number;
  usersCount: string;
  tags: string[];
  bannerGradient: string;
  demoUrl?: string;
  interactiveType: "prompt-tool" | "vision-studio" | "audio-synth" | "workflow-mapper";
  previewStats: {
    label: string;
    value: string;
  }[];
  description: string;
}

export const MOCK_APPS: ShowcaseApp[] = [
  {
    id: "app-1",
    name: "PromptForge Matrix",
    tagline: "Ultra-fast parameter playground & reverse prompt synthesizer",
    creator: {
      name: "Alex Vane",
      avatar: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80",
      handle: "@vane_ai",
      badge: "AI Pioneer",
      hourlyRate: "$95/hr",
      availability: "Available for Hire",
    },
    category: "Dev Tools",
    rating: 4.96,
    reviewsCount: 184,
    upvotes: 482,
    usersCount: "14.2k MAU",
    tags: ["LLM Eval", "React", "Vector Cache", "WebGPU"],
    bannerGradient: "from-cyan-500/30 via-indigo-600/20 to-purple-600/30",
    interactiveType: "prompt-tool",
    previewStats: [
      { label: "Token Efficiency", value: "+38%" },
      { label: "Latency", value: "18ms" },
      { label: "Models Supported", value: "24+" },
    ],
    description: "Benchmark, compress, and auto-optimize complex system instructions across Claude, GPT-4o, and Gemini with automated few-shot injection and synthetic stress testing.",
  },
  {
    id: "app-2",
    name: "NeuralMorph 3D",
    tagline: "Single-image to stylized spatial assets with PBR texturing",
    creator: {
      name: "Kendra Fox",
      avatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80",
      handle: "@kendra_spatial",
      badge: "Top Builder",
      hourlyRate: "$120/hr",
      availability: "In High Demand",
    },
    category: "Creative AI",
    rating: 4.91,
    reviewsCount: 142,
    upvotes: 629,
    usersCount: "22.8k MAU",
    tags: ["Three.js", "NeRF", "GLTF Export", "WebGL"],
    bannerGradient: "from-purple-600/30 via-pink-600/20 to-rose-600/30",
    interactiveType: "vision-studio",
    previewStats: [
      { label: "Render Time", value: "3.2s" },
      { label: "Polygon Reducer", value: "98% Retopo" },
      { label: "PBR Layers", value: "4K Maps" },
    ],
    description: "Upload any 2D artwork or flat illustration and extract interactive glTF 3D objects with normal, roughness, and displacement textures directly in browser.",
  },
  {
    id: "app-3",
    name: "AetherScribe OS",
    tagline: "Autonomous markdown note-taker with semantic graph linking",
    creator: {
      name: "Liam O'Connor",
      avatar: "https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?w=150&auto=format&fit=crop&q=80",
      handle: "@liam_builds",
      badge: "Rising Star",
      hourlyRate: "$80/hr",
      availability: "Available for Hire",
    },
    category: "Productivity",
    rating: 4.88,
    reviewsCount: 96,
    upvotes: 377,
    usersCount: "8.5k MAU",
    tags: ["Local-First", "CRDT", "SQLite WASM", "Tailwind"],
    bannerGradient: "from-emerald-500/30 via-teal-600/20 to-cyan-600/30",
    interactiveType: "workflow-mapper",
    previewStats: [
      { label: "Sync Protocol", value: "P2P CRDT" },
      { label: "Offline First", value: "100%" },
      { label: "Search Index", value: "0.4ms" },
    ],
    description: "Your second brain operating completely in local memory. Automatically correlates thoughts, detects duplicate ideas, and surfaces serendipitous insights across months of notes.",
  },
  {
    id: "app-4",
    name: "SonicStream FX",
    tagline: "Real-time AI audio stem separator and dynamic master suite",
    creator: {
      name: "Julian Rivera",
      avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80",
      handle: "@rivera_audio",
      badge: "Core Dev",
      hourlyRate: "$110/hr",
      availability: "In High Demand",
    },
    category: "Creative AI",
    rating: 4.97,
    reviewsCount: 310,
    upvotes: 894,
    usersCount: "35k MAU",
    tags: ["WebAudio", "DSP", "WASM", "Stem Splitter"],
    bannerGradient: "from-amber-500/30 via-orange-600/20 to-red-600/30",
    interactiveType: "audio-synth",
    previewStats: [
      { label: "Stem Isolation", value: "-92dB Floor" },
      { label: "Process Speed", value: "Realtime" },
      { label: "Export Formats", value: "WAV/FLAC" },
    ],
    description: "Browser-based master chain engine that separates vocals, drums, bass, and synths instantly with zero server latency using WebGPU Demucs acceleration.",
  },
  {
    id: "app-5",
    name: "CapsuleFlow UI",
    tagline: "Micro-component sandbox with instantaneous React JSX emission",
    creator: {
      name: "Siddharth Mehta",
      avatar: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=150&auto=format&fit=crop&q=80",
      handle: "@sid_code",
      badge: "Top Builder",
      hourlyRate: "$105/hr",
      availability: "Available for Hire",
    },
    category: "Design & UI",
    rating: 4.93,
    reviewsCount: 220,
    upvotes: 512,
    usersCount: "16.7k MAU",
    tags: ["Tailwind", "Framer Motion", "TypeScript", "Zero-Bundle"],
    bannerGradient: "from-indigo-600/30 via-purple-600/20 to-cyan-500/30",
    interactiveType: "prompt-tool",
    previewStats: [
      { label: "Component Count", value: "120+ Primitives" },
      { label: "Copy-Paste Ready", value: "1-Click" },
      { label: "A11y Rating", value: "100%" },
    ],
    description: "Interactive visual component playground designed for high-density dashboard layouts, animated glass headers, and responsive micro-interactions with direct Tailwind copy.",
  },
  {
    id: "app-6",
    name: "VectorPulse Analytics",
    tagline: "Embedding cluster visualization and drift monitor for RAG pipelines",
    creator: {
      name: "Zoe Kravitz",
      avatar: "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=150&auto=format&fit=crop&q=80",
      handle: "@zoe_vectors",
      badge: "AI Pioneer",
      hourlyRate: "$130/hr",
      availability: "Available for Hire",
    },
    category: "Dev Tools",
    rating: 4.89,
    reviewsCount: 78,
    upvotes: 418,
    usersCount: "7.1k MAU",
    tags: ["t-SNE / UMAP", "Deck.gl", "RAG Monitor", "Python"],
    bannerGradient: "from-cyan-500/30 via-blue-600/20 to-emerald-500/30",
    interactiveType: "workflow-mapper",
    previewStats: [
      { label: "Vector Capacity", value: "2M Points" },
      { label: "Drift Alarm", value: "Instant" },
      { label: "Visualization", value: "60 FPS" },
    ],
    description: "Diagnose hallucination root causes, identify missing knowledge clusters, and visually inspect 1536-dimensional semantic spaces projected smoothly in 3D WebGL.",
  },
];

