import { redirect } from 'next/navigation';

export default async function ShortEmergencyLinkPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  redirect(`/emergency/helper/${encodeURIComponent(token)}`);
}
