import { prepare, typecheck } from './build.mjs'

typecheck()
console.log('移动离线课件已核对并打包', prepare())
