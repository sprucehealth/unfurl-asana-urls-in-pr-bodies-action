"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.collectAllAsanaUrls = exports.transformPRBody = void 0;
const getAsanaTaskGIDsFromText_1 = require("./getAsanaTaskGIDsFromText");
/**
 * Transforms a PR body by unfurling Asana URLs into markdown links with task titles
 * @param body The original PR body
 * @param fetchTaskTitle Function to fetch Asana task title (allows mocking in tests)
 * @returns The transformed PR body and metadata about changes
 */
async function transformPRBody(body, fetchTaskTitle) {
    if (!body) {
        return { body: '', changesApplied: false, updatedCount: 0 };
    }
    // Map to store task IDs and their titles
    const taskInfoMap = new Map();
    // First, collect all Asana URLs from the text
    const allAsanaUrls = collectAllAsanaUrls(body);
    // Fetch all task titles in parallel (for performance)
    await Promise.all([...new Set(allAsanaUrls)].map(async (url) => {
        const taskIds = (0, getAsanaTaskGIDsFromText_1.getAsanaTaskGIDsFromText)(url);
        if (taskIds.length === 1) {
            try {
                const title = await fetchTaskTitle(taskIds[0]);
                const safeTitle = sanitizeTitleForMarkdown(title);
                taskInfoMap.set(url, { id: taskIds[0], title, safeTitle });
            }
            catch {
                // Task fetch failed, ignore this URL
            }
        }
    }));
    // No tasks found or all fetches failed
    if (taskInfoMap.size === 0) {
        return { body, changesApplied: false, updatedCount: 0 };
    }
    // Process line by line to avoid nested markdown issues
    const lines = body.split('\n');
    let replacementCount = 0;
    for (let i = 0; i < lines.length; i++) {
        let line = lines[i];
        // A reference definition (`[label]: url`) is never rewritten: its destination must stay a URL.
        if (/^ {0,3}\[[^\]]*\]:/.test(line)) {
            continue;
        }
        // First, handle existing markdown links with Asana URLs. Links are found with balanced
        // brackets, so a label like `Validate "[Web] Title"` is one link. Only a link whose label has
        // no brackets is relabelled; the others are left exactly as written.
        const links = findInlineLinks(line);
        for (const link of [...links].reverse()) {
            const taskInfo = taskInfoMap.get(link.url);
            if (!taskInfo) {
                continue;
            }
            replacementCount++;
            if (link.label !== taskInfo.title &&
                link.label !== taskInfo.safeTitle &&
                !link.label.includes('[') &&
                !link.label.includes(']')) {
                line = `${line.substring(0, link.start)}[${taskInfo.safeTitle}](${link.url})${line.substring(link.end)}`;
            }
        }
        // Then, handle plain URLs (making sure not to match URLs within markdown links)
        // We need to re-check what's in the line after above replacements
        const updatedLine = line;
        const markdownIndices = findInlineLinks(updatedLine);
        // Collect the exact URL spans on the line (a URL ends at whitespace or a bracket, so one URL
        // that is a prefix of another is never matched inside it), then replace each span once, from
        // right to left so earlier offsets stay valid.
        const spans = [
            ...updatedLine.matchAll(/https:\/\/app\.asana\.com\/(?:(?!,https:\/\/)[^\s<>"()|])*[^\s<>"().,;:!?…|]/g),
        ]
            .map((match) => ({ url: match[0], start: match.index }))
            .filter(({ url, start }) => taskInfoMap.has(url) &&
            updatedLine[start - 1] !== '<' &&
            // After a backslash the `[` we would write is escaped, so the next run would not see a
            // link and would wrap the URL again.
            updatedLine[start - 1] !== '\\' &&
            !markdownIndices.some((range) => start >= range.start && start + url.length <= range.end));
        for (const { url, start } of spans.reverse()) {
            const taskInfo = taskInfoMap.get(url);
            line = `${line.substring(0, start)}[${taskInfo.safeTitle}](${url})${line.substring(start + url.length)}`;
            replacementCount++;
        }
        // Update the line in the array
        lines[i] = line;
    }
    // Join the lines back together to form the updated body
    const newBody = lines.join('\n');
    return {
        body: newBody,
        changesApplied: replacementCount > 0,
        updatedCount: replacementCount,
    };
}
exports.transformPRBody = transformPRBody;
/**
 * Finds inline markdown links (`[label](url)`) on one line. The label may contain balanced
 * square brackets, e.g. `[Validate "[Web] Title"](url)`.
 */
function findInlineLinks(line) {
    const links = [];
    let i = 0;
    while (i < line.length) {
        if (line[i] !== '[' || line[i - 1] === '\\') {
            i++;
            continue;
        }
        let depth = 0;
        let labelEnd = -1;
        for (let j = i; j < line.length; j++) {
            if (line[j] === '\\') {
                j++;
            }
            else if (line[j] === '`') {
                // Brackets inside a code span are literal text, e.g. [Handle `[` in names](url).
                let run = 1;
                while (line[j + run] === '`') {
                    run++;
                }
                const fence = '`'.repeat(run);
                const close = line.indexOf(fence, j + run);
                if (close === -1) {
                    j += run - 1;
                }
                else {
                    j = close + run - 1;
                }
            }
            else if (line[j] === '[') {
                depth++;
            }
            else if (line[j] === ']') {
                depth--;
                if (depth === 0) {
                    labelEnd = j;
                    break;
                }
            }
        }
        if (labelEnd === -1 || line[labelEnd + 1] !== '(') {
            i++;
            continue;
        }
        let parenDepth = 0;
        let urlEnd = -1;
        for (let j = labelEnd + 1; j < line.length; j++) {
            if (line[j] === '(') {
                parenDepth++;
            }
            else if (line[j] === ')') {
                parenDepth--;
                if (parenDepth === 0) {
                    urlEnd = j;
                    break;
                }
            }
        }
        if (urlEnd === -1) {
            i++;
            continue;
        }
        links.push({
            start: i,
            end: urlEnd + 1,
            label: line.substring(i + 1, labelEnd),
            url: line.substring(labelEnd + 2, urlEnd),
        });
        i = urlEnd + 1;
    }
    return links;
}
/**
 * Sanitizes a title for use in markdown links by replacing square brackets with parentheses
 * @param title The original title
 * @returns A sanitized version of the title safe for markdown links
 */
function sanitizeTitleForMarkdown(title) {
    // The body is processed line by line, so a newline in the title (Asana task names can end
    // with one) would split the link and get it wrapped again on the next edit.
    // Backslashes are escaped so a title ending in `\` cannot escape the closing `]`, and pipes so
    // the link does not split a table cell.
    return title
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/\[/g, '(')
        .replace(/\]/g, ')')
        .replace(/\\/g, '\\\\')
        .replace(/\|/g, '\\|');
}
/**
 * Collects all Asana URLs from a text
 * @param text The text to search for Asana URLs
 * @returns Array of Asana URLs
 */
function collectAllAsanaUrls(text) {
    const asanaUrlRegex = /https:\/\/app\.asana\.com\/(?:(?!,https:\/\/)[^\s<>"()|])*[^\s<>"().,;:!?…|]/g;
    const matches = [...text.matchAll(asanaUrlRegex)];
    return matches.map((match) => match[0]);
}
exports.collectAllAsanaUrls = collectAllAsanaUrls;
