import type { DependencyEdge, DependencySummary } from '../shared/contracts';
import type { ReleaseIssue } from './model';

/**
 * Builds the dependency picture for a release from Jira "Blocks" links.
 *
 * Only relationships Jira actually records are used. A dependency is
 * "unresolved" while the blocking issue is not in Jira's "done" status
 * category. An unknown status category is treated as unresolved for display,
 * but the risk engine only raises a finding when the evidence is explicit.
 */
export function buildDependencySummary(issues: ReadonlyArray<ReleaseIssue>): DependencySummary {
  const releaseIssueKeys = new Set(issues.map((issue) => issue.key));

  // One edge per (blocker, blocked) pair. A pair can appear twice if Jira has
  // duplicate links, so we de-duplicate by key.
  const edgesByKey = new Map<string, DependencyEdge>();
  for (const issue of issues) {
    for (const link of issue.blockedBy) {
      const edgeKey = `${link.blocker.key}->${issue.key}`;
      if (edgesByKey.has(edgeKey)) {
        continue;
      }
      edgesByKey.set(edgeKey, {
        blocked: stripLinks(issue),
        blocker: link.blocker,
        linkType: link.linkType,
        blockerInRelease: releaseIssueKeys.has(link.blocker.key),
        unresolved: link.blocker.statusCategory !== 'done',
      });
    }
  }

  const edges = [...edgesByKey.values()];
  return {
    edges,
    unresolvedCount: edges.filter((edge) => edge.unresolved).length,
    longestChain: findLongestUnresolvedChain(edges),
  };
}

/** Removes the `blockedBy` array so DTOs stay flat and serialisable. */
function stripLinks(issue: ReleaseIssue): DependencyEdge['blocked'] {
  const { blockedBy: _ignored, labels: _labels, ...summary } = issue;
  return summary;
}

/**
 * Finds the longest chain of unresolved blocking relationships, for example
 * A blocks B, B blocks C gives ["A", "B", "C"]. Cycles (which Jira allows)
 * are handled by never revisiting an issue already on the current path.
 */
export function findLongestUnresolvedChain(edges: ReadonlyArray<DependencyEdge>): string[] {
  // Adjacency list: blocker key -> keys of the issues it blocks.
  const blocks = new Map<string, string[]>();
  for (const edge of edges) {
    if (!edge.unresolved) {
      continue;
    }
    const targets = blocks.get(edge.blocker.key) ?? [];
    targets.push(edge.blocked.key);
    blocks.set(edge.blocker.key, targets);
  }

  let longest: string[] = [];

  // Path enumeration can grow quickly on densely linked graphs, so cap the
  // work. Real release graphs are small; the cap only protects the function
  // timeout. The result is still a real chain, just possibly not the longest.
  const MAX_STEPS = 20_000;
  let steps = 0;

  const walk = (key: string, path: string[]): void => {
    steps += 1;
    if (steps > MAX_STEPS) {
      return;
    }
    const nextPath = [...path, key];
    if (nextPath.length > longest.length) {
      longest = nextPath;
    }
    for (const next of blocks.get(key) ?? []) {
      if (!nextPath.includes(next)) {
        walk(next, nextPath);
      }
    }
  };

  // Sorting makes the result deterministic when several chains tie.
  for (const start of [...blocks.keys()].sort()) {
    walk(start, []);
  }

  // A single issue is not a chain.
  return longest.length >= 2 ? longest : [];
}
