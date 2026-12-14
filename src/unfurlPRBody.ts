import { getAsanaTaskGIDsFromText } from './getAsanaTaskGIDsFromText';
import { collectAllAsanaUrls, transformPRBody } from './transformPRBody';

export interface UnfurlDeps {
  /** Reads the current PR body from GitHub. */
  getBody: () => Promise<string>;
  /** Writes a new PR body to GitHub. */
  updateBody: (body: string) => Promise<void>;
  /** Looks up an Asana task title (network call). */
  fetchTaskTitle: (taskId: string) => Promise<string>;
}

export interface UnfurlResult {
  updated: boolean;
  updatedCount: number;
}

/**
 * Fetches Asana titles for the links in the current PR body, then re-reads the PR body right
 * before writing so that edits the author made while the (slow) Asana calls ran are not
 * overwritten. The transform on the fresh body uses only the cached titles, so no network call
 * happens between the re-read and the write. Links added in that window are left for the next run.
 */
export async function unfurlPRBody({
  getBody,
  updateBody,
  fetchTaskTitle,
}: UnfurlDeps): Promise<UnfurlResult> {
  const initialBody = await getBody();

  const taskIds = new Set<string>();
  for (const url of collectAllAsanaUrls(initialBody)) {
    const ids = getAsanaTaskGIDsFromText(url);
    if (ids.length === 1) {
      taskIds.add(ids[0]);
    }
  }

  const titles = new Map<string, string>();
  await Promise.all(
    [...taskIds].map(async (taskId) => {
      try {
        titles.set(taskId, await fetchTaskTitle(taskId));
      } catch {
        // Task fetch failed, ignore this task
      }
    })
  );

  if (titles.size === 0) {
    return { updated: false, updatedCount: 0 };
  }

  const freshBody = await getBody();
  const { body: newBody, updatedCount } = await transformPRBody(freshBody, async (taskId) => {
    const title = titles.get(taskId);
    if (title === undefined) {
      throw new Error(`No cached title for task ${taskId}`);
    }
    return title;
  });

  if (newBody === freshBody) {
    return { updated: false, updatedCount: 0 };
  }

  await updateBody(newBody);
  return { updated: true, updatedCount };
}
