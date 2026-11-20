import { httpApi } from './http'
import type { ViewerApi } from './types'

/** True in the `--mode demo` build, which runs on generated sample data. */
export const isDemo = import.meta.env.MODE === 'demo'

// Imported dynamically so the generated sample library (built eagerly, at
// module load) never ships in the real bundle.
export const api: ViewerApi = isDemo ? (await import('./demo')).demoApi : httpApi

export * from './types'
