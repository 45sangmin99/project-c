// Emit one sample per node, including idle nodes. The CloudWatch Agent must
// forward these JSON lines to CloudWatch Logs without a timestamp prefix.
export function startMetrics(relay, group, emit = console.log) {
  if (group === undefined) return () => {};
  if (!/^[A-Za-z0-9_.-]{1,255}$/.test(group))
    throw new Error('Invalid relay ASG');
  function sample() {
    const { browsers, agents, peers } = relay.stats();
    const counts = [browsers, agents, peers];
    if (counts.some((n) => !Number.isSafeInteger(n) || n < 0)) return;
    emit(
      JSON.stringify({
        _aws: {
          Timestamp: Date.now(),
          CloudWatchMetrics: [
            {
              Namespace: 'Sphinx/Relay',
              Dimensions: [['AutoScalingGroupName']],
              Metrics: [{ Name: 'ActiveConnections', Unit: 'Count' }],
            },
          ],
        },
        AutoScalingGroupName: group,
        ActiveConnections: browsers + agents + peers,
        browsers,
        agents,
        peers,
      }),
    );
  }
  const interval = setInterval(sample, 60_000);
  interval.unref();
  sample();
  return () => clearInterval(interval);
}
