'use client';
import { useEffect, useRef } from 'react';
import { z } from 'zod';
import { paintSurface, SURFACE_DOCUMENT } from './surface-document';
import type { Surface, AppState, Interaction } from './home-schema';
import type { RunInput } from './surface.worker';

export type Running = { app: Surface; state: AppState; html: string };
const output = z.strictObject({
  html: z.string().min(1),
  state: z.record(z.string(), z.unknown()),
});
const failed = z.object({ error: z.string() });

export function startRuntime() {
  const worker = new Worker(new URL('./surface.worker.ts', import.meta.url), {
    type: 'module',
  });
  let running = false;
  return {
    close: () => worker.terminate(),
    execute(input: RunInput): Promise<Running> {
      return new Promise((resolve, reject) => {
        if (running) {
          reject(new Error('Busy'));
          return;
        }
        running = true;
        const finish = () => {
          window.clearTimeout(timer);
          running = false;
          worker.onmessage = null;
          worker.onerror = null;
        };
        const timer = window.setTimeout(() => {
          finish();
          worker.terminate();
          reject(new Error('TimeoutError'));
        }, 6500);
        worker.onerror = () => {
          finish();
          reject(new Error('RuntimeError'));
        };
        worker.onmessage = ({ data }: MessageEvent<unknown>) => {
          finish();
          const result = output.safeParse(data);
          if (!result.success) {
            reject(
              new Error(failed.safeParse(data).data?.error ?? 'RenderError'),
            );
            return;
          }
          const { html, state } = result.data;
          if (
            !html.trim() ||
            html.includes('[object Object]') ||
            html.includes('>undefined<') ||
            html.includes('>NaN<')
          ) {
            reject(new Error('RenderError'));
            return;
          }
          resolve({ app: input.app, state, html });
        };
        worker.postMessage(input);
      });
    },
  };
}

function openLink(link: string, app: Surface) {
  const [type, id] = link.split(':');
  if (type === 'job') {
    const url = app.jobs.find((j) => j.id === id)?.jobUrl;
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  } else if (app.problems.some((p) => p.problemId === id)) {
    const suffix =
      type === 'result' ? '/result' : type === 'solve' ? '/solve' : '';
    window.location.assign('/problems/' + id + suffix);
  }
}

export function HomeSurface({
  running,
  onFocus,
  onInteraction,
  onError,
}: {
  running?: Running;
  onFocus: () => void;
  onInteraction: (event: Interaction) => void;
  onError: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const actions = useRef({ running, onInteraction, onError, onFocus });
  const mounted = useRef<Document | null>(null);
  useEffect(() => {
    actions.current = { running, onInteraction, onError, onFocus };
  });
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    let release = () => {};
    function attach() {
      const doc = element?.contentDocument;
      if (
        !element ||
        !doc ||
        !doc.body ||
        doc.URL !== 'about:srcdoc' ||
        doc === mounted.current
      )
        return;
      release();
      mounted.current = doc;
      const el = element;
      const resize = () => {
        el.style.height =
          Math.min(
            15000,
            Math.max(
              120,
              Math.ceil(doc.body.getBoundingClientRect().height) + 10,
            ),
          ) + 'px';
      };
      const observer = new ResizeObserver(resize);
      observer.observe(doc.body);
      const ctrl = new AbortController();
      const options = { signal: ctrl.signal };
      doc.addEventListener(
        'pointerdown',
        () => actions.current.onFocus(),
        options,
      );
      doc.addEventListener('focusin', () => actions.current.onFocus(), options);
      function dispatch(e: Event) {
        const target = e.target;
        const view = doc?.defaultView;
        if (!view || !e.isTrusted || !(target instanceof view.Element)) return;
        const kind = e.type === 'keydown' ? 'click' : e.type;
        const action = target.closest(
          kind === 'click' ? '[data-click],[data-link]' : '[data-' + kind + ']',
        );
        if (!action) return;
        if (e.type === 'keydown') {
          if (
            !(e instanceof view.KeyboardEvent) ||
            !['Enter', ' '].includes(e.key) ||
            action.matches('button,summary,input,select,textarea')
          )
            return;
          e.preventDefault();
        }
        const { running: active, onInteraction: interact } = actions.current;
        if (!active) return;
        const link = action.getAttribute('data-link');
        if (link) {
          e.preventDefault();
          openLink(link, active.app);
          return;
        }
        const code = action.getAttribute('data-' + kind);
        if (code)
          interact({
            code,
            value:
              target instanceof view.HTMLInputElement ||
              target instanceof view.HTMLSelectElement ||
              target instanceof view.HTMLTextAreaElement
                ? target.value.slice(0, 320)
                : '',
            checked: target instanceof view.HTMLInputElement && target.checked,
          });
      }
      for (const type of ['click', 'keydown', 'input', 'change'])
        doc.addEventListener(type, dispatch, options);
      release = () => {
        observer.disconnect();
        ctrl.abort();
        mounted.current = null;
      };
      if (actions.current.running) {
        try {
          paintSurface(doc, actions.current.running.html);
          resize();
        } catch {
          actions.current.onError();
        }
      }
    }
    element.addEventListener('load', attach);
    attach();
    return () => {
      element.removeEventListener('load', attach);
      release();
    };
  }, []);
  useEffect(() => {
    if (mounted.current && running) {
      try {
        paintSurface(mounted.current, running.html);
      } catch {
        actions.current.onError();
      }
    }
  }, [running]);
  return (
    <iframe
      title="라온 작업 공간"
      sandbox="allow-same-origin"
      ref={frame}
      srcDoc={SURFACE_DOCUMENT}
      style={{ display: running ? 'block' : 'none', width: '100%', border: 0 }}
    />
  );
}
