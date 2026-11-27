import { Sha256 } from "./sha256";

// Same header and slice order as Web Crypto, without joining the video slices.
self.onmessage = (event: MessageEvent<{ header: Uint8Array; buffers: ArrayBuffer[] }>) => {
  const hash = new Sha256().update(event.data.header);
  for (const buffer of event.data.buffers) hash.update(new Uint8Array(buffer));
  self.postMessage(hash.digest());
};
