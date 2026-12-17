import ResolverConsole from '@/components/ResolverConsole';
import { getAdapterStatuses } from '@/lib/resolvers/pipeline';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const initialAdapters = getAdapterStatuses();
  return <ResolverConsole initialAdapters={initialAdapters} />;
}
