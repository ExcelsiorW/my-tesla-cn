export function serialQueue() {
  let tail: Promise<void> = Promise.resolve();
  return (action: () => Promise<void>): Promise<void> => {
    const result = tail.catch(() => undefined).then(action);
    tail = result;
    return result;
  };
}
