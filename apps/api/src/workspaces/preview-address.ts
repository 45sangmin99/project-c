import { createHmac, timingSafeEqual } from 'node:crypto';

const LABEL = /^([a-f0-9]{32})([a-f0-9]{4})([a-f0-9]{26})$/;

/**
 * 미리보기의 주소를 만들고 읽는다. 응시와 포트마다 주소가 달라 서로의 쿠키와 저장소에 닿지 않는다.
 * 주소의 끝은 서버의 키로 만든 값이라 응시 번호를 알아도 다른 사람의 주소를 만들 수 없다.
 */
export class PreviewAddress {
  private readonly prefix: string;
  private readonly suffix: string;
  private readonly key: Buffer;

  /** template은 `https://{id}.example.com`처럼 이름이 들어갈 자리를 비운 주소다. */
  constructor(template: string, secret: string) {
    const [prefix, suffix, ...rest] = template.split('{id}');
    if (
      suffix === undefined ||
      rest.length ||
      !/^https?:\/\/$/.test(prefix) ||
      !/^\.[a-z0-9.-]+(:\d+)?$/.test(suffix)
    ) {
      throw new Error(
        'WORKSPACE_PREVIEW_ORIGIN은 https://{id}.example.com 형식이어야 합니다.',
      );
    }
    this.prefix = prefix;
    this.suffix = suffix;
    this.key = createHmac('sha256', secret).update('sphinx-preview').digest();
  }

  private sign(body: string): string {
    return createHmac('sha256', this.key)
      .update(body)
      .digest('hex')
      .slice(0, 26);
  }

  originOf(attemptId: string, port: number): string {
    const body =
      attemptId.replaceAll('-', '') + port.toString(16).padStart(4, '0');
    return this.prefix + body + this.sign(body) + this.suffix;
  }

  /** 미리보기 도메인으로 온 요청인지. 이름이 틀렸어도 앱의 다른 주소로 넘기지 않으려고 따로 본다. */
  matches(host: string | undefined): boolean {
    return !!host?.toLowerCase().endsWith(this.suffix);
  }

  parse(
    host: string | undefined,
  ): { readonly attemptId: string; readonly port: number } | null {
    if (!host || !this.matches(host)) {
      return null;
    }
    const match = LABEL.exec(host.toLowerCase().slice(0, -this.suffix.length));
    if (!match) {
      return null;
    }
    const [, id, port, mac] = match;
    if (!timingSafeEqual(Buffer.from(mac), Buffer.from(this.sign(id + port)))) {
      return null;
    }
    return {
      attemptId: id.replace(
        /^(.{8})(.{4})(.{4})(.{4})(.{12})$/,
        '$1-$2-$3-$4-$5',
      ),
      port: parseInt(port, 16),
    };
  }
}
