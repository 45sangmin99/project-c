/** 앞에 부른 일이 끝난 다음에 다음 일을 시작한다. 앞의 일이 실패해도 다음 일은 한다. */
export function createSerialQueue(): <T>(task: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (task) => {
    const result = last.then(task);
    last = result.catch(() => undefined);
    return result;
  };
}
