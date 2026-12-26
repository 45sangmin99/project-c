import { on } from 'node:events';
import { parentPort, workerData } from 'node:worker_threads';
import { InferenceSession, Tensor } from 'onnxruntime-node';

// 모델 하나를 돌리는 워커 스레드. onnxruntime-node의 run()은 부른 스레드를 멈추므로 따로 돌린다.
// 테스트에서는 Node가 이 파일을 그대로 실행하므로 다른 파일을 import하지 않는다.

/** 워커와 주고받는 텐서 */
export type TensorData =
  | { type: 'float32'; data: Float32Array<ArrayBuffer>; dims: number[] }
  | { type: 'int64'; data: BigInt64Array<ArrayBuffer>; dims: number[] };

export type Tensors = Record<string, TensorData>;

export interface OnnxWorkerOptions {
  readonly modelPath: string;
  readonly session: InferenceSession.SessionOptions;
  /** 이 이름의 결과만 돌려준다. */
  readonly outputNames: string[];
}

/** 추론할 입력. 'close'를 보내면 하던 추론을 마치고 워커가 끝난다. */
export type OnnxRequest = Tensors | 'close';

/** 모델을 다 읽으면 빈 결과를 한 번 보내고, 그 뒤로는 입력마다 하나씩 보낸다. */
export type OnnxReply =
  { success: true; outputs: Tensors } | { success: false; message: string };

const options: OnnxWorkerOptions = workerData;
const session = await InferenceSession.create(
  options.modelPath,
  options.session,
);

if (!parentPort) {
  throw new Error('워커 스레드에서만 실행합니다');
}
const messages: AsyncIterable<OnnxRequest[]> = on(parentPort, 'message');
parentPort.postMessage({ success: true, outputs: {} } satisfies OnnxReply);
for await (const [request] of messages) {
  if (request === 'close') {
    break;
  }
  parentPort.postMessage(await respond(request));
}
await session.release();
parentPort.close();

async function respond(inputs: Tensors): Promise<OnnxReply> {
  try {
    return { success: true, outputs: await runModel(inputs) };
  } catch (error) {
    return { success: false, message: String(error) };
  }
}

async function runModel(inputs: Tensors): Promise<Tensors> {
  const feeds = Object.entries(inputs).map(([name, tensor]) => [
    name,
    tensor.type === 'float32'
      ? new Tensor(tensor.type, tensor.data, tensor.dims)
      : new Tensor(tensor.type, tensor.data, tensor.dims),
  ]);
  const results = await session.run(
    Object.fromEntries(feeds),
    options.outputNames,
  );
  const outputs: Tensors = {};
  for (const [name, { data, dims }] of Object.entries(results)) {
    if (!(data instanceof Float32Array)) {
      throw new Error(`${name}의 결과가 float32가 아닙니다`);
    }
    outputs[name] = {
      type: 'float32',
      data: new Float32Array(data),
      dims: [...dims],
    };
  }
  return outputs;
}
