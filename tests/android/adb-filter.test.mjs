import assert from 'node:assert/strict';
import { createServer, createConnection } from 'node:net';
import { once } from 'node:events';
import test from 'node:test';
import { startAdbFilter, encodeAdbMessage, SERIAL } from './adb-filter.mjs';

async function request(port, chunks) {
  const socket = createConnection({ host: '127.0.0.1', port });
  await once(socket, 'connect');
  const data = [];
  socket.on('data', chunk => data.push(chunk));
  for (const chunk of chunks) socket.write(chunk);
  await once(socket, 'end');
  return Buffer.concat(data).toString();
}

test('discovery exposes only the target without probing another device', async () => {
  const commands = [];
  const backend = createServer(socket => socket.once('data', packet => {
    commands.push(packet.subarray(4).toString());
    socket.end(Buffer.concat([Buffer.from('OKAY'), encodeAdbMessage('emulator-5554\tdevice\nemulator-5556\tdevice\n')]));
  }));
  backend.listen(0, '127.0.0.1'); await once(backend, 'listening');
  const filter = await startAdbFilter({ backendPort: backend.address().port });
  try {
    const packet = encodeAdbMessage('host:devices');
    assert.equal(await request(filter.port, [packet.subarray(0, 2), packet.subarray(2)]),
      `OKAY${encodeAdbMessage(`${SERIAL}\tdevice\n`)}`);
    assert.deepEqual(commands, ['host:devices']);
  } finally { await filter.close(); backend.close(); }
});

test('non-target transports and unscoped services never reach the backend', async () => {
  let connections = 0;
  const backend = createServer(() => { connections++; });
  backend.listen(0, '127.0.0.1'); await once(backend, 'listening');
  const filter = await startAdbFilter({ backendPort: backend.address().port });
  try {
    for (const command of ['host:transport:emulator-5554', 'host:transport-any', 'shell:am force-stop com.gymbroai.app', 'host:kill']) {
      assert.match(await request(filter.port, [encodeAdbMessage(command)]), /^FAIL/);
    }
    assert.equal(connections, 0);
  } finally { await filter.close(); backend.close(); }
});

test('the target transport is forwarded but a second transport switch is denied', async () => {
  const commands = [];
  const backend = createServer(socket => socket.on('data', packet => {
    commands.push(packet.subarray(4).toString()); socket.write('OKAY');
  }));
  backend.listen(0, '127.0.0.1'); await once(backend, 'listening');
  const filter = await startAdbFilter({ backendPort: backend.address().port });
  try {
    const socket = createConnection({ host: '127.0.0.1', port: filter.port });
    await once(socket, 'connect');
    socket.write(encodeAdbMessage(`host:transport:${SERIAL}`));
    assert.equal((await once(socket, 'data'))[0].toString(), 'OKAY');
    socket.write(encodeAdbMessage('host:transport:emulator-5554'));
    assert.match((await once(socket, 'data'))[0].toString(), /^FAIL/);
    socket.destroy();
    assert.deepEqual(commands, [`host:transport:${SERIAL}`]);
  } finally { await filter.close(); backend.close(); }
});
