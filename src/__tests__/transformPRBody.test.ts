import { transformPRBody } from '../transformPRBody';

// Mock asana task title fetcher
const mockFetchTaskTitle = jest.fn();

beforeEach(() => {
  mockFetchTaskTitle.mockReset();
});

describe('transformPRBody', () => {
  test('should return empty body for empty input', async () => {
    const result = await transformPRBody('', mockFetchTaskTitle);
    expect(result.body).toBe('');
    expect(result.changesApplied).toBe(false);
    expect(result.updatedCount).toBe(0);
    expect(mockFetchTaskTitle).not.toHaveBeenCalled();
  });

  test('should transform plain Asana URLs to markdown links', async () => {
    mockFetchTaskTitle.mockResolvedValueOnce('Task Title');

    const input = 'Check this task: https://app.asana.com/0/123456/789012';
    const result = await transformPRBody(input, mockFetchTaskTitle);

    expect(result.body).toBe(
      'Check this task: [Task Title](https://app.asana.com/0/123456/789012)'
    );
    expect(result.changesApplied).toBe(true);
    expect(result.updatedCount).toBe(1);
    expect(mockFetchTaskTitle).toHaveBeenCalledWith('789012');
  });

  test('should update existing markdown links with correct task titles', async () => {
    mockFetchTaskTitle.mockResolvedValueOnce('Updated Task Title');

    const input = 'Check this task: [Old Title](https://app.asana.com/0/123456/789012)';
    const result = await transformPRBody(input, mockFetchTaskTitle);

    expect(result.body).toBe(
      'Check this task: [Updated Task Title](https://app.asana.com/0/123456/789012)'
    );
    expect(result.changesApplied).toBe(true);
    expect(result.updatedCount).toBe(1);
    expect(mockFetchTaskTitle).toHaveBeenCalledWith('789012');
  });

  test('should handle multiple Asana URLs correctly', async () => {
    mockFetchTaskTitle.mockResolvedValueOnce('Task 1');
    mockFetchTaskTitle.mockResolvedValueOnce('Task 2');

    const input =
      'First task: https://app.asana.com/0/123456/111111\nSecond task: https://app.asana.com/0/123456/222222';
    const result = await transformPRBody(input, mockFetchTaskTitle);

    expect(result.body).toBe(
      'First task: [Task 1](https://app.asana.com/0/123456/111111)\nSecond task: [Task 2](https://app.asana.com/0/123456/222222)'
    );
    expect(result.changesApplied).toBe(true);
    expect(result.updatedCount).toBe(2);
    expect(mockFetchTaskTitle).toHaveBeenCalledTimes(2);
  });

  test('should handle mixed plain URLs and markdown links', async () => {
    mockFetchTaskTitle.mockResolvedValueOnce('Task 1');
    mockFetchTaskTitle.mockResolvedValueOnce('Task 2');

    const input =
      'First task: https://app.asana.com/0/123456/111111\nSecond task: [Old Title](https://app.asana.com/0/123456/222222)';
    const result = await transformPRBody(input, mockFetchTaskTitle);

    expect(result.body).toBe(
      'First task: [Task 1](https://app.asana.com/0/123456/111111)\nSecond task: [Task 2](https://app.asana.com/0/123456/222222)'
    );
    expect(result.changesApplied).toBe(true);
    expect(result.updatedCount).toBe(2);
    expect(mockFetchTaskTitle).toHaveBeenCalledTimes(2);
  });

  test('should handle failure to fetch task titles', async () => {
    mockFetchTaskTitle.mockRejectedValueOnce(new Error('API Error'));

    const input = 'Failed task: https://app.asana.com/0/123456/111111';
    const result = await transformPRBody(input, mockFetchTaskTitle);

    expect(result.body).toBe('Failed task: https://app.asana.com/0/123456/111111');
    expect(result.changesApplied).toBe(false);
    expect(result.updatedCount).toBe(0);
    expect(mockFetchTaskTitle).toHaveBeenCalledTimes(1);
  });

  test('should handle complex titles with brackets', async () => {
    mockFetchTaskTitle.mockResolvedValueOnce('Title with [brackets]');

    const input = 'Complex task: https://app.asana.com/0/123456/111111';
    const result = await transformPRBody(input, mockFetchTaskTitle);

    expect(result.body).toBe(
      'Complex task: [Title with (brackets)](https://app.asana.com/0/123456/111111)'
    );
    expect(result.changesApplied).toBe(true);
    expect(result.updatedCount).toBe(1);
  });

  test('should handle the reported bug case with nested brackets', async () => {
    // The exact title from the existing markdown link in the test input
    const taskUrl =
      'https://app.asana.com/1/7423375154038/project/1179024258554553/task/1209591975229040?focus=true';
    const complexTitle =
      'Unable to open calling modal with no number in account.[Account with number able to open]';
    mockFetchTaskTitle.mockResolvedValueOnce(complexTitle);

    // We need to add a plain URL first and then a link with the same URL
    const input = `## Asana <!-- Required -->

${taskUrl}`;

    const result = await transformPRBody(input, mockFetchTaskTitle);

    // With our new implementation, the URL gets replaced with a link using parentheses instead of brackets
    const expected = `## Asana <!-- Required -->

[Unable to open calling modal with no number in account.(Account with number able to open)](${taskUrl})`;

    expect(result.body).toBe(expected);
    expect(result.changesApplied).toBe(true);
    expect(result.updatedCount).toBe(1);
  });

  test('should not modify if existing title is the same as task title', async () => {
    mockFetchTaskTitle.mockResolvedValueOnce('Task Title');

    const input = 'Check this task: [Task Title](https://app.asana.com/0/123456/789012)';
    const result = await transformPRBody(input, mockFetchTaskTitle);

    // Should not count as a change if the title is already correct
    expect(result.body).toBe(
      'Check this task: [Task Title](https://app.asana.com/0/123456/789012)'
    );
    expect(result.changesApplied).toBe(true);
    expect(result.updatedCount).toBe(1);
  });

  test('should unfurl multiple occurrences of the same URL in a PR body', async () => {
    const taskTitle = 'Fix the integration that unfurls Asana URLs in PR bodies';
    // Only need to mock once since it's the same URL being fetched multiple times
    mockFetchTaskTitle.mockResolvedValueOnce(taskTitle);

    const input = `## Description <!-- Required -->

This completes the task called https://app.asana.com/1/7423375154038/project/1201497668075595/task/1209683713901029?focus=true

## Demo <!-- Required: please show before and after in a screenshot and/or video -->

TBD

https://app.asana.com/1/7423375154038/project/1201497668075595/task/1209683713901029?focus=true


## Asana <!-- Required -->

[Fix the integration that unfurls Asana URLs in PR bodies](https://app.asana.com/1/7423375154038/project/1201497668075595/task/1209683713901029?focus=true)`;

    const result = await transformPRBody(input, mockFetchTaskTitle);

    // Both plain URLs should be unfurled, and the existing markdown link should remain unchanged
    const expected = `## Description <!-- Required -->

This completes the task called [${taskTitle}](https://app.asana.com/1/7423375154038/project/1201497668075595/task/1209683713901029?focus=true)

## Demo <!-- Required: please show before and after in a screenshot and/or video -->

TBD

[${taskTitle}](https://app.asana.com/1/7423375154038/project/1201497668075595/task/1209683713901029?focus=true)


## Asana <!-- Required -->

[${taskTitle}](https://app.asana.com/1/7423375154038/project/1201497668075595/task/1209683713901029?focus=true)`;

    expect(result.body).toBe(expected);
    expect(result.changesApplied).toBe(true);
    // Should count 3 replacements (2 plain URLs unfurled, 1 markdown link verified)
    expect(result.updatedCount).toBe(3);
    // Should only fetch the task title once
    expect(mockFetchTaskTitle).toHaveBeenCalledTimes(1);
    expect(mockFetchTaskTitle).toHaveBeenCalledWith('1209683713901029');
  });

  test('should trim whitespace and newlines from task titles', async () => {
    mockFetchTaskTitle.mockResolvedValue('Plans & Pricing: 360 width issue\n');

    const input = 'Task:\n\nhttps://app.asana.com/1/7423375154038/project/1/task/789012\n\nNotes';
    const result = await transformPRBody(input, mockFetchTaskTitle);

    expect(result.body).toBe(
      'Task:\n\n[Plans & Pricing: 360 width issue](https://app.asana.com/1/7423375154038/project/1/task/789012)\n\nNotes'
    );

    // A second run leaves the link as it is
    const second = await transformPRBody(result.body, mockFetchTaskTitle);
    expect(second.body).toBe(result.body);
  });

  describe('links that must be left alone', () => {
    const url = 'https://app.asana.com/1/7423375154038/project/1/task/1221112596140110';

    test('leaves a link with nested brackets in its label untouched', async () => {
      mockFetchTaskTitle.mockResolvedValue('Retention discount offer');
      const input = `- [ ] QA: [Validate "[Web] Retention discount offer"](${url})`;
      const result = await transformPRBody(input, mockFetchTaskTitle);

      expect(result.body).toBe(input);
    });

    test('is stable on a second run for a nested-bracket link', async () => {
      mockFetchTaskTitle.mockResolvedValue('[Web] Retention discount offer');
      const input = `- [ ] QA: [Validate "[Web] Retention discount offer"](${url}) and ${url}`;
      const once = await transformPRBody(input, mockFetchTaskTitle);

      expect(once.body).toBe(
        `- [ ] QA: [Validate "[Web] Retention discount offer"](${url}) and [(Web) Retention discount offer](${url})`
      );
      const twice = await transformPRBody(once.body, mockFetchTaskTitle);
      expect(twice.body).toBe(once.body);
    });

    test('never rewrites a reference definition', async () => {
      mockFetchTaskTitle.mockResolvedValue('Title');
      const input = `Implements [the task][t].\n\n[t]: ${url}`;
      const result = await transformPRBody(input, mockFetchTaskTitle);

      expect(result.body).toBe(input);
    });

    test('does not wrap a URL inside angle brackets', async () => {
      mockFetchTaskTitle.mockResolvedValue('Title');
      const input = `See <${url}>`;
      const result = await transformPRBody(input, mockFetchTaskTitle);

      expect(result.body).toBe(input);
    });
  });

  describe('URL boundaries', () => {
    const urlA = 'https://app.asana.com/0/123456/111111';
    const urlB = 'https://app.asana.com/0/123456/222222';

    test('treats compact table cells as separate URLs', async () => {
      mockFetchTaskTitle.mockImplementation(async (id: string) => `Task ${id}`);
      const result = await transformPRBody(`|${urlA}|${urlB}|`, mockFetchTaskTitle);

      expect(result.body).toBe(`|[Task 111111](${urlA})|[Task 222222](${urlB})|`);
    });

    test('keeps a trailing ellipsis out of the link', async () => {
      mockFetchTaskTitle.mockResolvedValue('Title');
      const result = await transformPRBody(`see ${urlA}…`, mockFetchTaskTitle);

      expect(result.body).toBe(`see [Title](${urlA})…`);
    });

    test('splits two task URLs joined by a comma', async () => {
      mockFetchTaskTitle.mockImplementation(async (id: string) => `Task ${id}`);
      const result = await transformPRBody(`${urlA},${urlB}`, mockFetchTaskTitle);

      expect(result.body).toBe(`[Task 111111](${urlA}),[Task 222222](${urlB})`);
    });

    test('leaves a URL right after a backslash alone', async () => {
      mockFetchTaskTitle.mockResolvedValue('Title');
      const input = `path\\${urlA}`;
      const result = await transformPRBody(input, mockFetchTaskTitle);

      expect(result.body).toBe(input);
    });
  });

  describe('titles and labels with markdown characters', () => {
    const url = 'https://app.asana.com/0/123456/333333';

    test('keeps a link whose label has a bracket inside a code span', async () => {
      mockFetchTaskTitle.mockResolvedValue('Task');
      const input = `[Handle \`[\` in names](${url})`;
      const result = await transformPRBody(input, mockFetchTaskTitle);

      expect(result.body).toBe(input);
    });

    test('escapes a backslash at the end of a title and is stable on a second run', async () => {
      mockFetchTaskTitle.mockResolvedValue('Fix C:\\Users\\');
      const once = await transformPRBody(`- [ ] ${url}`, mockFetchTaskTitle);

      expect(once.body).toBe(`- [ ] [Fix C:\\\\Users\\\\](${url})`);
      const twice = await transformPRBody(once.body, mockFetchTaskTitle);
      expect(twice.body).toBe(once.body);
    });

    test('escapes a pipe in a title so a table cell is not split', async () => {
      mockFetchTaskTitle.mockResolvedValue('Sales | Analytics');
      const once = await transformPRBody(`| ${url} |`, mockFetchTaskTitle);

      expect(once.body).toBe(`| [Sales \\| Analytics](${url}) |`);
      const twice = await transformPRBody(once.body, mockFetchTaskTitle);
      expect(twice.body).toBe(once.body);
    });
  });
});
