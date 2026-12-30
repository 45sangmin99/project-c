import { describe, expect, it } from 'vitest';
import { evaluateSurface } from './surface-vm';

const input = {
  program: 'function render(){return "ok"}',
  data: {},
  state: {},
};

describe('evaluateSurface', () => {
  it('runs the event before rendering and passes data and value as inert strings', async () => {
    const value = '");throw new Error();//';
    const state = { count: 1 };
    const result = await evaluateSurface({
      program:
        'function render(data,state){return data.name + state.count + state.value}',
      data: { name: '토스' },
      state,
      event: {
        code: 'if(checked){ state.count++; state.value=value; }',
        value,
        checked: true,
      },
    });
    expect(result).toEqual({
      html: '토스2' + value,
      state: { count: 2, value },
    });
    expect(state.count).toBe(1);
  });

  it('isolates globals and exposes no host APIs', async () => {
    await evaluateSurface({
      ...input,
      program: 'globalThis.secret = 1;' + input.program,
    });
    const result = await evaluateSurface({
      ...input,
      program:
        'function render(){return [typeof secret,typeof fetch,typeof process,typeof document,typeof require].join()}',
    });
    expect(result.html).toBe(Array(5).fill('undefined').join());
  });

  it('reports only the exception type and program line', async () => {
    await expect(
      evaluateSurface({
        ...input,
        program: 'function render(){\n throw new TypeError("private")\n}',
      }),
    ).rejects.toThrow(/^Surface TypeError line 2$/);
  });

  it.each([
    'state.a={}',
    'state.a=NaN',
    'state.a=undefined',
    'state.a="x".repeat(321)',
    'for(let i=0;i<41;i++) state[i]=i',
  ])('rejects invalid state after %s', async (code) => {
    await expect(
      evaluateSurface({ ...input, event: { code, value: '', checked: false } }),
    ).rejects.toThrow('StateError');
  });

  it('rejects invalid state before executing the program', async () => {
    await expect(
      evaluateSurface({ ...input, state: { a: [] } }),
    ).rejects.toThrow('StateError');
  });

  it('limits HTML by UTF-8 byte length', async () => {
    await expect(
      evaluateSurface({
        ...input,
        program: 'function render(){return "홈".repeat(32769)}',
      }),
    ).rejects.toThrow('HtmlLimit');
  });

  it('interrupts loops and recovers in a fresh context', async () => {
    await expect(
      evaluateSurface({ ...input, program: 'while(true){}' }),
    ).rejects.toThrow('TimeoutError');
    await expect(evaluateSurface(input)).resolves.toEqual({
      html: 'ok',
      state: {},
    });
  });

  it.each([
    'function render(){return render()}',
    'function render(){return "x".repeat(16*1024*1024)}',
  ])('limits stack and heap for %s', async (program) => {
    await expect(evaluateSurface({ ...input, program })).rejects.toThrow(
      'Surface',
    );
    await expect(evaluateSurface(input)).resolves.toEqual({
      html: 'ok',
      state: {},
    });
  });
});
