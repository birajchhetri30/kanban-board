// Load test for the targets in docs/requirements.md §2. Run against a running API:
//   docker compose up -d --wait
//   node scripts/load-test.mjs            (API_URL defaults to http://localhost:3000)
//
// What it does:
//   1. Creates users and boards: BOARD_CLIENTS sockets on one board, OTHER_CLIENTS sockets
//      spread over other boards (background load).
//   2. One client sends MOVES card moves, one after another (each waits for its ack).
//   3. Every other client on the board records when each move's broadcast arrives.
//   4. Prints latency percentiles (send → broadcast received, so it includes the trip to
//      the server), whether every client got every event, and REST board-load latency for a
//      board with CARDS cards.
import { io } from 'socket.io-client';

const API = process.env.API_URL ?? 'http://localhost:3000';
const BOARD_CLIENTS = Number(process.env.BOARD_CLIENTS ?? 50);
const OTHER_CLIENTS = Number(process.env.OTHER_CLIENTS ?? 150);
const MOVES = Number(process.env.MOVES ?? 200);
const CARDS = Number(process.env.CARDS ?? 200);
const run = Date.now();
const password = 'load-test-password';

async function http(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${await res.text()}`);
  return res.status === 204 ? undefined : res.json();
}

async function register(name) {
  const email = `${name}-${run}@load.test`;
  const { accessToken } = await http('POST', '/auth/register', null, {
    email,
    name,
    password,
  });
  return { email, token: accessToken };
}

function connect(token) {
  return new Promise((resolve, reject) => {
    const socket = io(API, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
    });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

const percentile = (sorted, p) =>
  sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
const summary = (values) => {
  const s = [...values].sort((a, b) => a - b);
  const ms = (v) => `${v.toFixed(1)} ms`;
  return `p50 ${ms(percentile(s, 50))}, p95 ${ms(percentile(s, 95))}, p99 ${ms(percentile(s, 99))}, max ${ms(s.at(-1))}`;
};

console.log(
  `API ${API}: ${BOARD_CLIENTS} clients on one board, ${OTHER_CLIENTS} on other boards, ${MOVES} moves`,
);

// ---- 1. Users, boards, cards ----
const owner = await register('owner');
const board = await http('POST', '/boards', owner.token, { name: `Load ${run}` });
const members = [];
for (let i = 1; i < BOARD_CLIENTS; i++) {
  const member = await register(`member${i}`);
  await http('POST', `/boards/${board.id}/members`, owner.token, {
    email: member.email,
    role: 'editor',
  });
  members.push(member);
}
const detail = await http('GET', `/boards/${board.id}`, owner.token);
const [todo, doing] = detail.columns;
const cardIds = [];
for (let i = 0; i < CARDS; i++) {
  const card = await http('POST', `/boards/${board.id}/cards`, owner.token, {
    columnId: i % 2 ? doing.id : todo.id,
    title: `Card ${i}`,
  });
  cardIds.push(card.id);
}

// Background load: other users, each with their own board and several sockets.
const background = [];
const otherUsers = Math.max(1, Math.ceil(OTHER_CLIENTS / 30));
for (let u = 0; u < otherUsers; u++) {
  const user = await register(`other${u}`);
  const otherBoard = await http('POST', '/boards', user.token, { name: `Other ${u}` });
  for (let i = 0; i < Math.min(30, OTHER_CLIENTS - u * 30); i++) {
    const socket = await connect(user.token);
    await socket.emitWithAck('joinBoard', { boardId: otherBoard.id });
    background.push(socket);
  }
}

// ---- 2. Sockets on the test board ----
const sender = await connect(owner.token);
await sender.emitWithAck('joinBoard', { boardId: board.id });
const receivers = [];
for (const member of members) {
  const socket = await connect(member.token);
  await socket.emitWithAck('joinBoard', { boardId: board.id });
  receivers.push({ socket, received: [] });
}
console.log(`Connected ${1 + receivers.length + background.length} sockets`);

// ---- 3. Moves ----
const sentAt = [];
for (const r of receivers) {
  r.socket.on('cardMoved', () => r.received.push(performance.now()));
}
const ackTimes = [];
for (let i = 0; i < MOVES; i++) {
  sentAt.push(performance.now());
  const ack = await sender.emitWithAck('moveCard', {
    boardId: board.id,
    cardId: cardIds[i % cardIds.length],
    toColumnId: i % 3 ? todo.id : doing.id,
    position: (i * 7) % 50,
  });
  if (!ack.ok) throw new Error(`move ${i} failed: ${ack.error.message}`);
  ackTimes.push(performance.now() - sentAt[i]);
}

// Wait until everyone has everything (or 10 s).
const deadline = Date.now() + 10_000;
while (receivers.some((r) => r.received.length < MOVES) && Date.now() < deadline) {
  await new Promise((resolve) => setTimeout(resolve, 50));
}

const latencies = receivers.flatMap((r) => r.received.map((t, i) => t - sentAt[i]));
const complete = receivers.filter((r) => r.received.length === MOVES).length;

// ---- 4. REST board load with CARDS cards ----
const loads = [];
for (let i = 0; i < 50; i++) {
  const started = performance.now();
  await http('GET', `/boards/${board.id}`, owner.token);
  loads.push(performance.now() - started);
}

console.log('');
console.log(
  `Broadcast latency (send → received by others), ${latencies.length} deliveries:`,
);
console.log(`  ${summary(latencies)}`);
console.log(`Ack round trip for the sender: ${summary(ackTimes)}`);
console.log(
  `Delivery: ${complete}/${receivers.length} clients received all ${MOVES} moves`,
);
console.log(`GET /boards/:id with ${CARDS} cards (50 requests): ${summary(loads)}`);

for (const socket of [sender, ...receivers.map((r) => r.socket), ...background])
  socket.disconnect();
