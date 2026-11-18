import type { IncomingMessage, ServerResponse } from 'node:http';
import { CORRELATION_HEADER, correlationIdFor } from './logging.module.js';

function call(header?: string) {
  const req = {
    headers: header ? { [CORRELATION_HEADER]: header } : {},
  } as IncomingMessage;
  const setHeader = vi.fn();
  const id = correlationIdFor(req, { setHeader } as unknown as ServerResponse);
  return { id, setHeader };
}

describe('correlationIdFor', () => {
  it('creates a UUID and returns it in the response header', () => {
    const { id, setHeader } = call();
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(setHeader).toHaveBeenCalledWith(CORRELATION_HEADER, id);
  });

  it('reuses a sane id sent by the caller', () => {
    expect(call('client-req-12345').id).toBe('client-req-12345');
  });

  it('ignores an id that could break log parsing', () => {
    expect(call('bad id with spaces\nand newline').id).toMatch(/^[0-9a-f-]{36}$/);
    expect(call('short').id).toMatch(/^[0-9a-f-]{36}$/);
  });
});
