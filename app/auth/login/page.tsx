import { cookies } from "next/headers";
import { getCompanyById } from "@/lib/companies";
import LoginModule from "@/modules/auth/login/LoginModule";

export default async function Page() {
  const cookieStore = await cookies();
  const isUnifiedMode = cookieStore.get("unified_mode")?.value === "1";
  const companyId = cookieStore.get("selected_company_id")?.value;
  const company = getCompanyById(companyId);

  return (
    <LoginModule
      companyName={isUnifiedMode ? "Unified Workspace" : company?.name}
      companyColor={isUnifiedMode ? "#22d3ee" : company?.color}
    />
  );
}
