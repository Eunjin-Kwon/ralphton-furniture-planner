import { readFileSync } from 'node:fs'
import type { CatalogItem, Plan } from '../shared/types.ts'

const read = <T>(p: string): T => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')) as T

export const examplePlan = () => read<Plan>('data/plans/example/plan.json')
export const catalog = () => read<CatalogItem[]>('data/catalog.json')
export const readJson = read
