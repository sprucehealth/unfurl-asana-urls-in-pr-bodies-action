import { unfurlPRBody } from '../unfurlPRBody';

const URL_A = 'https://app.asana.com/0/123456/789012';
const URL_B = 'https://app.asana.com/0/123456/555555';

function setup(bodies: string[], titles: Record<string, string> = { '789012': 'Task A' }) {
  const calls: string[] = [];
  let reads = 0;
  const getBody = jest.fn(async () => {
    calls.push('get');
    return bodies[Math.min(reads++, bodies.length - 1)];
  });
  const updateBody = jest.fn(async () => {
    calls.push('update');
  });
  const fetchTaskTitle = jest.fn(async (id: string) => {
    calls.push(`fetch:${id}`);
    if (!(id in titles)) {
      throw new Error('not found');
    }
    return titles[id];
  });
  return { calls, getBody, updateBody, fetchTaskTitle };
}

describe('unfurlPRBody', () => {
  test('re-reads the body after fetching titles and before writing', async () => {
    const d = setup([`- [ ] ${URL_A}`, `- [x] ${URL_A}`]);
    const result = await unfurlPRBody(d);

    expect(d.calls).toEqual(['get', 'fetch:789012', 'get', 'update']);
    expect(d.updateBody).toHaveBeenCalledWith(`- [x] [Task A](${URL_A})`);
    expect(result).toEqual({ updated: true, updatedCount: 1 });
  });

  test('keeps an edit the author made while titles were being fetched', async () => {
    const d = setup([`intro\n${URL_A}`, `intro edited\n- [x] checked\n${URL_A}`]);
    await unfurlPRBody(d);

    expect(d.updateBody).toHaveBeenCalledWith(`intro edited\n- [x] checked\n[Task A](${URL_A})`);
  });

  test('does not fetch titles again for the fresh body (no network after the re-read)', async () => {
    const d = setup([URL_A, `${URL_A}\n${URL_B}`], { '789012': 'Task A', '555555': 'Task B' });
    await unfurlPRBody(d);

    expect(d.fetchTaskTitle).toHaveBeenCalledTimes(1);
    expect(d.fetchTaskTitle).toHaveBeenCalledWith('789012');
    // The link added during the fetch has no cached title, so it is left as is for the next run.
    expect(d.updateBody).toHaveBeenCalledWith(`[Task A](${URL_A})\n${URL_B}`);
  });

  test('does not write when the fresh body is already unfurled', async () => {
    const d = setup([URL_A, `[Task A](${URL_A})`]);
    const result = await unfurlPRBody(d);

    expect(d.updateBody).not.toHaveBeenCalled();
    expect(result).toEqual({ updated: false, updatedCount: 0 });
  });

  test('does not write when the body is already up to date at the start', async () => {
    const d = setup([`[Task A](${URL_A})`]);
    await unfurlPRBody(d);

    expect(d.updateBody).not.toHaveBeenCalled();
  });

  test('skips the re-read and write when there are no Asana links', async () => {
    const d = setup(['no links here']);
    const result = await unfurlPRBody(d);

    expect(d.getBody).toHaveBeenCalledTimes(1);
    expect(d.updateBody).not.toHaveBeenCalled();
    expect(result.updated).toBe(false);
  });

  test('skips when every title fetch fails', async () => {
    const d = setup([URL_A], {});
    const result = await unfurlPRBody(d);

    expect(d.getBody).toHaveBeenCalledTimes(1);
    expect(d.updateBody).not.toHaveBeenCalled();
    expect(result.updated).toBe(false);
  });

  test('handles an empty body', async () => {
    const d = setup(['']);
    const result = await unfurlPRBody(d);

    expect(d.updateBody).not.toHaveBeenCalled();
    expect(result.updated).toBe(false);
  });

  test('does not corrupt a longer URL that starts with a cached URL', () => {
    const longer = `${URL_A}9`;
    const d = setup([URL_A, `${URL_A}\n${longer}`]);
    return unfurlPRBody(d).then(() => {
      expect(d.updateBody).toHaveBeenCalledWith(`[Task A](${URL_A})\n${longer}`);
    });
  });

  test('unfurls every bare URL when several share a line', async () => {
    const d = setup([`${URL_A} and ${URL_A}`]);
    const result = await unfurlPRBody(d);

    expect(d.updateBody).toHaveBeenCalledWith(`[Task A](${URL_A}) and [Task A](${URL_A})`);
    expect(result.updatedCount).toBe(2);
  });

  test('unfurls two different bare URLs on one line', async () => {
    const d = setup([`${URL_A} ${URL_B}`], { '789012': 'Task A', '555555': 'Task B' });
    await unfurlPRBody(d);

    expect(d.updateBody).toHaveBeenCalledWith(`[Task A](${URL_A}) [Task B](${URL_B})`);
  });

  test('keeps trailing punctuation outside the link, for every URL on a line', async () => {
    const d = setup([`QA ${URL_A}. And ${URL_B}, ok (${URL_A}).`], {
      '789012': 'Task A',
      '555555': 'Task B',
    });
    await unfurlPRBody(d);

    expect(d.updateBody).toHaveBeenCalledWith(
      `QA [Task A](${URL_A}). And [Task B](${URL_B}), ok ([Task A](${URL_A})).`
    );
  });
});
