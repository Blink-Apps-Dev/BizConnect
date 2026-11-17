export interface QuestionnaireOption {
  id: string;
  label: string;
  badge?: string;
  icon?: string;
  description: string;
}

export interface QuestionStep {
  stepNumber: number;
  question: string;
  subtext: string;
  options: QuestionnaireOption[];
}

export const QUESTIONNAIRE_STEPS: QuestionStep[] = [
  {
    stepNumber: 1,
    question: "What core architecture are you aiming to deploy?",
    subtext: "Our dynamic neural matching engine routes your request to specialized practitioners.",
    options: [
      {
        id: "ai-agent",
        label: "Autonomous Multi-Agent System",
        badge: "Highest Demand",
        description: "LangGraph, CrewAI, or AutoGen swarms with self-healing tools and vector retrieval.",
      },
      {
        id: "fullstack-saas",
        label: "Production Next.js 15 SaaS MVP",
        badge: "Fastest Delivery",
        description: "Complete auth, Stripe subscriptions, dark-mode Tailwind UI, and server actions.",
      },
      {
        id: "webgl-3d",
        label: "Spatial 3D / WebGL Experience",
        badge: "Interactive",
        description: "Three.js, React Three Fiber, GLSL shaders, or interactive product configurators.",
      },
      {
        id: "workflow-automation",
        label: "Enterprise Workflow & Data Pipeline",
        badge: "Cost-Saving",
        description: "n8n / custom Python microservices connecting CRM, Slack, and cloud databases.",
      },
    ],
  },
  {
    stepNumber: 2,
    question: "What is your target speed and infrastructure requirement?",
    subtext: "Help us calibrate the engineering depth and team availability.",
    options: [
      {
        id: "blazing-sprint",
        label: "Hyper-Sprint (1 - 2 Weeks)",
        badge: "Urgent MVP",
        description: "Dedicated full-time builder pair focused on rapid zero-to-one prototype.",
      },
      {
        id: "standard-scale",
        label: "Production Scale (3 - 5 Weeks)",
        badge: "Recommended",
        description: "Thorough test coverage, CI/CD pipeline, and staging deployment.",
      },
      {
        id: "enterprise-audit",
        label: "High Security & Compliance (6+ Weeks)",
        badge: "SOC2 / HIPAA",
        description: "Encrypted data isolation, role-based access, and vulnerability audits.",
      },
    ],
  },
  {
    stepNumber: 3,
    question: "AI Dynamic Calibration: Select your primary data strategy",
    subtext: "Synthesized in real-time based on your previous architectural selection.",
    options: [
      {
        id: "vector-hybrid",
        label: "Hybrid Semantic + Keyword Search",
        badge: "Sub-20ms",
        description: "Pinecone / Qdrant with rerankers and contextual BM25 score fusion.",
      },
      {
        id: "local-privacy",
        label: "Air-Gapped & Local LLM Host",
        badge: "100% Private",
        description: "Ollama / vLLM on dedicated GPUs with zero third-party telemetry.",
      },
      {
        id: "cloud-managed",
        label: "Managed Cloud APIs (Claude / OpenAI)",
        badge: "Lowest Ops",
        description: "Direct structured outputs, streaming WebSockets, and cost caching.",
      },
    ],
  },
];

