import type { Metadata } from "next";
import { Suspense } from "react";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/auth-options";
import { RedeemForm } from "@/features/redeem/components/redeem-form";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Redeem Pro code",
  description: "Redeem a Livefolio Pro complimentary access code.",
  path: "/redeem",
  noIndex: true,
});

export default async function RedeemPage() {
  const session = await getServerSession(authOptions);
  const signedIn = Boolean(session?.user?.id && session.user.email);

  return (
    <Suspense fallback={null}>
      <RedeemForm signedIn={signedIn} email={session?.user?.email ?? null} />
    </Suspense>
  );
}