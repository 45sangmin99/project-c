import type { AppState, Interaction, Surface } from './home-schema';
import { appData } from './surface-data';
import { evaluateSurface } from './surface-vm';

export type RunInput = { app: Surface; state: AppState; event?: Interaction };
self.onmessage = async ({ data: input }: MessageEvent<RunInput>) => {
  try {
    const { app, state, event } = input;
    const data = appData(app, state);
    let output = await evaluateSurface({
      program: app.program,
      data,
      state,
      event,
    });
    if (
      state.month !== output.state.month ||
      state.date !== output.state.date
    ) {
      if (
        event &&
        state.month !== output.state.month &&
        state.date === output.state.date
      )
        delete output.state.date;
      output = await evaluateSurface({
        program: app.program,
        data: appData(app, output.state),
        state: output.state,
      });
    }
    postMessage(output);
  } catch (error) {
    postMessage({
      error: error instanceof Error ? error.message : 'Surface RenderError',
    });
  }
};
