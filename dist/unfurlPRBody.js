"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.unfurlPRBody = void 0;
const getAsanaTaskGIDsFromText_1 = require("./getAsanaTaskGIDsFromText");
const transformPRBody_1 = require("./transformPRBody");
/**
 * Fetches Asana titles for the links in the current PR body, then re-reads the PR body right
 * before writing so that edits the author made while the (slow) Asana calls ran are not
 * overwritten. The transform on the fresh body uses only the cached titles, so no network call
 * happens between the re-read and the write. Links added in that window are left for the next run.
 */
async function unfurlPRBody({ getBody, updateBody, fetchTaskTitle, }) {
    const initialBody = await getBody();
    const taskIds = new Set();
    for (const url of (0, transformPRBody_1.collectAllAsanaUrls)(initialBody)) {
        const ids = (0, getAsanaTaskGIDsFromText_1.getAsanaTaskGIDsFromText)(url);
        if (ids.length === 1) {
            taskIds.add(ids[0]);
        }
    }
    const titles = new Map();
    await Promise.all([...taskIds].map(async (taskId) => {
        try {
            titles.set(taskId, await fetchTaskTitle(taskId));
        }
        catch {
            // Task fetch failed, ignore this task
        }
    }));
    if (titles.size === 0) {
        return { updated: false, updatedCount: 0 };
    }
    const freshBody = await getBody();
    const { body: newBody, updatedCount } = await (0, transformPRBody_1.transformPRBody)(freshBody, async (taskId) => {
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
exports.unfurlPRBody = unfurlPRBody;
