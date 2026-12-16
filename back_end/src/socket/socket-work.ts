let acceptingSocketWork = true;
const activeSocketWork = new Set<Promise<unknown>>();

export const runSocketWork = <T>(
  work: () => Promise<T>,
  onShutdown: () => T,
): Promise<T> | T => {
  if (!acceptingSocketWork) return onShutdown();

  const operation = Promise.resolve().then(work);
  activeSocketWork.add(operation);
  void operation.then(
    () => activeSocketWork.delete(operation),
    () => activeSocketWork.delete(operation),
  );
  return operation;
};

export const stopAcceptingSocketWork = (): void => {
  acceptingSocketWork = false;
};

export const waitForSocketWork = async (): Promise<void> => {
  while (activeSocketWork.size > 0) {
    await Promise.allSettled([...activeSocketWork]);
  }
};
