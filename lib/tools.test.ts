// Concrete contract checks for the public, read-only portfolio tools.
import { describe, expect, it } from 'vitest';
import { BACKGROUND_TOPICS, projects } from '../content/profile.ts';
import { callPortfolioTool, PORTFOLIO_TOOLS } from './tools.ts';

describe('portfolio tools', () => {
  it('returns every project when search has no arguments', () => {
    const result = callPortfolioTool('search_projects', {});
    expect(result.ok).toBe(true);
    const payload = JSON.parse(result.text) as { total: number; projects: { id: string }[] };
    expect(payload.total).toBe(projects.length);
    expect(payload.projects.map(({ id }) => id)).toEqual(projects.map(({ id }) => id));
  });

  it('matches technology without regard to case', () => {
    const result = callPortfolioTool('search_projects', { technology: 'fastapi' });
    const payload = JSON.parse(result.text) as { projects: { id: string }[] };
    expect(payload.projects.map(({ id }) => id)).toEqual(['nexo-crm', 'lead-qualifier-agent']);
  });

  it('matches accents-insensitively', () => {
    const result = callPortfolioTool('search_projects', { query: 'zapateria' });
    const payload = JSON.parse(result.text) as { projects: { id: string }[] };
    expect(payload.projects.map(({ id }) => id)).toEqual(['zapateria-genaro']);
  });

  it('filters by status', () => {
    const result = callPortfolioTool('search_projects', { status: 'production' });
    const payload = JSON.parse(result.text) as { projects: { id: string }[] };
    expect(payload.projects.map(({ id }) => id)).toEqual(['digital-assistant', 'encaralo']);
  });

  it('returns an empty result when there is no match', () => {
    const result = callPortfolioTool('search_projects', { query: 'unrelatedword' });
    expect(result.ok).toBe(true);
    expect(JSON.parse(result.text)).toEqual({ total: 0, projects: [] });
  });

  it.each([
    ['query', { query: 'x'.repeat(121) }],
    ['unknown', { mystery: 'secret' }],
    ['id', { id: 'secret-unknown-id' }, 'get_project'],
    ['tool', {}, 'unknown_tool'],
    ['arguments', null],
  ] as const)('rejects invalid %s without echoing the input', (_case, args, tool: string = 'search_projects') => {
    const result = callPortfolioTool(tool, args);
    expect(result.ok).toBe(false);
    expect(result.text).toContain(_case === 'unknown' ? 'not one of the fields' : _case);
    expect(result.text).not.toMatch(/secret|mystery|unknown_tool/);
    expect(result.text).not.toContain('x'.repeat(121));
  });

  it('publishes bounded strict JSON schemas consistent with runtime validation', () => {
    const search = PORTFOLIO_TOOLS.find(({ name }) => name === 'search_projects');
    expect(search?.inputSchema.additionalProperties).toBe(false);
    expect(search?.inputSchema.properties.query).toMatchObject({ type: 'string', maxLength: 120 });
    expect(search?.inputSchema.properties.technology).toMatchObject({ type: 'string', maxLength: 40 });
    expect(search?.inputSchema.properties.status).toMatchObject({ enum: ['production', 'live', 'live-test-payments', 'daily-use', 'in-development', 'demo'] });
    const detail = PORTFOLIO_TOOLS.find(({ name }) => name === 'get_project');
    expect(detail?.inputSchema.properties.id).toMatchObject({ enum: projects.map(({ id }) => id) });
    const background = PORTFOLIO_TOOLS.find(({ name }) => name === 'get_background');
    expect(background?.inputSchema.properties.topic).toMatchObject({ enum: [...BACKGROUND_TOPICS] });
  });

  it('marks every tool read only', () => {
    expect(PORTFOLIO_TOOLS.length).toBe(3);
    for (const tool of PORTFOLIO_TOOLS) {
      expect(tool.annotations).toEqual({ readOnlyHint: true, openWorldHint: false });
      expect(tool.description.length).toBeGreaterThan(20);
    }
  });

  it('includes status meaning in search and detail results', () => {
    const search = JSON.parse(callPortfolioTool('search_projects', { query: 'Nexo' }).text) as { projects: { statusMeaning?: string }[] };
    expect(search.projects[0]?.statusMeaning).toContain('active development');
    const detail = JSON.parse(callPortfolioTool('get_project', { id: 'nexo-crm' }).text) as { statusMeaning?: string };
    expect(detail.statusMeaning).toContain('active development');
  });

  it('omits unavailable URLs instead of serializing undefined or empty values', () => {
    const result = JSON.parse(callPortfolioTool('get_project', { id: 'harness' }).text) as Record<string, unknown>;
    expect(result).not.toHaveProperty('liveUrl');
    expect(result).not.toHaveProperty('codeUrl');
    expect(Object.values(result)).not.toContain(undefined);
    expect(Object.values(result)).not.toContain('');
  });
});
