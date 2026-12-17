// Every fact the chat may state about the author. The MCP tools read only this file, and each project carries the
// status it really has, so an answer cannot turn a demo into a production system.

export const PROJECT_STATUSES = ['production', 'live', 'live-test-payments', 'daily-use', 'in-development', 'demo'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

/** What each status means, sent next to it so the model does not have to guess. */
export const STATUS_MEANING: Record<ProjectStatus, string> = {
  production: 'Running in production and open to the public. The portfolio publishes no figures of users, customers or revenue.',
  live: 'Published and reachable on the web.',
  'live-test-payments': 'Published on the web, with its payments still in test mode.',
  'daily-use': 'Private tool the author built and uses every day.',
  'in-development': 'Public code under active development, with demo data only. Not a production system.',
  demo: 'Portfolio or learning project. Not a production system.',
};

export interface Project {
  id: string;
  title: string;
  kind: string;
  year: string;
  status: ProjectStatus;
  summary: string;
  stack: string[];
  decisions: string[];
  outcome: string;
  liveUrl?: string;
  codeUrl?: string;
}

export const projects: Project[] = [
  {
    id: 'digital-assistant',
    title: 'Digital Assistant',
    kind: 'AI agent SaaS for Instagram and Facebook',
    year: '2026',
    status: 'production',
    summary: 'Multi-tenant web app that turns an idea into an approved, published Instagram or Facebook post, plus metrics and inbox handling. Available in Spanish, English and Portuguese.',
    stack: ['AI agents', 'LLM APIs', 'Gemini', 'OpenAI', 'Claude', 'React', 'Node.js', 'Express', 'Firestore', 'Meta Graph API', 'Mercado Pago'],
    decisions: [
      'Pluggable LLM providers for copy and images (Gemini, OpenAI, Claude), plus a manual mode.',
      'Nothing is published through the Meta Graph API without an explicit human approval.',
      'Errors send a post back to review instead of losing it or retrying blindly.',
      'A circuit breaker answers at once when the database quota runs out, so scheduled posts never hang on a timeout.',
    ],
    outcome: 'In production, with review, calendar, comment and DM inboxes, and metrics. Approved by Meta App Review.',
    liveUrl: 'https://getdigitalassistant.com',
  },
  {
    id: 'encaralo',
    title: 'Encaralo',
    kind: 'Legal-tech web app for Argentina',
    year: '2026',
    status: 'production',
    summary: 'Plain-language legal help for people in Argentina: 19 guides, a final-severance calculator under Law 27.802 and 31 document templates exported to Word, with accounts, payments and an admin panel. An orientation tool, not legal advice.',
    stack: ['Next.js', 'React', 'TypeScript', 'Firebase', 'Mercado Pago', 'Vitest'],
    decisions: [
      'Every rule, cap and figure cites an official source, and the test suite fails if a template cites anything else.',
      'Signature-verified, idempotent payment webhooks: a late notice never credits a refunded payment again.',
      'Withdrawal-request flow and refunds from an admin panel with orders, users, metrics and prices.',
    ],
    outcome: 'Live since November 3, 2026. The full purchase and refund flow was tested in production.',
    liveUrl: 'https://encaralo.com.ar',
  },
  {
    id: 'harness',
    title: 'Harness',
    kind: 'The author\'s own multi-agent system',
    year: '2026',
    status: 'daily-use',
    summary: 'A private system to run teams of AI coding agents: a director splits the work, Claude and Codex agents run in parallel in their own git worktrees, and nothing is merged with failing tests. It has a live web control panel.',
    stack: ['Claude Code', 'Codex', 'MCP', 'TypeScript', 'Next.js', 'Vitest'],
    decisions: [
      'The director launches and follows the agents through an MCP server written for it in TypeScript.',
      'A project with failing tests cannot be merged, and nothing is pushed without explicit confirmation.',
      'Each role maps to a model and a reasoning effort, so cheaper models take the simpler tasks.',
    ],
    outcome: 'It is the author\'s daily working environment. It built parts of Nexo CRM and of this site.',
  },
  {
    id: 'nexo-crm',
    title: 'Nexo CRM',
    kind: 'Multi-tenant CRM',
    year: '2026',
    status: 'in-development',
    summary: 'Bilingual CRM (English and Spanish) for professional-services firms, with a Python and FastAPI API and a React front end.',
    stack: ['Python', 'FastAPI', 'PostgreSQL', 'Auth0', 'React', 'TypeScript', 'Docker', 'pytest', 'GitHub Actions'],
    decisions: [
      'The database itself isolates each tenant, with forced row-level security.',
      'AI summaries, lead scores and drafts stay as proposals until a person accepts them.',
      'Auth0 tokens, permissions per role and an audit log of every change.',
    ],
    outcome: 'Version 1.2 is public on GitHub, with demo data only.',
    codeUrl: 'https://github.com/andresListorti/nexo-crm',
  },
  {
    id: 'lead-qualifier-agent',
    title: 'Lead Qualifier Agent',
    kind: 'Backend portfolio project',
    year: '2026',
    status: 'demo',
    summary: 'A FastAPI service that qualifies sales leads with an AI agent and serves them through an Auth0-protected API.',
    stack: ['Python', 'FastAPI', 'MySQL', 'Auth0', 'GitHub Actions', 'AWS SAM', 'Gemini'],
    decisions: [
      'The agent sits behind a provider interface: a deterministic fixture by default, an optional Gemini provider, one retry and a safe fallback.',
      'Tests cover algorithm confusion, alg=none, wrong key, wrong audience and expired tokens.',
      'Packaged for AWS Lambda and deliberately not deployed.',
    ],
    outcome: 'Public on GitHub with its tests and CI. Demo data only.',
    codeUrl: 'https://github.com/andresListorti/lead-qualifier-agent',
  },
  {
    id: 'viba-agency',
    title: 'VIBA Agency',
    kind: 'Marketing agency website',
    year: '2026',
    status: 'live',
    summary: 'Full redesign of an Argentine marketing agency\'s site: monochrome, animated, with 11 service pages and a brand-diagnostic lead funnel to WhatsApp.',
    stack: ['Next.js', 'React', 'TypeScript', 'Tailwind CSS', 'GSAP', 'Motion', 'Zod'],
    decisions: [
      'The contact API validates with Zod, filters spam with a honeypot and limits the rate of requests.',
      'SEO and security headers.',
      'Reduced-motion support, a skip link, ARIA states and focus handling in the mobile menu.',
    ],
    outcome: 'Delivered as a live Vercel build, ready to connect to the agency\'s own domain.',
    liveUrl: 'https://viba-web-olive.vercel.app',
    codeUrl: 'https://github.com/andresListorti/viba-agency-web',
  },
  {
    id: 'zapateria-genaro',
    title: 'Zapatería Genaro',
    kind: 'Full-stack e-commerce',
    year: '2026',
    status: 'live-test-payments',
    summary: 'Online store for an Argentine handmade footwear brand: catalog, cart, customer accounts, admin panel and in-site checkout.',
    stack: ['Next.js', 'React', 'Express', 'TypeScript', 'Firestore', 'Mercado Pago', 'Vitest'],
    decisions: [
      'Stock is reserved in a transaction for 30 minutes, and the payment link expires at the same moment.',
      'Signature-verified, idempotent webhooks fulfil an order exactly once.',
    ],
    outcome: 'Catalog, accounts and admin panel are live. The Mercado Pago checkout works end to end in test mode.',
    liveUrl: 'https://genarozapateria.vercel.app',
    codeUrl: 'https://github.com/andresListorti/Genio26',
  },
  {
    id: 'pricing-and-cost',
    title: 'Pricing and Cost',
    kind: 'Internal business tool',
    year: '2026',
    status: 'live',
    summary: 'Installable web app that replaced a shoe factory\'s pricing spreadsheet: cost breakdowns, price levels, charts and Excel and PDF reports.',
    stack: ['PWA', 'JavaScript', 'Firebase', 'Firestore'],
    decisions: ['Excel reports follow the way the owner already worked.'],
    outcome: 'Private code.',
  },
];

export const BACKGROUND_TOPICS = ['experience', 'education', 'languages', 'availability', 'way_of_working', 'contact'] as const;
export type BackgroundTopic = (typeof BACKGROUND_TOPICS)[number];

export const background: Record<BackgroundTopic, unknown> = {
  experience: [
    { period: 'Jan 2024 - present', role: 'Software Builder (freelance), AI-native', detail: 'Digital products for small businesses, built by directing coding agents.' },
    { period: 'Jan 2021 - Jun 2024', role: 'Backend Developer (freelance)', detail: 'Worked on Jira tickets for another developer. TypeScript, Node.js, React, Next.js, MongoDB/SQL and Python.' },
    { period: '2014 - Dec 2020', role: 'Independent Business Lawyer', detail: 'Contracts, compliance and data protection for companies. A past career: the author does not offer legal services.' },
    { period: '2010 - 2013', role: 'Lawyer (employed)', detail: 'Estudio Silva Ortiz.' },
  ],
  education: [
    { title: 'Next.js: Intensive Career (certificate)', school: 'Coderhouse', period: '2025' },
    { title: 'React JS: Intensive Career (certificate)', school: 'Coderhouse', period: '2024' },
    { title: 'Full Stack Development', school: 'Coderhouse', period: '2020 - 2024' },
    { title: 'Lawyer: Business Law', school: 'Universidad de Belgrano', period: '2004 - 2009' },
  ],
  languages: { spanish: 'native', english: 'C1' },
  availability: { location: 'Buenos Aires province, Argentina (GMT-3)', mode: 'Remote', status: 'Open to remote roles and projects', pay: 'Not published here. Ask the author directly.' },
  way_of_working: [
    'Coding agents such as Claude Code and Codex write most of the code. The author owns the scope, the architecture, the review, the testing and the deployment.',
    'Each task starts from a written brief with its limits and its acceptance checks, and goes to a model chosen for it.',
    'Agent output is reviewed like a pull request: correctness, edge cases, security and readability.',
  ],
  contact: {
    portfolio: 'https://andres-listorti.vercel.app/en',
    github: 'https://github.com/andresListorti',
    linkedin: 'https://www.linkedin.com/in/andres-listorti-177485240/',
  },
};
