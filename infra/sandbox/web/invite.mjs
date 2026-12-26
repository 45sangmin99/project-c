import { database, issue } from './rooms.mjs'
import { writeFileSync } from 'node:fs'
process.umask(0o077)
const db = database('/var/lib/sphinx/records.db')
const code = issue(db)
writeFileSync('/run/sphinx/invitation', code + '\n', {flag:'wx',mode:0o600})
console.log('30분 이내에 사용할 초대 코드를 /run/sphinx/invitation 에 저장했습니다.')
