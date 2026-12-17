import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  openExternal: vi.fn(async () => undefined),
}));

vi.mock('electron', () => ({
  app: { getVersion: () => '0.12.7', on: vi.fn() },
  shell: { openExternal: mocks.openExternal },
}));
vi.mock('node:https', () => ({
  default: { get: mocks.get },
  get: mocks.get,
}));
vi.mock('node:http', () => ({
  default: { Agent: class Agent {} },
  Agent: class Agent {},
}));

import {
  checkForUpdates,
  setUpdateCheckAgentProvider,
} from '../src/main/updateCheck';

function respond(statusCode: number, body: unknown) {
  mocks.get.mockImplementationOnce((_url: string, _opts: Record<string, unknown>, cb: (res: EventEmitter & { statusCode: number; headers: Record<string, string>; resume: () => void }) => void) => {
    const res = new EventEmitter() as EventEmitter & { statusCode: number; headers: Record<string, string>; resume: () => void; destroy: (e?: Error) => void };
    res.statusCode = statusCode;
    res.headers = {};
    res.resume = vi.fn();
    res.destroy = (err?: Error) => { if (err) res.emit('error', err); };
    cb(res);
    process.nextTick(() => {
      res.emit('data', Buffer.from(JSON.stringify(body)));
      res.emit('end');
    });
    return new EventEmitter();
  });
}

const RELEASE = {
  tag_name: 'v0.12.8',
  html_url: 'https://github.com/abiss333/vaaw/releases/tag/v0.12.8',
  assets: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  setUpdateCheckAgentProvider(null);
});

describe('updateCheck proxy routing', () => {
  it('sends the release check through the selected proxy agent when one is set', async () => {
    const agent = { fake: 'proxy-agent' };
    setUpdateCheckAgentProvider(() => agent as never);
    respond(200, RELEASE);
    await checkForUpdates({ manual: true });
    expect(mocks.get).toHaveBeenCalledTimes(1);
    const opts = mocks.get.mock.calls[0][1] as { agent?: unknown };
    expect(opts.agent).toBe(agent);
  });

  it('omits the agent when no proxy is selected', async () => {
    setUpdateCheckAgentProvider(() => undefined);
    respond(200, RELEASE);
    await checkForUpdates({ manual: true });
    const opts = mocks.get.mock.calls[0][1] as { agent?: unknown };
    expect(opts.agent).toBeUndefined();
  });
});
