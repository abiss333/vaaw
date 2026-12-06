/** UI becomes available before optional, potentially slow network initialization. */
export function launchWithNetwork(
  showWindow: () => void,
  connect: () => Promise<unknown>,
  onError: (error: unknown) => void
): Promise<void> {
  showWindow();
  return Promise.resolve().then(connect).then(() => undefined).catch(onError);
}
