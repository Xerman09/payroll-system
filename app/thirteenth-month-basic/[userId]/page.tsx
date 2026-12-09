import ThirteenthMonthBasicModule from "@/modules/thirteenth-month-basic";

export const metadata = {
  title: "13th Month Pay (Basic Salary) | HR & Payroll",
  description: "Statutory DOLE PD 851 13th month pay computation based on actual basic salary earned divided by 12",
};

interface PageProps {
  params: Promise<{ userId: string }>;
}

export default async function Page({ params }: PageProps) {
  const resolved = await params;
  return <ThirteenthMonthBasicModule initialUserId={resolved?.userId} />;
}
