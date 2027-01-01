// AUTH_JWT_PRIVATE_KEY에 넣을 P-256 개인 키를 JWK 한 줄로 출력한다. 서버에서 실행해 바로 web.env에 넣는다.
import { generateKeyPairSync } from 'node:crypto';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
console.log(JSON.stringify(privateKey.export({ format: 'jwk' })));
