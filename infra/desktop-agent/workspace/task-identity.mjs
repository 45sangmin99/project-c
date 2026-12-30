// Kubernetes Downward API. UID는 인증 정보가 아니라 현재 배정과 대조할 식별자다.
export async function identify() {
  const {POD_UID:taskId, ATTEMPT_ID:attemptId, GENERATION:generation}=process.env;
  const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  if(!uuid.test(taskId)||!uuid.test(attemptId)||!/^[1-9][0-9]*$/.test(generation))
    throw new Error('Missing Pod assignment');
  return {taskId,attemptId};
}
