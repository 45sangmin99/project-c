import type { TensorData } from './tensors';

export const createTensor = (
  dims: readonly number[],
  data?: ArrayLike<number>,
): TensorData => ({
  data: data
    ? Float32Array.from(data)
    : new Float32Array(dims.reduce((size, dim) => size * dim, 1)),
  dims,
});
