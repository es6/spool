import { z } from 'zod'

const setupFailure = z.object({
  code: z.enum([
    'catalog_unconfigured',
    'catalog_token_invalid',
    'catalog_client_initialization_failed',
    'catalog_token_rejected',
  ]),
})

export interface CatalogFailure {
  status: 'error'
  setupRequired: boolean
}

export const parseCatalogFailure = async (response: Response): Promise<CatalogFailure> => {
  const body: unknown = await response.json().catch(() => null)
  return { status: 'error', setupRequired: setupFailure.safeParse(body).success }
}
