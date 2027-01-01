const maxBodyBytes = 4_096;

export async function readJsonBody(request: Request): Promise<unknown> {
  const { headers, body } = request;
  const type = headers
    .get("content-type")
    ?.split(";", 1)[0]
    .trim()
    .toLowerCase();
  if (type !== "application/json" || !body || body.locked) return undefined;
  const length = headers.get("content-length");
  if (
    length !== null &&
    (!/^\d+$/.test(length) || Number(length) > maxBodyBytes)
  ) {
    return undefined;
  }

  const reader = body.getReader();
  const bytes = new Uint8Array(maxBodyBytes);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.byteLength > maxBodyBytes) {
        void reader.cancel().catch(() => undefined);
        return undefined;
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
    if (length !== null && Number(length) !== size) return undefined;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(
      bytes.subarray(0, size),
    );
    return JSON.parse(text);
  } catch {
    return undefined;
  } finally {
    reader.releaseLock();
  }
}
