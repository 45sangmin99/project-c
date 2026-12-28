export async function identify() {
  const uri = process.env.ECS_CONTAINER_METADATA_URI_V4;
  if (!uri || !process.env.ATTEMPT_ID || !process.env.GENERATION)
    throw new Error('Missing assignment');
  const response = await fetch(uri + '/task', {
    signal: AbortSignal.timeout(5000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error('Missing task metadata');
  const { TaskARN } = await response.json();
  if (typeof TaskARN !== 'string' || !TaskARN.includes(':task/'))
    throw new Error('Missing task ID');
  return { taskId: TaskARN, attemptId: process.env.ATTEMPT_ID };
}
