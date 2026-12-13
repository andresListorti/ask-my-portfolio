// Read-only MCP tool definitions and bounded access to the portfolio facts.
import { z } from 'zod';
import {
  BACKGROUND_TOPICS,
  PROJECT_STATUSES,
  STATUS_MEANING,
  background,
  projects,
} from '../content/profile.ts';
import type { BackgroundTopic } from '../content/profile.ts';

export interface ToolOutcome { ok: boolean; text: string }
export interface PortfolioTool {
  name: 'search_projects' | 'get_project' | 'get_background';
  title: string;
  description: string;
  inputSchema: { type: 'object'; properties: Record<string, object>; required?: string[]; additionalProperties: false };
  annotations: { readOnlyHint: true; openWorldHint: false };
}

const projectIds = projects.map(({ id }) => id) as [string, ...string[]];
const searchSchema = z.object({
  query: z.string().max(120).optional(),
  technology: z.string().max(40).optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
}).strict();
const projectSchema = z.object({ id: z.enum(projectIds) }).strict();
const backgroundSchema = z.object({ topic: z.enum(BACKGROUND_TOPICS) }).strict();

const annotations = { readOnlyHint: true, openWorldHint: false } as const;
const commonProperties = { additionalProperties: false as const, type: 'object' as const };

export const PORTFOLIO_TOOLS: PortfolioTool[] = [
  {
    name: 'search_projects',
    title: 'Search projects',
    description: 'Returns matching portfolio projects with their status, status meaning, summary, stack, and available links. Call this to find projects by words, technology, or status; omit all arguments to list every project.',
    inputSchema: {
      ...commonProperties,
      properties: {
        query: { type: 'string', maxLength: 120, description: 'Words to find across project title, kind, summary, technology stack, and implementation decisions.' },
        technology: { type: 'string', maxLength: 40, description: 'A technology name to match in project stacks.' },
        status: { type: 'string', enum: [...PROJECT_STATUSES], description: 'Limit results to this exact project status.' },
      },
    },
    annotations,
  },
  {
    name: 'get_project',
    title: 'Get project details',
    description: 'Returns the full published details for one project, including status meaning and any available links. Call this when you need details about a specific project; use one of the listed project IDs.',
    inputSchema: {
      ...commonProperties,
      properties: { id: { type: 'string', enum: projects.map(({ id }) => id), description: 'The exact ID of a published project.' } },
      required: ['id'],
    },
    annotations,
  },
  {
    name: 'get_background',
    title: 'Get background information',
    description: 'Returns published background data for one topic. Call this for experience, education, languages, availability, working style, or contact details.',
    inputSchema: {
      ...commonProperties,
      properties: { topic: { type: 'string', enum: [...BACKGROUND_TOPICS], description: 'The exact background topic to retrieve.' } },
      required: ['topic'],
    },
    annotations,
  },
];

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
}

function safeError(error: z.ZodError): ToolOutcome {
  const issue = error.issues[0];
  if (issue?.code === 'unrecognized_keys') return { ok: false, text: 'An argument is not one of the fields of this tool.' };
  const field = issue?.path[0];
  if (field === undefined) return { ok: false, text: 'Invalid arguments.' };
  return { ok: false, text: `Invalid field: ${String(field)}.` };
}

function json(value: unknown): ToolOutcome {
  return { ok: true, text: JSON.stringify(value) };
}

function searchProjects(args: unknown): ToolOutcome {
  const parsed = searchSchema.safeParse(args);
  if (!parsed.success) return safeError(parsed.error);
  const { query, technology, status } = parsed.data;
  const words = query === undefined ? [] : normalize(query).trim().split(/\s+/).filter(Boolean);
  const technologyNeedle = technology === undefined ? undefined : normalize(technology).trim();
  const matches = projects.filter((project) => {
    if (status !== undefined && project.status !== status) return false;
    if (technologyNeedle !== undefined && !project.stack.some((item) => normalize(item).includes(technologyNeedle))) return false;
    const searchable = normalize([
      project.title, project.kind, project.summary, ...project.stack, ...project.decisions,
    ].join(' '));
    return words.every((word) => searchable.includes(word));
  }).map((project) => ({
    id: project.id,
    title: project.title,
    kind: project.kind,
    status: project.status,
    statusMeaning: STATUS_MEANING[project.status],
    summary: project.summary,
    stack: project.stack,
    ...(project.liveUrl === undefined ? {} : { liveUrl: project.liveUrl }),
    ...(project.codeUrl === undefined ? {} : { codeUrl: project.codeUrl }),
  }));
  return json({ total: matches.length, projects: matches });
}

function getProject(args: unknown): ToolOutcome {
  const parsed = projectSchema.safeParse(args);
  if (!parsed.success) return safeError(parsed.error);
  const project = projects.find(({ id }) => id === parsed.data.id);
  if (project === undefined) return { ok: false, text: 'Invalid field: id.' };
  return json({
    id: project.id,
    title: project.title,
    kind: project.kind,
    year: project.year,
    status: project.status,
    statusMeaning: STATUS_MEANING[project.status],
    summary: project.summary,
    stack: project.stack,
    decisions: project.decisions,
    outcome: project.outcome,
    ...(project.liveUrl === undefined ? {} : { liveUrl: project.liveUrl }),
    ...(project.codeUrl === undefined ? {} : { codeUrl: project.codeUrl }),
  });
}

function getBackground(args: unknown): ToolOutcome {
  const parsed = backgroundSchema.safeParse(args);
  if (!parsed.success) return safeError(parsed.error);
  const topic: BackgroundTopic = parsed.data.topic;
  return json({ topic, data: background[topic] });
}

export function callPortfolioTool(name: string, args: unknown): ToolOutcome {
  if (name === 'search_projects') return searchProjects(args);
  if (name === 'get_project') return getProject(args);
  if (name === 'get_background') return getBackground(args);
  return { ok: false, text: 'Unknown tool.' };
}
