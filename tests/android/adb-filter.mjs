import { createConnection, createServer } from 'node:net';
import { once } from 'node:events';

export const SERIAL = 'emulator-5556';
export const AVD = 'GymBro_Codex';

export function encodeAdbMessage(message) {
  const data = Buffer.from(message);
  return Buffer.concat([Buffer.from(data.length.toString(16).padStart(4, '0')), data]);
}

async function listTarget(port) {
  const socket = createConnection({ host: '127.0.0.1', port });
  socket.setTimeout(10_000, () => socket.destroy(new Error('ADB discovery timed out')));
  try {
    await once(socket, 'connect');
    socket.write(encodeAdbMessage('host:devices'));
    let response = Buffer.alloc(0);
    for await (const chunk of socket) {
      response = Buffer.concat([response, chunk]);
      if (response.length < 8) continue;
      if (response.subarray(0, 4).toString() !== 'OKAY') throw new Error('ADB discovery failed');
      const length = Number.parseInt(response.subarray(4, 8).toString(), 16);
      if (!Number.isFinite(length) || length > 1024 * 1024) throw new Error('Invalid ADB response');
      if (response.length >= 8 + length) {
        return response.subarray(8, 8 + length).toString().split('\n')
          .filter(line => line.split('\t')[0] === SERIAL).map(line => `${line}\n`).join('');
      }
    }
    throw new Error('Truncated ADB discovery');
  } finally { socket.destroy(); }
}

/** Playwright probes every discovered device before callers can filter them.
 * This loopback proxy filters inventory and rejects all non-target transports
 * before forwarding anything. No direct device query reaches emulator-5554.
 */
export async function startAdbFilter({ backendPort = 5037 } = {}) {
  const sockets = new Set();
  const server = createServer(client => {
    sockets.add(client);
    let pending = Buffer.alloc(0), phase = 'command', busy = false, upstream;
    const fail = message => {
      phase = 'done';
      client.end(Buffer.concat([Buffer.from('FAIL'), encodeAdbMessage(message)]));
      upstream?.destroy();
    };
    client.setTimeout(15_000, () => client.destroy());
    client.on('error', () => {});
    client.on('close', () => { sockets.delete(client); upstream?.destroy(); });
    client.on('data', chunk => {
      if (phase === 'raw') upstream.write(chunk);
      else { pending = Buffer.concat([pending, chunk]); void drain(); }
    });
    async function drain() {
      if (busy) return;
      busy = true;
      try {
        while (phase !== 'raw' && phase !== 'done' && pending.length >= 4) {
          const hex = pending.subarray(0, 4).toString();
          if (!/^[0-9a-f]{4}$/i.test(hex)) { fail('Malformed ADB frame'); return; }
          const length = Number.parseInt(hex, 16);
          if (length > 8192) { fail('Oversized ADB frame'); return; }
          if (pending.length < 4 + length) break;
          const packet = pending.subarray(0, 4 + length);
          const command = packet.subarray(4).toString();
          pending = pending.subarray(4 + length);
          if (phase === 'command') {
            if (command === 'host:devices') {
              const inventory = await listTarget(backendPort);
              phase = 'done';
              client.end(Buffer.concat([Buffer.from('OKAY'), encodeAdbMessage(inventory)]));
              return;
            }
            if (command !== `host:transport:${SERIAL}`) { fail('Only emulator-5556 is allowed'); return; }
            upstream = createConnection({ host: '127.0.0.1', port: backendPort });
            sockets.add(upstream);
            upstream.on('error', () => client.destroy());
            upstream.on('end', () => client.end());
            upstream.on('close', () => { sockets.delete(upstream); client.end(); });
            upstream.on('data', chunk => client.write(chunk));
            await once(upstream, 'connect');
            upstream.write(packet);
            phase = 'service';
          } else {
            if (!/^(shell:|sync:|localabstract:)/.test(command)) { fail('Unscoped ADB service rejected'); return; }
            phase = 'raw'; client.setTimeout(0);
            upstream.write(packet);
            if (pending.length) { upstream.write(pending); pending = Buffer.alloc(0); }
          }
        }
      } catch { fail('Target ADB connection failed'); }
      finally { busy = false; }
    }
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  return { port: server.address().port, close: async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve => server.close(resolve));
  } };
}
