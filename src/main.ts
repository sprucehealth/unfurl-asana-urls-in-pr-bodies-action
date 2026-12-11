import * as core from '@actions/core';
import * as github from '@actions/github';
import { Octokit } from '@octokit/rest';
import * as asana from 'asana';
import { unfurlPRBody } from './unfurlPRBody';

/**
 * Main function to unfurl Asana URLs in PR bodies
 */
export async function unfurlAsanaUrls(): Promise<void> {
  try {
    core.info('🔄 Starting Asana URL unfurling process');

    // Get inputs
    const githubToken = core.getInput('githubToken', { required: true });
    const asanaToken = core.getInput('asanaToken', { required: true });

    core.info('✅ Retrieved access tokens');

    const octokit = new Octokit({ auth: githubToken });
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
    const fetchTaskTitle = async (taskId: string): Promise<string> => {
      core.debug(`Fetching Asana task details for task ID: ${taskId}`);
      const task = await asanaClient.tasks.getTask(taskId);
      const taskTitle = task.name;
      core.info(`📝 Task ${taskId} title: "${taskTitle}"`);
      return taskTitle;
    };

    const { updated, updatedCount } = await unfurlPRBody({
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
    } else {
      core.info('✅ No changes made to the PR body');
      core.setOutput('updated', 'false');
      core.setOutput('updatedCount', '0');
    }
  } catch (error) {
    core.setFailed(`❌ Action failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

// Run the action
unfurlAsanaUrls();
