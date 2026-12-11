import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function TrackingRedirectPage() {
  redirect('/dashboard/monitoring');
}
