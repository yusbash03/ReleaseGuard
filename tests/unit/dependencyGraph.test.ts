import { describe, expect, it } from 'vitest';
import { buildDependencySummary } from '../../src/domain/dependencyGraph';
import { issueSummary, releaseIssue } from '../fixtures/builders';

const blocks = (key: string, statusCategory: 'new' | 'indeterminate' | 'done' = 'new') => ({
  linkType: 'Blocks',
  blocker: issueSummary({ key, statusCategory }),
});

describe('dependency graph', () => {
  it('records a blocked dependency and whether the blocker is part of the release', () => {
    const summary = buildDependencySummary([
      releaseIssue({ key: 'RG-1', blockedBy: [blocks('RG-2'), blocks('OTHER-9')] }),
      releaseIssue({ key: 'RG-2' }),
    ]);
    expect(summary.edges.map((e) => [e.blocker.key, e.blocked.key, e.blockerInRelease])).toEqual([
      ['RG-2', 'RG-1', true],
      ['OTHER-9', 'RG-1', false],
    ]);
    expect(summary.unresolvedCount).toBe(2);
  });

  it('keeps resolved dependencies but does not count them as unresolved', () => {
    const summary = buildDependencySummary([releaseIssue({ key: 'RG-1', blockedBy: [blocks('RG-5', 'done')] })]);
    expect(summary.edges).toHaveLength(1);
    expect(summary.edges[0]?.unresolved).toBe(false);
    expect(summary.unresolvedCount).toBe(0);
    expect(summary.longestChain).toEqual([]);
  });

  it('de-duplicates the same link reported twice', () => {
    const summary = buildDependencySummary([releaseIssue({ key: 'RG-1', blockedBy: [blocks('RG-2'), blocks('RG-2')] })]);
    expect(summary.edges).toHaveLength(1);
  });

  it('finds the longest unresolved chain across multiple dependencies', () => {
    // RG-3 blocks RG-2 blocks RG-1; RG-9 blocks RG-1 directly.
    const summary = buildDependencySummary([
      releaseIssue({ key: 'RG-1', blockedBy: [blocks('RG-2'), blocks('RG-9')] }),
      releaseIssue({ key: 'RG-2', blockedBy: [blocks('RG-3')] }),
      releaseIssue({ key: 'RG-3' }),
    ]);
    expect(summary.longestChain).toEqual(['RG-3', 'RG-2', 'RG-1']);
  });

  it('terminates on circular blocking links', () => {
    const summary = buildDependencySummary([
      releaseIssue({ key: 'RG-1', blockedBy: [blocks('RG-2')] }),
      releaseIssue({ key: 'RG-2', blockedBy: [blocks('RG-1')] }),
    ]);
    expect(summary.longestChain).toHaveLength(2);
  });

  it('returns an empty summary when issues have no link metadata', () => {
    const summary = buildDependencySummary([releaseIssue(), releaseIssue()]);
    expect(summary).toEqual({ edges: [], unresolvedCount: 0, longestChain: [] });
  });
});
