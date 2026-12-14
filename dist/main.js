"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.unfurlAsanaUrls = void 0;
const core = __importStar(require("@actions/core"));
const github = __importStar(require("@actions/github"));
const rest_1 = require("@octokit/rest");
const asana = __importStar(require("asana"));
const unfurlPRBody_1 = require("./unfurlPRBody");
/**
 * Main function to unfurl Asana URLs in PR bodies
 */
async function unfurlAsanaUrls() {
    try {
        core.info('🔄 Starting Asana URL unfurling process');
        // Get inputs
        const githubToken = core.getInput('githubToken', { required: true });
        const asanaToken = core.getInput('asanaToken', { required: true });
        core.info('✅ Retrieved access tokens');
        const octokit = new rest_1.Octokit({ auth: githubToken });
        const asanaClient = asana.Client.create().useAccessToken(asanaToken);
        // Only run on pull_request event
        if (github.context.eventName !== 'pull_request') {
            core.info('⏭️ This action only runs on pull_request events. Skipping.');
            return;
        }
        const prNumber = github.context.payload.pull_request?.number;
        if (!prNumber) {
            core.setFailed('❌ Could not get pull request number from context');
            return;
        }
        core.info(`🔍 Processing PR #${prNumber}`);
        const owner = github.context.repo.owner;
        const repo = github.context.repo.repo;
        // Function to fetch task title from Asana
        const fetchTaskTitle = async (taskId) => {
            core.debug(`Fetching Asana task details for task ID: ${taskId}`);
            const task = await asanaClient.tasks.getTask(taskId);
            const taskTitle = task.name;
            core.info(`📝 Task ${taskId} title: "${taskTitle}"`);
            return taskTitle;
        };
        const { updated, updatedCount } = await (0, unfurlPRBody_1.unfurlPRBody)({
            getBody: async () => {
                const { data } = await octokit.pulls.get({ owner, repo, pull_number: prNumber });
                return data.body || '';
            },
            updateBody: async (body) => {
                await octokit.pulls.update({ owner, repo, pull_number: prNumber, body });
            },
            fetchTaskTitle,
        });
        if (updated) {
            core.info(`✅ Successfully updated PR #${prNumber} with ${updatedCount} Asana link updates`);
            core.setOutput('updated', 'true');
            core.setOutput('updatedCount', updatedCount.toString());
        }
        else {
            core.info('✅ No changes made to the PR body');
            core.setOutput('updated', 'false');
            core.setOutput('updatedCount', '0');
        }
    }
    catch (error) {
        core.setFailed(`❌ Action failed: ${error instanceof Error ? error.message : String(error)}`);
    }
}
exports.unfurlAsanaUrls = unfurlAsanaUrls;
// Run the action
unfurlAsanaUrls();
