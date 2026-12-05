/**
 * NIP-34 Handler
 *
 * Processes NIP-34 events (Git stuff on Nostr) and executes corresponding
 * Git operations on a Forgejo instance.
 *
 * Flow:
 * 1. TOON receives NIP-34 event via ILP payment
 * 2. BLS validates payment and stores event
 * 3. BLS calls NIP34Handler.handleEvent()
 * 4. Handler maps event to Git operation
 * 5. Operation executes on Forgejo
 */

import type { Event as NostrEvent } from 'nostr-tools/pure';
import {
  ForgejoClient,
  type CreateRepositoryOptions,
} from './ForgejoClient.js';
import {
  isNIP34Event,
  REPOSITORY_ANNOUNCEMENT_KIND,
  PATCH_KIND,
  PULL_REQUEST_KIND,
  ISSUE_KIND,
} from './constants.js';
import {
  getTag,
  parseRepositoryReference,
  extractCommitMessage,
  type NIP34Event,
} from './types.js';

export interface NIP34Config {
  /** Forgejo base URL (e.g., "http://forgejo:3000") */
  forgejoUrl: string;
  /** Forgejo API token */
  forgejoToken: string;
  /** Default owner/org for repositories */
  defaultOwner: string;
  /** Git commit identity configuration */
  gitConfig?: {
    userName: string;
    userEmail: string;
  };
  /** Enable verbose logging */
  verbose?: boolean;
}

export interface HandleEventResult {
  success: boolean;
  operation:
    | 'repository'
    | 'patch'
    | 'pull_request'
    | 'issue'
    | 'status'
    | 'unsupported';
  message: string;
  metadata?: Record<string, unknown>;
}

/** One line of a patch hunk */
interface PatchHunkLine {
  kind: 'context' | 'add' | 'remove';
  text: string;
  /** True when a "\ No newline at end of file" marker follows this line */
  noNewlineAfter?: boolean;
}

/** One `@@ -oldStart,oldCount +newStart,newCount @@` hunk of a patch */
interface PatchHunk {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  lines: PatchHunkLine[];
}

/** A single file change extracted from a patch */
type ParsedFileChange =
  | { path: string; type: 'create'; content: string }
  | { path: string; type: 'delete' }
  | { path: string; type: 'modify'; hunks: PatchHunk[] };

/**
 * NIP-34 Event Handler
 *
 * Maps Nostr events to Git operations on Forgejo.
 */
export class NIP34Handler {
  private forgejo: ForgejoClient;
  private verbose: boolean;
  private defaultOwner: string;

  constructor(config: NIP34Config) {
    this.forgejo = new ForgejoClient({
      baseUrl: config.forgejoUrl,
      token: config.forgejoToken,
      defaultOwner: config.defaultOwner,
    });

    this.defaultOwner = config.defaultOwner;
    this.verbose = config.verbose ?? false;
  }

  /**
   * Handle a NIP-34 event
   *
   * This is the main entry point called by the BLS after storing an event.
   */
  async handleEvent(event: NostrEvent): Promise<HandleEventResult> {
    // Check if this is a NIP-34 event
    if (!isNIP34Event(event.kind)) {
      return {
        success: false,
        operation: 'unsupported',
        message: `Not a NIP-34 event (kind ${event.kind})`,
      };
    }

    this.log(
      `Handling NIP-34 event: kind=${event.kind} id=${event.id.substring(0, 8)}`
    );

    try {
      switch (event.kind) {
        case REPOSITORY_ANNOUNCEMENT_KIND:
          return await this.handleRepositoryAnnouncement(event as NIP34Event);

        case PATCH_KIND:
          return await this.handlePatch(event as NIP34Event);

        case PULL_REQUEST_KIND:
          return await this.handlePullRequest(event as NIP34Event);

        case ISSUE_KIND:
          return await this.handleIssue(event as NIP34Event);

        default:
          // Status events (1630-1633) - not yet implemented
          return {
            success: true,
            operation: 'status',
            message: `Status event kind ${event.kind} received (not yet implemented)`,
          };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.log(`Error handling event: ${message}`);
      return {
        success: false,
        operation: this.getOperationType(event.kind),
        message: `Failed to process event: ${message}`,
      };
    }
  }

  /**
   * Handle Repository Announcement (kind 30617)
   *
   * Creates a new repository in Forgejo.
   */
  private async handleRepositoryAnnouncement(
    event: NIP34Event
  ): Promise<HandleEventResult> {
    const repoId = getTag(event, 'd');
    const name = getTag(event, 'name') || repoId;
    const description = getTag(event, 'description');

    if (!repoId) {
      return {
        success: false,
        operation: 'repository',
        message: 'Missing required "d" tag (repository identifier)',
      };
    }

    // Extract just the repository name (remove owner prefix if present)
    // e.g., "admin/repo-name" -> "repo-name"
    const repoName = repoId.includes('/')
      ? (repoId.split('/').pop() ?? repoId)
      : repoId;

    this.log(`Creating repository: ${repoName}`);

    const options: CreateRepositoryOptions = {
      name: repoName,
      description: description || name,
      private: false,
      auto_init: true,
    };

    const repo = await this.forgejo.createRepository(options);

    this.log(`Repository created: ${repo.html_url}`);

    return {
      success: true,
      operation: 'repository',
      message: `Repository "${repoName}" created`,
      metadata: {
        repoId: repoName,
        htmlUrl: repo.html_url,
        cloneUrl: repo.clone_url,
      },
    };
  }

  /**
   * Handle Patch (kind 1617)
   *
   * Applies a patch to a repository via Forgejo API and creates a pull request.
   */
  private async handlePatch(event: NIP34Event): Promise<HandleEventResult> {
    const aTag = getTag(event, 'a');
    const patchContent = event.content;

    if (!aTag) {
      return {
        success: false,
        operation: 'patch',
        message: 'Missing required "a" tag (repository reference)',
      };
    }

    const repoRef = parseRepositoryReference(aTag);
    const owner = this.defaultOwner;
    // Extract just the repository name (remove owner prefix if present)
    const repoName = repoRef.repoId.includes('/')
      ? (repoRef.repoId.split('/').pop() ?? repoRef.repoId)
      : repoRef.repoId;

    // Check if repository exists
    const exists = await this.forgejo.repositoryExists(owner, repoName);
    if (!exists) {
      return {
        success: false,
        operation: 'patch',
        message: `Repository ${owner}/${repoName} does not exist`,
      };
    }

    this.log(`Applying patch to ${owner}/${repoName}`);

    // Parse patch to extract file changes
    const patchInfo = this.parsePatch(patchContent);
    if (!patchInfo) {
      return {
        success: false,
        operation: 'patch',
        message: 'Failed to parse patch content',
      };
    }

    const patchBranch = `patch-${event.id.substring(0, 8)}`;
    const commitMessage = extractCommitMessage(patchContent);

    try {
      // Create a new branch via API
      await this.forgejo.createBranch(owner, repoName, patchBranch, 'main');

      // Apply each file change via API
      for (const file of patchInfo.files) {
        // Check if file exists on the branch to get its SHA for updates
        const existingFile = await this.forgejo.getFileContent(
          owner,
          repoName,
          file.path,
          patchBranch
        );

        if (file.type === 'delete') {
          // The file is already absent: the patch's end state holds.
          if (existingFile) {
            await this.forgejo.deleteFile({
              owner,
              repo: repoName,
              filepath: file.path,
              message: commitMessage,
              branch: patchBranch,
              sha: existingFile.sha,
            });
          }
          continue;
        }

        let newContent: string;
        if (file.type === 'create') {
          newContent = file.content;
        } else {
          if (!existingFile) {
            throw new Error(
              `Patch modifies ${file.path}, but the file does not exist in ${owner}/${repoName}`
            );
          }
          const existingContent = Buffer.from(
            existingFile.content,
            'base64'
          ).toString('utf-8');
          newContent = this.applyPatchHunks(
            existingContent,
            file.hunks,
            file.path
          );
        }

        await this.forgejo.createOrUpdateFile({
          owner,
          repo: repoName,
          filepath: file.path,
          content: Buffer.from(newContent).toString('base64'),
          message: commitMessage,
          branch: patchBranch,
          sha: existingFile?.sha, // Include SHA if file exists (for update)
        });
      }

      // Create pull request via API
      const pr = await this.forgejo.createPullRequest({
        owner,
        repo: repoName,
        title: commitMessage,
        head: patchBranch,
        base: 'main',
        body: `Patch from Nostr event: ${event.id}\n\nAuthor: ${event.pubkey}`,
      });

      this.log(`Pull request created: ${pr.html_url}`);

      return {
        success: true,
        operation: 'patch',
        message: `Patch applied and PR #${pr.number} created`,
        metadata: {
          branch: patchBranch,
          prNumber: pr.number,
          prUrl: pr.html_url,
        },
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      return {
        success: false,
        operation: 'patch',
        message: `Failed to apply patch: ${message}`,
      };
    }
  }

  /**
   * Handle Pull Request (kind 1618)
   *
   * Creates an issue documenting the pull request (simplified approach without git).
   */
  private async handlePullRequest(
    event: NIP34Event
  ): Promise<HandleEventResult> {
    const aTag = getTag(event, 'a');
    const cloneUrl = getTag(event, 'clone');
    const commitTip = getTag(event, 'c');
    const subject = getTag(event, 'subject');

    if (!aTag || !cloneUrl || !commitTip) {
      return {
        success: false,
        operation: 'pull_request',
        message: 'Missing required tags: a, clone, c',
      };
    }

    const repoRef = parseRepositoryReference(aTag);
    const owner = this.defaultOwner;
    // Extract just the repository name (remove owner prefix if present)
    const repoName = repoRef.repoId.includes('/')
      ? (repoRef.repoId.split('/').pop() ?? repoRef.repoId)
      : repoRef.repoId;

    this.log(`Creating PR issue for ${owner}/${repoName} from ${cloneUrl}`);

    // Create an issue documenting the pull request
    const issueBody = `
**Pull Request from Nostr**

A pull request was submitted via NIP-34 event.

**Details:**
- Source Repository: ${cloneUrl}
- Commit: ${commitTip}
- Nostr Event: ${event.id}
- Author: ${event.pubkey}

**To apply this pull request:**
1. Clone the source repository: \`git clone ${cloneUrl}\`
2. Fetch the specific commit: \`git fetch origin ${commitTip}\`
3. Create a branch: \`git checkout -b pr-${event.id.substring(0, 8)} ${commitTip}\`
4. Push to this repository and create a PR manually

${event.content}
`;

    const issue = await this.forgejo.createIssue({
      owner,
      repo: repoName,
      title: subject || `Pull Request from ${event.pubkey.substring(0, 8)}`,
      body: issueBody,
    });

    this.log(`PR issue created: ${issue.html_url}`);

    return {
      success: true,
      operation: 'pull_request',
      message: `PR documented as issue #${issue.number}`,
      metadata: {
        issueNumber: issue.number,
        issueUrl: issue.html_url,
      },
    };
  }

  /**
   * Handle Issue (kind 1621)
   *
   * Creates an issue in Forgejo.
   */
  private async handleIssue(event: NIP34Event): Promise<HandleEventResult> {
    const aTag = getTag(event, 'a');
    const subject = getTag(event, 'subject');
    const body = event.content;

    if (!aTag || !subject) {
      return {
        success: false,
        operation: 'issue',
        message: 'Missing required tags: a, subject',
      };
    }

    const repoRef = parseRepositoryReference(aTag);
    const owner = this.defaultOwner;
    // Extract just the repository name (remove owner prefix if present)
    const repoName = repoRef.repoId.includes('/')
      ? (repoRef.repoId.split('/').pop() ?? repoRef.repoId)
      : repoRef.repoId;

    this.log(`Creating issue in ${owner}/${repoName}`);

    const issue = await this.forgejo.createIssue({
      owner,
      repo: repoName,
      title: subject,
      body: `${body}\n\n---\nSubmitted via Nostr event: ${event.id}\nAuthor: ${event.pubkey}`,
    });

    this.log(`Issue created: ${issue.html_url}`);

    return {
      success: true,
      operation: 'issue',
      message: `Issue #${issue.number} created`,
      metadata: {
        issueNumber: issue.number,
        issueUrl: issue.html_url,
      },
    };
  }

  /**
   * Get operation type from event kind
   */
  private getOperationType(
    kind: number
  ):
    | 'repository'
    | 'patch'
    | 'pull_request'
    | 'issue'
    | 'status'
    | 'unsupported' {
    switch (kind) {
      case REPOSITORY_ANNOUNCEMENT_KIND:
        return 'repository';
      case PATCH_KIND:
        return 'patch';
      case PULL_REQUEST_KIND:
        return 'pull_request';
      case ISSUE_KIND:
        return 'issue';
      case 1630:
      case 1631:
      case 1632:
      case 1633:
        return 'status';
      default:
        return 'unsupported';
    }
  }

  /**
   * Parse git format-patch output to extract file changes
   *
   * Each file section becomes a create (full content), a delete, or a
   * modify (a list of hunks to apply to the existing file). A modify is
   * never reduced to its '+' lines: doing so silently truncated the file
   * to just the added lines, and a deletion-only patch produced no '+'
   * lines at all and was rejected as unparseable.
   */
  private parsePatch(
    patchContent: string
  ): { files: ParsedFileChange[] } | null {
    try {
      const files: ParsedFileChange[] = [];

      // Look for diff --git lines to identify files
      const diffPattern = /diff --git a\/(.*?) b\/(.*?)$/gm;
      const matches = [...patchContent.matchAll(diffPattern)];

      if (matches.length === 0) {
        return null;
      }

      for (let m = 0; m < matches.length; m++) {
        const match = matches[m];
        if (!match || !match[1] || !match[2]) continue;

        const sectionStart = match.index ?? 0;
        const sectionEnd = matches[m + 1]?.index ?? patchContent.length;
        const section = patchContent.substring(sectionStart, sectionEnd);

        const change = this.parseFileSection(section, match[1], match[2]);
        if (change) {
          files.push(change);
        }
      }

      return files.length > 0 ? { files } : null;
    } catch (error) {
      this.log(
        `Error parsing patch: ${error instanceof Error ? error.message : 'Unknown'}`
      );
      return null;
    }
  }

  /**
   * Parse one `diff --git` file section of a patch
   *
   * Returns undefined for sections that carry no applicable content
   * (binary files, rename-only sections).
   */
  private parseFileSection(
    section: string,
    aPath: string,
    bPath: string
  ): ParsedFileChange | undefined {
    const lines = section.split('\n');
    let isNew = false;
    let isDeleted = false;
    let oldPath = aPath;
    let newPath = bPath;
    const hunks: PatchHunk[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? '';
      if (line.startsWith('--- ')) {
        const p = line.substring(4);
        if (p === '/dev/null') {
          isNew = true;
        } else if (p.startsWith('a/')) {
          oldPath = p.substring(2);
        }
      } else if (line.startsWith('+++ ')) {
        const p = line.substring(4);
        if (p === '/dev/null') {
          isDeleted = true;
        } else if (p.startsWith('b/')) {
          newPath = p.substring(2);
        }
      } else if (line.startsWith('@@ ')) {
        const parsed = this.parseHunk(lines, i);
        hunks.push(parsed.hunk);
        i = parsed.nextIndex - 1;
      }
    }

    if (isDeleted) {
      return { path: oldPath, type: 'delete' };
    }

    if (isNew) {
      const addLines =
        hunks.length > 0
          ? hunks.flatMap((hunk) =>
              hunk.lines
                .filter((line) => line.kind === 'add')
                .map((line) => line.text)
            )
          : lines
              .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
              .map((line) => line.substring(1));
      const lastLine = hunks[hunks.length - 1]?.lines.at(-1);
      const endsWithNewline = !(lastLine?.noNewlineAfter ?? false);
      return {
        path: newPath,
        type: 'create',
        content:
          addLines.join('\n') +
          (addLines.length > 0 && endsWithNewline ? '\n' : ''),
      };
    }

    if (hunks.length > 0) {
      return { path: newPath, type: 'modify', hunks };
    }

    return undefined;
  }

  /**
   * Parse one hunk starting at the `@@` header line
   *
   * Consumes exactly the line counts the header declares, so trailing
   * format-patch boilerplate (the `-- ` signature, the version line) is
   * never mistaken for patch content. Throws on malformed input.
   */
  private parseHunk(
    lines: string[],
    start: number
  ): { hunk: PatchHunk; nextIndex: number } {
    const header = lines[start] ?? '';
    const headerMatch = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(
      header
    );
    if (!headerMatch) {
      throw new Error(`Malformed patch hunk header: ${header}`);
    }

    const hunk: PatchHunk = {
      oldStart: parseInt(headerMatch[1] ?? '0', 10),
      oldCount:
        headerMatch[2] === undefined ? 1 : parseInt(headerMatch[2], 10),
      newStart: parseInt(headerMatch[3] ?? '0', 10),
      newCount:
        headerMatch[4] === undefined ? 1 : parseInt(headerMatch[4], 10),
      lines: [],
    };

    let oldSeen = 0;
    let newSeen = 0;
    let j = start + 1;
    while (
      j < lines.length &&
      (oldSeen < hunk.oldCount || newSeen < hunk.newCount)
    ) {
      const raw = lines[j] ?? '';
      if (raw.startsWith('\\')) {
        // "\ No newline at end of file" annotates the previous line
        const prev = hunk.lines[hunk.lines.length - 1];
        if (prev) {
          prev.noNewlineAfter = true;
        }
        j++;
        continue;
      }
      const prefix = raw.charAt(0);
      if (prefix === ' ') {
        hunk.lines.push({ kind: 'context', text: raw.substring(1) });
        oldSeen++;
        newSeen++;
      } else if (prefix === '-') {
        hunk.lines.push({ kind: 'remove', text: raw.substring(1) });
        oldSeen++;
      } else if (prefix === '+') {
        hunk.lines.push({ kind: 'add', text: raw.substring(1) });
        newSeen++;
      } else if (raw === '') {
        // Lenient: a bare empty line is an empty context line
        hunk.lines.push({ kind: 'context', text: '' });
        oldSeen++;
        newSeen++;
      } else {
        break;
      }
      j++;
    }

    // A "\ No newline at end of file" marker for the hunk's last line sits
    // after the declared line counts are already satisfied
    if ((lines[j] ?? '').startsWith('\\')) {
      const prev = hunk.lines[hunk.lines.length - 1];
      if (prev) {
        prev.noNewlineAfter = true;
      }
      j++;
    }

    if (oldSeen !== hunk.oldCount || newSeen !== hunk.newCount) {
      throw new Error(
        `Malformed patch hunk: header declares ${hunk.oldCount}/${hunk.newCount} old/new lines, found ${oldSeen}/${newSeen}`
      );
    }

    return { hunk, nextIndex: j };
  }

  /**
   * Apply parsed hunks to a file's existing content
   *
   * Context and removed lines are verified against the existing content;
   * a mismatch throws instead of writing a corrupted file.
   */
  private applyPatchHunks(
    existingContent: string,
    hunks: PatchHunk[],
    path: string
  ): string {
    const endsWithNewline =
      existingContent.length === 0 || existingContent.endsWith('\n');
    const oldLines =
      existingContent.length === 0
        ? []
        : existingContent.replace(/\n$/, '').split('\n');

    const result: string[] = [];
    let cursor = 0; // first old line not yet copied to the result
    let resultEndsWithNewline = endsWithNewline;

    for (const hunk of hunks) {
      // With a zero old count, oldStart is the line after which to insert
      const startIdx = hunk.oldCount === 0 ? hunk.oldStart : hunk.oldStart - 1;
      if (startIdx < cursor || startIdx > oldLines.length) {
        throw new Error(
          `Patch does not apply to ${path}: hunk at old line ${hunk.oldStart} is out of range`
        );
      }

      // Copy the untouched lines before this hunk
      while (cursor < startIdx) {
        result.push(oldLines[cursor] ?? '');
        cursor++;
      }

      let p = startIdx;
      let emitted = false;
      let lastEmittedNoNewline = false;
      for (const line of hunk.lines) {
        if (line.kind === 'add') {
          result.push(line.text);
          emitted = true;
          lastEmittedNoNewline = line.noNewlineAfter ?? false;
          continue;
        }
        if (oldLines[p] !== line.text) {
          throw new Error(
            `Patch does not apply to ${path}: expected ${JSON.stringify(line.text)} at line ${p + 1}, found ${JSON.stringify(oldLines[p])}`
          );
        }
        p++;
        if (line.kind === 'context') {
          result.push(line.text);
          emitted = true;
          lastEmittedNoNewline = line.noNewlineAfter ?? false;
        }
      }
      cursor = p;

      if (cursor === oldLines.length) {
        // The hunk reaches the end of the file, so it decides whether the
        // result ends with a newline. A hunk that only removes trailing
        // lines leaves a line that was followed by more content, which
        // keeps its newline; an emptied file has no content at all.
        resultEndsWithNewline = emitted
          ? !lastEmittedNoNewline
          : result.length > 0;
      }
    }

    // Copy the untouched lines after the last hunk
    while (cursor < oldLines.length) {
      result.push(oldLines[cursor] ?? '');
      cursor++;
    }

    return (
      result.join('\n') +
      (resultEndsWithNewline && result.length > 0 ? '\n' : '')
    );
  }

  /**
   * Log message if verbose mode is enabled
   */
  private log(message: string): void {
    if (this.verbose) {
      console.log(`[NIP34] ${message}`);
    }
  }
}
