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

/** 이 값을 보내면 앞서 보낸 요청을 마치고 워커가 끝난다. */
export type OnnxClose = 'close';

export interface OnnxRequest {
  readonly id: number;
  readonly inputs: Tensors;
}

export type OnnxResponse =
  | { id: number; success: true; outputs: Tensors }
  | { id: number; success: false; message: string };

const options: OnnxWorkerOptions = workerData;
const session = await InferenceSession.create(
  options.modelPath,
  options.session,
);

if (!parentPort) {
  throw new Error('워커 스레드에서만 실행합니다');
}
const messages: AsyncIterable<(OnnxRequest | OnnxClose)[]> = on(
  parentPort,
  'message',
);
for await (const [message] of messages) {
  if (message === 'close') {
    break;
  }
  parentPort.postMessage(await respond(message));
}
await session.release();
parentPort.close();

async function respond(request: OnnxRequest): Promise<OnnxResponse> {
  try {
    const outputs = await runModel(request.inputs);
    return { id: request.id, success: true, outputs };
  } catch (error) {
    return { id: request.id, success: false, message: String(error) };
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
