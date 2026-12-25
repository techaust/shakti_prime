import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

/**
 * A stand-in for a network that fails at the worst moment: it passes everything on to a Postgres of
 * this machine; once it is armed and has seen `after`, it lets the server do the next statement that
 * holds `at` and never brings the answer back.
 */
export async function cuttingProxy(
  url: string,
  at: string,
  after: string,
): Promise<{ url: string; arm: () => void; close: () => Promise<void> }> {
  const { port } = new URL(url);
  const sockets = new Set<Socket>();
  let armed = false;
  let seen = false;
  let cut = false;
  const server = createServer((from) => {
    if (cut) {
      from.destroy();
      return;
    }
    const to = connect(Number(port), '127.0.0.1');
    let deaf = false;
    for (const each of [from, to]) {
      sockets.add(each);
      each.on('error', () => undefined);
    }
    from.on('data', (chunk) => {
      const said = chunk.toString('latin1').toLowerCase();
      seen ||= armed && said.includes(after.toLowerCase());
      if (seen && said.includes(at.toLowerCase())) deaf = cut = true;
      to.write(chunk);
    });
    to.on('data', (chunk) => {
      if (deaf) from.destroy();
      else from.write(chunk);
    });
    from.on('close', () => to.end());
    to.on('close', () => from.destroy());
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const through = new URL(url);
  through.port = String((server.address() as AddressInfo).port);
  return {
    url: through.href,
    arm: () => {
      armed = true;
    },
    close: async () => {
      for (const each of sockets) each.destroy();
      await new Promise((done) => server.close(done));
    },
  };
}
