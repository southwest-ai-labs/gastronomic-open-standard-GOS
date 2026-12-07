// Pre-rendered translation catalog for 'ingredient'.
// Contract: static catalog, filter client-side; see translate.ts for the index.
import type { APIRoute } from 'astro'
import { translationCatalogResponse } from '../../../lib/translate-catalog'

export const GET: APIRoute = () => translationCatalogResponse('ingredient')
