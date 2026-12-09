import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/auth-options";
import { PublicCompanyPage } from "@/features/organization/components/public-company-page";
import { getMembershipByOrgSlug } from "@/features/organization/lib/org-access";
import {
  getPublicCompany,
  publicCompanyPlainDescription,
  publicCompanyPlainName,
} from "@/features/organization/lib/public-company";
import { absoluteUrl } from "@/lib/seo";

type PageProps = {
  params: Promise<{ orgSlug: string }>;
};

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { orgSlug } = await params;
  const company = await getPublicCompany(orgSlug);
  if (!company) {
    return { title: "Company not found" };
  }

  const name = publicCompanyPlainName(company);
  const description =
    publicCompanyPlainDescription(company) ??
    (company.industry
      ? `${name} — ${company.industry}`
      : `${name} on Livefolio`);
  const url = absoluteUrl(`/company/${company.slug}`);

  return {
    title: name,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: name,
      description,
      url,
      type: "website",
      images: company.logoUrl
        ? [{ url: company.logoUrl }]
        : company.bannerUrl
          ? [{ url: company.bannerUrl }]
          : undefined,
    },
  };
}

export default async function PublicCompanyRoute({ params }: PageProps) {
  const { orgSlug } = await params;
  const company = await getPublicCompany(orgSlug);
  if (!company) notFound();

  const session = await getServerSession(authOptions);
  let canManage = false;
  if (session?.user?.id) {
    const access = await getMembershipByOrgSlug(orgSlug, session.user.id);
    canManage = Boolean(access);
  }

  return <PublicCompanyPage company={company} canManage={canManage} />;
}
