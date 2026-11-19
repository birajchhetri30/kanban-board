import {
  type APIRequestContext,
  type Browser,
  expect,
  type Page,
  test,
} from '@playwright/test';

// docs/testing-strategy.md §4: the real app, with two (or three) people in separate
// browser contexts, as if on different computers.

interface Account {
  email: string;
  token: string;
}

const run = Date.now();
let counter = 0;
const password = 'e2e-password-123';

async function register(api: APIRequestContext, name: string): Promise<Account> {
  counter += 1;
  const email = `${name.toLowerCase()}-${run}-${counter}@e2e.test`;
  const res = await api.post('/api/auth/register', { data: { email, name, password } });
  expect(res.ok()).toBeTruthy();
  return { email, token: (await res.json()).accessToken };
}

async function setUpBoard(api: APIRequestContext) {
  const owner = await register(api, 'Olivia');
  const editor = await register(api, 'Ethan');
  const viewer = await register(api, 'Vera');
  const auth = { Authorization: `Bearer ${owner.token}` };
  const board = await (
    await api.post('/api/boards', { headers: auth, data: { name: `E2E ${run}` } })
  ).json();
  for (const [member, role] of [
    [editor, 'editor'],
    [viewer, 'viewer'],
  ] as const) {
    const res = await api.post(`/api/boards/${board.id}/members`, {
      headers: auth,
      data: { email: member.email, role },
    });
    expect(res.ok()).toBeTruthy();
  }
  return { owner, editor, viewer, boardId: board.id as string };
}

/** Logs in through the UI in a fresh browser context and opens the board. */
async function openBoard(
  browser: Browser,
  account: Account,
  boardId: string,
): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/login');
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Your boards' })).toBeVisible();
  await page.goto(`/boards/${boardId}`);
  await expect(page.getByRole('region', { name: 'To Do' })).toBeVisible();
  return page;
}

const column = (page: Page, name: string) => page.getByRole('region', { name });

test('two people see each other’s changes live, and viewers can watch but not edit', async ({
  browser,
  request,
}) => {
  const { owner, editor, viewer, boardId } = await setUpBoard(request);
  const olivia = await openBoard(browser, owner, boardId);
  const ethan = await openBoard(browser, editor, boardId);
  const vera = await openBoard(browser, viewer, boardId);

  // Everyone shows up in presence.
  await expect(
    olivia.getByRole('list', { name: 'Viewing now' }).getByRole('listitem'),
  ).toHaveCount(3);

  // Olivia adds a card; Ethan and Vera see it without reloading.
  await column(olivia, 'To Do')
    .getByRole('button', { name: 'Add a card', exact: true })
    .click();
  await olivia.getByLabel('New card in To Do').fill('Ship the demo');
  await olivia.getByLabel('New card in To Do').press('Enter');
  await expect(column(ethan, 'To Do').getByText('Ship the demo')).toBeVisible();
  await expect(column(vera, 'To Do').getByText('Ship the demo')).toBeVisible();

  // Ethan drags it to Done with the mouse; Olivia sees it move.
  const handle = ethan.getByRole('button', { name: 'Move card: Ship the demo' });
  const target = column(ethan, 'Done').getByRole('list');
  const from = (await handle.boundingBox())!;
  const to = (await target.boundingBox())!;
  await ethan.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await ethan.mouse.down();
  await ethan.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 15 });
  await ethan.mouse.up();
  await expect(column(olivia, 'Done').getByText('Ship the demo')).toBeVisible();
  await expect(column(vera, 'Done').getByText('Ship the demo')).toBeVisible();

  // Vera is read-only: no add buttons, no drag handles.
  await expect(vera.getByText(/You are a viewer/)).toBeVisible();
  await expect(vera.getByRole('button', { name: 'Add a card', exact: true })).toHaveCount(
    0,
  );
  await expect(vera.getByRole('button', { name: /Move card/ })).toHaveCount(0);
});

test('a member who is removed is sent back to their boards', async ({
  browser,
  request,
}) => {
  const { owner, editor, boardId } = await setUpBoard(request);
  const olivia = await openBoard(browser, owner, boardId);
  const ethan = await openBoard(browser, editor, boardId);

  await olivia.getByRole('button', { name: 'Members' }).click();
  await olivia.getByRole('button', { name: 'Remove Ethan' }).click();
  await olivia.getByRole('button', { name: 'Remove Ethan?' }).click();

  await expect(ethan).toHaveURL(/\/boards$/);
  await expect(ethan.getByText('You no longer have access to this board')).toBeVisible();
});

/** Drags a card by its handle onto the bottom of another column, like a person would. */
async function drag(page: Page, title: string, toColumn: string) {
  const handle = page.getByRole('button', { name: `Move card: ${title}` });
  const target = column(page, toColumn).getByRole('list');
  const from = (await handle.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height - 10, { steps: 15 });
  await page.mouse.up();
}

test('a card someone else moves right after you drop it leaves no ghost behind', async ({
  browser,
  request,
}) => {
  const { owner, editor, boardId } = await setUpBoard(request);
  const olivia = await openBoard(browser, owner, boardId);
  const ethan = await openBoard(browser, editor, boardId);
  // In Progress already has cards, so the drop lands on a card, not an empty column.
  for (const title of ['Existing one', 'Existing two']) {
    await column(olivia, 'In Progress')
      .getByRole('button', { name: 'Add a card', exact: true })
      .click();
    await olivia.getByLabel('New card in In Progress').fill(title);
    await olivia.getByLabel('New card in In Progress').press('Enter');
    await olivia.keyboard.press('Escape');
  }
  await column(olivia, 'To Do')
    .getByRole('button', { name: 'Add a card', exact: true })
    .click();
  await olivia.getByLabel('New card in To Do').fill('Contested card');
  await olivia.getByLabel('New card in To Do').press('Enter');
  await olivia.keyboard.press('Escape');
  await expect(column(ethan, 'To Do').getByText('Contested card')).toBeVisible();

  // Olivia drops it in In Progress; Ethan moves it to Done as soon as he sees it there.
  await drag(olivia, 'Contested card', 'In Progress');
  await expect(column(ethan, 'In Progress').getByText('Contested card')).toBeVisible();
  await drag(ethan, 'Contested card', 'Done');

  await expect(olivia.getByText(/moved “Contested card” after you/)).toBeVisible();
  await expect(column(olivia, 'Done').getByText('Contested card')).toBeVisible();
  await olivia.waitForTimeout(800);
  // Exactly one copy on screen: no drag preview left behind, covering other cards.
  await expect(olivia.locator('.card-overlay')).toHaveCount(0);
  await expect(olivia.getByText('Contested card', { exact: true })).toHaveCount(1);
});
