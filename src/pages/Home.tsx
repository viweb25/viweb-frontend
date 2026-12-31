import { lazy, Suspense } from 'react';
import { Skeleton } from '../ui/Skeleton';
import './workflow.css';

const OperationsDashboard = lazy(() => import('./home/OperationsDashboard'));

export function Home() {
  return <Suspense fallback={<main className="page"><Skeleton label="Loading dashboard" lines={5} /></main>}>
    <OperationsDashboard />
  </Suspense>;
}
