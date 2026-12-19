import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { COMPANIES, CompanyConfig, getCompanyById } from "@/lib/companies";
import { buildForwardHeaders } from "@/lib/api-helper";
import { buildPayslipsPdf } from "@/modules/payroll-run/utils/payslipPdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildUrl(base: string, path: string) {
  const b = String(base || "").replace(/\/+$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${b}${p}`;
}

function isTruthyFlag(v: unknown): boolean {
  if (v && typeof v === "object" && "data" in v && Array.isArray((v as { data?: unknown[] }).data)) {
    return Number((v as { data: unknown[] }).data[0] ?? 0) === 1;
  }
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v === 1;
  if (typeof v === "string") return v === "1" || v.toLowerCase() === "true";
  return false;
}

async function directusFetchJson(
  company: CompanyConfig,
  path: string,
  method: "GET" | "PATCH" = "GET",
  payload?: unknown,
  timeoutMs = 15000
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(buildUrl(company.apiBase, path), {
      method,
      headers: buildForwardHeaders(null, company, {
        forceServiceToken: true,
        contentType: method !== "GET" ? "application/json" : undefined,
      }),
      body: payload === undefined ? undefined : JSON.stringify(payload),
      cache: "no-store",
      signal: controller.signal,
    });
    const text = await res.text();
    let json: Record<string, unknown> | null = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const errArr = json?.errors as Array<{ message?: string }> | undefined;
      const err = new Error(
        errArr?.[0]?.message || `Directus API error (${res.status})`
      ) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const companiesParam = searchParams.get("companies");
    const selectedIds = companiesParam
      ? new Set(companiesParam.split(",").map((s) => s.trim()).filter(Boolean))
      : null;

    const targetCompanies = COMPANIES.filter(
      (c) => Boolean(c.apiBase) && !c.hidden && (!selectedIds || selectedIds.has(c.id))
    );

    const companyResults = await Promise.all(
      targetCompanies.map(async (company) => {
        try {
          // 1. Fetch POSTED payroll runs (latest 50)
          const runJson = await directusFetchJson(
            company,
            `/items/payroll_run?filter[status][_eq]=POSTED&sort=-cutoff_start&limit=50`
          );
          const runs = Array.isArray(runJson?.data)
            ? (runJson.data as Array<Record<string, unknown>>)
            : [];

          if (runs.length === 0) {
            return {
              company: {
                id: company.id,
                name: company.name,
                color: company.color,
                totalCount: 0,
                unsentCount: 0,
                sentCount: 0,
                error: null as string | null,
              },
              records: [] as Array<Record<string, unknown>>,
            };
          }

          const runMap = new Map<number, Record<string, unknown>>();
          const runIds: number[] = [];
          for (const r of runs) {
            const rid = Number(r.id ?? r.payroll_run_id);
            if (Number.isFinite(rid) && rid > 0) {
              runMap.set(rid, r);
              runIds.push(rid);
            }
          }

          // 2. Fetch employees for those runs
          const empQuery = new URLSearchParams({
            "filter[payroll_run_id][_in]": runIds.join(","),
            fields:
              "id,user_id,employee_name,department_name,department_name_snapshot,position,basic_pay,gross_pay,net_pay,payroll_run_id,is_payslip_sent,payslip_sent_at,payslip_sent_by,on_hold",
            limit: "-1",
          });
          const empJson = await directusFetchJson(
            company,
            `/items/payroll_run_employee?${empQuery.toString()}`
          );
          const rawEmps = Array.isArray(empJson?.data)
            ? (empJson.data as Array<Record<string, unknown>>)
            : [];

          // Exclude on-hold employees
          const employees = rawEmps.filter((emp) => !isTruthyFlag(emp.on_hold));

          // 3. Resolve user emails & missing department names
          const userIds = Array.from(
            new Set(
              employees
                .map((e) => Number(e.user_id))
                .filter((id) => Number.isFinite(id) && id > 0)
            )
          );

          const userMap = new Map<number, { email: string | null; deptId: number | null }>();
          const deptMap = new Map<number, string>();

          if (userIds.length > 0) {
            const [userJson, deptJson] = await Promise.all([
              directusFetchJson(
                company,
                `/items/user?limit=-1&fields=user_id,user_email,user_department`
              ).catch(() => null),
              directusFetchJson(
                company,
                `/items/department?limit=-1&fields=department_id,department_name`
              ).catch(() => null),
            ]);

            if (Array.isArray(deptJson?.data)) {
              for (const d of deptJson.data as Array<Record<string, unknown>>) {
                const did = Number(d.department_id);
                if (Number.isFinite(did)) {
                  deptMap.set(did, String(d.department_name || ""));
                }
              }
            }

            if (Array.isArray(userJson?.data)) {
              for (const u of userJson.data as Array<Record<string, unknown>>) {
                const uid = Number(u.user_id);
                if (Number.isFinite(uid)) {
                  const deptId = u.user_department != null ? Number(u.user_department) : null;
                  const email = u.user_email ? String(u.user_email).trim() : null;
                  userMap.set(uid, {
                    email: email || null,
                    deptId: deptId && Number.isFinite(deptId) ? deptId : null,
                  });
                }
              }
            }
          }

          let sentCount = 0;
          let unsentCount = 0;

          const records = employees.map((emp) => {
            const runId = Number(emp.payroll_run_id);
            const run = runMap.get(runId);
            const uid = Number(emp.user_id);
            const userInfo = userMap.get(uid);
            const resolvedDept =
              String(emp.department_name || emp.department_name_snapshot || "").trim() ||
              (userInfo?.deptId ? deptMap.get(userInfo.deptId) || "" : "") ||
              "No Department";

            const isSent = isTruthyFlag(emp.is_payslip_sent);
            if (isSent) sentCount++;
            else unsentCount++;

            const cutoffStart = run?.cutoff_start ? String(run.cutoff_start) : "";
            const cutoffEnd = run?.cutoff_end ? String(run.cutoff_end) : "";
            const cutoffPeriod =
              cutoffStart && cutoffEnd ? `${cutoffStart} to ${cutoffEnd}` : "Unknown";

            return {
              uid: `${company.id}:${emp.id}`,
              id: Number(emp.id),
              payroll_run_id: runId,
              payroll_ref_no: run?.payroll_ref_no ? String(run.payroll_ref_no) : null,
              user_id: uid,
              employee_name: String(emp.employee_name || "Unknown Employee"),
              user_email: userInfo?.email || null,
              position: String(emp.position || ""),
              department_name: resolvedDept,
              basic_pay: Number(emp.basic_pay || 0),
              gross_pay: Number(emp.gross_pay || 0),
              net_pay: Number(emp.net_pay || 0),
              cutoff_start: cutoffStart,
              cutoff_end: cutoffEnd,
              cutoff_period: cutoffPeriod,
              is_payslip_sent: isSent,
              payslip_sent_at: emp.payslip_sent_at ? String(emp.payslip_sent_at) : null,
              company_id: company.id,
              company_name: company.name,
              company_color: company.color,
            };
          });

          return {
            company: {
              id: company.id,
              name: company.name,
              color: company.color,
              totalCount: records.length,
              unsentCount,
              sentCount,
              error: null as string | null,
            },
            records,
          };
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "Failed to load entity payslips";
          return {
            company: {
              id: company.id,
              name: company.name,
              color: company.color,
              totalCount: 0,
              unsentCount: 0,
              sentCount: 0,
              error: msg,
            },
            records: [] as Array<Record<string, unknown>>,
          };
        }
      })
    );

    const companies = companyResults.map((r) => r.company);
    const records = companyResults
      .flatMap((r) => r.records)
      .sort((a, b) => {
        const cmpDate = String(b.cutoff_start || "").localeCompare(String(a.cutoff_start || ""));
        if (cmpDate !== 0) return cmpDate;
        const cmpSent = Number(Boolean(a.is_payslip_sent)) - Number(Boolean(b.is_payslip_sent));
        if (cmpSent !== 0) return cmpSent;
        return String(a.employee_name || "").localeCompare(String(b.employee_name || ""));
      });

    return NextResponse.json({ companies, records });
  } catch (err: unknown) {
    console.error("Unified Payslip Dispatch GET Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load unified payslips" },
      { status: 500 }
    );
  }
}

type DispatchItem = {
  companyId: string;
  empId: number;
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const items: DispatchItem[] = Array.isArray(body?.items) ? body.items : [];
    const sentBy = body?.sentBy != null ? Number(body.sentBy) : null;

    if (items.length === 0) {
      return NextResponse.json({ error: "No employees selected for dispatch" }, { status: 400 });
    }

    // Group items by companyId
    const byCompany = new Map<string, number[]>();
    for (const item of items) {
      const cid = String(item.companyId || "").trim();
      const eid = Number(item.empId);
      if (!cid || !Number.isFinite(eid) || eid <= 0) continue;
      const arr = byCompany.get(cid) ?? [];
      arr.push(eid);
      byCompany.set(cid, arr);
    }

    if (byCompany.size === 0) {
      return NextResponse.json({ error: "No valid dispatch targets provided" }, { status: 400 });
    }

    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.mailtrap.io",
      port: Number(process.env.SMTP_PORT) || 2525,
      auth: {
        user: process.env.SMTP_USER || "user",
        pass: process.env.SMTP_PASS || "pass",
      },
    });

    const results: Array<{
      uid: string;
      companyId: string;
      empId: number;
      employee_name?: string;
      success: boolean;
      error?: string;
    }> = [];

    for (const [companyId, empIds] of byCompany.entries()) {
      const company = getCompanyById(companyId);
      if (!company || !company.apiBase) {
        for (const empId of empIds) {
          results.push({
            uid: `${companyId}:${empId}`,
            companyId,
            empId,
            success: false,
            error: `Unknown entity: ${companyId}`,
          });
        }
        continue;
      }

      try {
        const empQuery = new URLSearchParams({
          "filter[id][_in]": empIds.join(","),
          limit: "-1",
        });
        const empJson = await directusFetchJson(
          company,
          `/items/payroll_run_employee?${empQuery.toString()}`
        );
        const employees = Array.isArray(empJson?.data)
          ? (empJson.data as Array<Record<string, unknown>>)
          : [];

        const foundIds = new Set(employees.map((e) => Number(e.id)));
        for (const empId of empIds) {
          if (!foundIds.has(empId)) {
            results.push({
              uid: `${companyId}:${empId}`,
              companyId,
              empId,
              success: false,
              error: "Payroll employee record not found",
            });
          }
        }

        // Cache payroll runs for this batch
        const runIds = Array.from(
          new Set(
            employees
              .map((e) => Number(e.payroll_run_id))
              .filter((id) => Number.isFinite(id) && id > 0)
          )
        );
        const runMap = new Map<number, Record<string, unknown>>();
        if (runIds.length > 0) {
          const runsJson = await directusFetchJson(
            company,
            `/items/payroll_run?filter[id][_in]=${runIds.join(",")}&limit=-1`
          ).catch(() => null);
          if (Array.isArray(runsJson?.data)) {
            for (const r of runsJson.data as Array<Record<string, unknown>>) {
              const rid = Number(r.id ?? r.payroll_run_id);
              if (Number.isFinite(rid)) runMap.set(rid, r);
            }
          }
        }

        for (const emp of employees) {
          const empId = Number(emp.id);
          const empName = String(emp.employee_name || "Employee");
          try {
            const userJson = await directusFetchJson(
              company,
              `/items/user/${emp.user_id}?fields=user_email`
            );
            const userData = userJson?.data as Record<string, unknown> | undefined;
            const userEmail = userData?.user_email ? String(userData.user_email).trim() : "";

            if (!userEmail) {
              results.push({
                uid: `${companyId}:${empId}`,
                companyId,
                empId,
                employee_name: empName,
                success: false,
                error: "No email found",
              });
              continue;
            }

            const run = runMap.get(Number(emp.payroll_run_id));
            const payrollPeriodLabel = run
              ? `${run.cutoff_start || ""} to ${run.cutoff_end || ""}`
              : "Unknown";

            const doc = await buildPayslipsPdf({
              rows: [emp as never],
              payrollPeriodLabel,
              payrollRefNo: run?.payroll_ref_no ? String(run.payroll_ref_no) : undefined,
              postedAt: run?.date_updated
                ? String(run.date_updated)
                : run?.date_created
                  ? String(run.date_created)
                  : undefined,
            });

            const pdfBuffer = Buffer.from(doc.output("arraybuffer") as ArrayBuffer);

            await transporter.sendMail({
              from: process.env.SMTP_FROM || `"${company.name} Payroll" <payroll@company.com>`,
              to: userEmail,
              subject: `[${company.name}] Payslip for ${payrollPeriodLabel}`,
              text: `Hi ${empName},\n\nPlease find attached your payslip from ${company.name} for the period ${payrollPeriodLabel}.\n\nBest Regards,\nHR/Payroll`,
              attachments: [
                {
                  filename: `Payslip_${empName.replace(/\s+/g, "_")}.pdf`,
                  content: pdfBuffer,
                },
              ],
            });

            await directusFetchJson(
              company,
              `/items/payroll_run_employee/${empId}`,
              "PATCH",
              {
                is_payslip_sent: 1,
                payslip_sent_at: new Date().toISOString(),
                payslip_sent_by: sentBy,
              }
            );

            results.push({
              uid: `${companyId}:${empId}`,
              companyId,
              empId,
              employee_name: empName,
              success: true,
            });
          } catch (empErr: unknown) {
            results.push({
              uid: `${companyId}:${empId}`,
              companyId,
              empId,
              employee_name: empName,
              success: false,
              error: empErr instanceof Error ? empErr.message : "Failed to send payslip",
            });
          }
        }
      } catch (compErr: unknown) {
        const msg = compErr instanceof Error ? compErr.message : "Entity dispatch failed";
        for (const empId of empIds) {
          results.push({
            uid: `${companyId}:${empId}`,
            companyId,
            empId,
            success: false,
            error: msg,
          });
        }
      }
    }

    return NextResponse.json({ success: true, results });
  } catch (err: unknown) {
    console.error("Unified Payslip Dispatch POST Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to dispatch payslips" },
      { status: 500 }
    );
  }
}
