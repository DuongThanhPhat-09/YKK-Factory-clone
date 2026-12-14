import { DEFAULT_ROUTES, type ProductRouteDto } from '@twin/shared';
import { useResource } from '../api';
import { useLive } from './live';

/** The conceptual product routes: as edited on the server if there is one, otherwise as they come. */
export function useRoutes(): { data: ProductRouteDto[] | null } {
  const server = useLive((s) => s.source === 'server');
  const { data } = useResource<ProductRouteDto[]>(server ? '/routes' : null);
  return { data: server ? data : DEFAULT_ROUTES };
}
