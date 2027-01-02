"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Layers,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { EmployeeModule } from "@/modules/employees/EmployeeModule";
import EmployeeFormModal from "@/modules/employees/components/EmployeeFormModal";
import * as employeeApi from "@/modules/employees/providers/employeeApi";
import type { Employee } from "@/modules/employees/types";
import type {
  UnifiedUserRow,
  UnifiedUsersCompanyMeta,
  UnifiedUsersResponse,
} from "@/app/api/unified/users/route";

interface EntityOption {
  id: string;
  name: string;
  description: string;
  color: string;
}

const ALL_COMPANIES_ID = "ALL";
const PAGE_SIZE = 25;

function setCompanyCookie(companyId: string) {
  const date = new Date();
  date.setTime(date.getTime() + 24 * 60 * 60 * 1000);
  document.cookie = `selected_company_id=${companyId}; expires=${date.toUTCString()}; path=/`;
}

export default function UnifiedUserManagementModule() {
  const [entities, setEntities] = useState<EntityOption[]>([]);
  const [loadingEntities, setLoadingEntities] = useState(true);
  const [activeCompanyId, setActiveCompanyId] = useState<string>(ALL_COMPANIES_ID);
  const [registerSignal, setRegisterSignal] = useState(0);

  // "All Companies" consolidated directory state
  const [allData, setAllData] = useState<UnifiedUsersResponse | null>(null);
  const [loadingAll, setLoadingAll] = useState(true);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [search, setSearch] = useState("");
  const [positionSearch, setPositionSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [employmentStatusFilter, setEmploymentStatusFilter] = useState("");
  const [userTypeFilter, setUserTypeFilter] = useState<"ALL" | "EMPLOYEES" | "NON_EMPLOYEES">("ALL");
  const [accountStatusFilter, setAccountStatusFilter] = useState<"ACTIVE" | "INACTIVE" | "ALL">("ACTIVE");
  const [page, setPage] = useState(1);

  // Modal state when operating from "All Companies"
  const [pickCompanyOpen, setPickCompanyOpen] = useState(false);
  const [registerTargetCompanyId, setRegisterTargetCompanyId] = useState<string>("");
  const [allFormModalOpen, setAllFormModalOpen] = useState(false);
  const [allFormCompanyId, setAllFormCompanyId] = useState<string>("");
  const [allFormEmployee, setAllFormEmployee] = useState<Employee | null>(null);

  // Delete dialog in "All Companies"
  const [deleteTarget, setDeleteTarget] = useState<UnifiedUserRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function loadEntities() {
      try {
        setLoadingEntities(true);
        const res = await fetch("/api/entities", { cache: "no-store" });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success || !Array.isArray(json.data)) {
          throw new Error(json?.error || "Failed to load entities");
        }
        const list: EntityOption[] = json.data;
        if (!mounted) return;
        setEntities(list);
      } catch (err: unknown) {
        if (mounted) {
          toast.error(err instanceof Error ? err.message : "Failed to load companies");
        }
      } finally {
        if (mounted) setLoadingEntities(false);
      }
    }
    void loadEntities();
    return () => {
      mounted = false;
    };
  }, []);

  const loadAllUsers = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshingAll(true);
      else setLoadingAll(true);

      const res = await fetch("/api/unified/users", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || "Failed to load users across companies");
      }
      setAllData(json as UnifiedUsersResponse);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to load users");
    } finally {
      setLoadingAll(false);
      setRefreshingAll(false);
    }
  }, []);

  useEffect(() => {
    if (activeCompanyId === ALL_COMPANIES_ID) {
      void loadAllUsers(false);
    }
  }, [activeCompanyId, loadAllUsers]);

  const activeEntity = useMemo(
    () =>
      activeCompanyId === ALL_COMPANIES_ID
        ? null
        : entities.find((e) => e.id === activeCompanyId) ?? null,
    [entities, activeCompanyId]
  );

  const companiesMetaMap = useMemo(() => {
    const map = new Map<string, UnifiedUsersCompanyMeta>();
    for (const c of allData?.companies ?? []) {
      map.set(c.company_id, c);
    }
    return map;
  }, [allData?.companies]);

  const allFormCompanyMeta = useMemo(
    () => (allFormCompanyId ? companiesMetaMap.get(allFormCompanyId) ?? null : null),
    [allFormCompanyId, companiesMetaMap]
  );

  const allDepartmentNames = useMemo(() => {
    const set = new Set<string>();
    for (const r of allData?.rows ?? []) {
      if (r.department_name) set.add(r.department_name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allData?.rows]);

  const allEmploymentStatusNames = useMemo(() => {
    const set = new Set<string>();
    for (const r of allData?.rows ?? []) {
      if (r.status_name && r.status_name !== "—") set.add(r.status_name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allData?.rows]);

  const hasActiveFilters = Boolean(
    search.trim() ||
      positionSearch.trim() ||
      departmentFilter ||
      employmentStatusFilter ||
      userTypeFilter !== "ALL" ||
      accountStatusFilter !== "ACTIVE"
  );

  const resetAllFilters = () => {
    setSearch("");
    setPositionSearch("");
    setDepartmentFilter("");
    setEmploymentStatusFilter("");
    setUserTypeFilter("ALL");
    setAccountStatusFilter("ACTIVE");
    setPage(1);
  };

  const filteredAllRows = useMemo(() => {
    const rows = allData?.rows ?? [];
    const q = search.trim().toLowerCase();
    const posQ = positionSearch.trim().toLowerCase();
    return rows.filter((r) => {
      if (accountStatusFilter === "ACTIVE" && r.is_inactive) return false;
      if (accountStatusFilter === "INACTIVE" && !r.is_inactive) return false;

      if (userTypeFilter !== "ALL") {
        const empFlag = r.employee.is_employee;
        const isEmp =
          empFlag === undefined || empFlag === null
            ? true
            : empFlag === 1 || empFlag === true;
        if (userTypeFilter === "EMPLOYEES" && !isEmp) return false;
        if (userTypeFilter === "NON_EMPLOYEES" && isEmp) return false;
      }

      if (departmentFilter && r.department_name !== departmentFilter) return false;
      if (employmentStatusFilter && r.status_name !== employmentStatusFilter) return false;

      if (posQ && !String(r.employee.user_position ?? "").toLowerCase().includes(posQ)) {
        return false;
      }

      if (!q) return true;
      return (
        r.full_name.toLowerCase().includes(q) ||
        r.company_name.toLowerCase().includes(q) ||
        r.department_name.toLowerCase().includes(q) ||
        String(r.employee.user_position ?? "").toLowerCase().includes(q) ||
        String(r.employee.user_email ?? "").toLowerCase().includes(q) ||
        String(r.employee.user_contact ?? "").toLowerCase().includes(q) ||
        String(r.employee.biometric_id ?? "").toLowerCase().includes(q) ||
        String(r.employee.rf_id ?? "").toLowerCase().includes(q) ||
        String(r.user_id).includes(q)
      );
    });
  }, [
    allData?.rows,
    search,
    positionSearch,
    departmentFilter,
    employmentStatusFilter,
    userTypeFilter,
    accountStatusFilter,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredAllRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedAllRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredAllRows.slice(start, start + PAGE_SIZE);
  }, [filteredAllRows, safePage]);

  const handleSelectCompany = (companyId: string) => {
    if (companyId === activeCompanyId) return;
    if (companyId !== ALL_COMPANIES_ID) {
      setCompanyCookie(companyId);
      const found = entities.find((e) => e.id === companyId);
      if (found) toast.info(`Switched User Management to ${found.name}`);
    } else {
      toast.info("Showing all users across all companies");
    }
    setActiveCompanyId(companyId);
  };

  const handleClickRegisterUser = () => {
    if (activeCompanyId === ALL_COMPANIES_ID) {
      const onlineWritable = (allData?.companies ?? []).filter((c) => c.ok && !c.is_read_only);
      const defaultCompany = onlineWritable[0]?.company_id ?? entities[0]?.id ?? "";
      setRegisterTargetCompanyId(defaultCompany);
      setPickCompanyOpen(true);
    } else {
      setRegisterSignal((n) => n + 1);
    }
  };

  const confirmRegisterCompany = () => {
    if (!registerTargetCompanyId) {
      toast.error("Please select a company.");
      return;
    }
    const meta = companiesMetaMap.get(registerTargetCompanyId);
    if (meta?.is_read_only) {
      toast.error(`${meta.company_name} is in read-only mode. Registering users is disabled.`);
      return;
    }
    setCompanyCookie(registerTargetCompanyId);
    setAllFormCompanyId(registerTargetCompanyId);
    setAllFormEmployee(null);
    setPickCompanyOpen(false);
    setAllFormModalOpen(true);
  };

  const openEditFromAll = (row: UnifiedUserRow) => {
    setCompanyCookie(row.company_id);
    setAllFormCompanyId(row.company_id);
    setAllFormEmployee(row.employee);
    setAllFormModalOpen(true);
  };

  const confirmDeleteFromAll = (row: UnifiedUserRow) => {
    if (row.is_read_only) {
      toast.error(`${row.company_name} is in read-only mode. Deleting users is disabled.`);
      return;
    }
    setDeleteTarget(row);
  };

  const handleDeleteFromAll = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      setCompanyCookie(deleteTarget.company_id);
      await employeeApi.deleteEmployee(deleteTarget.user_id);
      toast.success(`Deleted ${deleteTarget.full_name} from ${deleteTarget.company_name}`);
      setDeleteTarget(null);
      await loadAllUsers(true);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to delete user");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="mx-auto w-full max-w-7xl space-y-4 px-2 pt-4 sm:px-4">
        {/* Company Switcher & Quick User Registration Header */}
        <Card className="rounded-2xl border bg-card shadow-sm">
          <CardContent className="p-4 sm:p-5 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary shrink-0">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold tracking-tight">Unified User Management</h2>
                    {activeCompanyId === ALL_COMPANIES_ID ? (
                      <Badge variant="secondary" className="gap-1.5 font-medium">
                        <Layers className="h-3 w-3" />
                        All Companies
                      </Badge>
                    ) : activeEntity ? (
                      <Badge
                        variant="outline"
                        className="gap-1.5 font-medium"
                        style={{ borderColor: `${activeEntity.color}55` }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: activeEntity.color }}
                        />
                        {activeEntity.name}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    View all users across every business unit at once, or pick a specific company to manage and register users.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground mr-1">
                  <Building2 className="h-3.5 w-3.5" />
                  <span>{entities.length} companies</span>
                </div>
                {activeCompanyId === ALL_COMPANIES_ID && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 gap-1.5"
                    disabled={loadingAll || refreshingAll}
                    onClick={() => void loadAllUsers(true)}
                  >
                    <RefreshCw
                      className={cn("h-4 w-4", (loadingAll || refreshingAll) && "animate-spin")}
                    />
                    Refresh
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  className="h-9 gap-1.5"
                  disabled={loadingEntities || entities.length === 0}
                  onClick={handleClickRegisterUser}
                >
                  <UserPlus className="h-4 w-4" />
                  Register User
                </Button>
              </div>
            </div>

            {loadingEntities ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Loading companies...</span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant={activeCompanyId === ALL_COMPANIES_ID ? "default" : "outline"}
                  className="h-8 text-xs gap-1.5 rounded-full"
                  onClick={() => handleSelectCompany(ALL_COMPANIES_ID)}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>All Companies</span>
                  {allData && (
                    <span className="font-mono text-[11px] opacity-80">
                      ({allData.summary.total_users})
                    </span>
                  )}
                </Button>

                {entities.map((entity) => {
                  const selected = entity.id === activeCompanyId;
                  const meta = companiesMetaMap.get(entity.id);
                  return (
                    <Button
                      key={entity.id}
                      type="button"
                      size="sm"
                      variant={selected ? "default" : "outline"}
                      className="h-8 text-xs gap-1.5 rounded-full"
                      onClick={() => handleSelectCompany(entity.id)}
                    >
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: entity.color }}
                      />
                      <span>{entity.name}</span>
                      {meta && (
                        <span className="font-mono text-[11px] opacity-75">
                          ({meta.ok ? meta.user_count : "offline"})
                        </span>
                      )}
                    </Button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Main Content */}
      {loadingEntities ? (
        <div className="mx-auto w-full max-w-7xl px-4 py-16 flex flex-col items-center justify-center text-muted-foreground gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <span className="text-sm">Loading user management...</span>
        </div>
      ) : activeCompanyId === ALL_COMPANIES_ID ? (
        <div className="mx-auto w-full max-w-7xl space-y-4 px-2 py-4 sm:px-4 pb-8">
          {/* Online / Offline status strip */}
          {!loadingAll && allData && (
            <div className="flex flex-wrap items-center gap-2">
              {allData.companies.map((c) => (
                <Badge
                  key={c.company_id}
                  variant="outline"
                  className={cn(
                    "gap-1.5 px-2.5 py-1 text-xs font-medium",
                    !c.ok && "border-destructive/40 text-destructive bg-destructive/5"
                  )}
                  title={c.error || `${c.company_name}: ${c.user_count} users`}
                >
                  {c.ok ? (
                    <Wifi className="h-3 w-3 text-emerald-500" />
                  ) : (
                    <WifiOff className="h-3 w-3 text-destructive" />
                  )}
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: c.company_color }}
                  />
                  <span>{c.company_name}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    ({c.ok ? c.user_count : "offline"})
                  </span>
                </Badge>
              ))}
            </div>
          )}

          {/* Consolidated Users Table */}
          <Card className="rounded-2xl border shadow-xs">
            <CardHeader className="space-y-4 pb-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base font-semibold">
                    All Companies — User Directory
                  </CardTitle>
                  <CardDescription>
                    Showing{" "}
                    <span className="font-semibold text-foreground">
                      {filteredAllRows.length.toLocaleString()}
                    </span>{" "}
                    {filteredAllRows.length === 1 ? "user" : "users"} across{" "}
                    {allData?.summary.online_companies ?? 0} online{" "}
                    {(allData?.summary.online_companies ?? 0) === 1 ? "company" : "companies"}.
                  </CardDescription>
                </div>

                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1 text-xs text-muted-foreground hover:text-foreground self-start sm:self-auto"
                    onClick={resetAllFilters}
                  >
                    <X className="h-3.5 w-3.5" />
                    Clear Filters
                  </Button>
                )}
              </div>

              {/* Expanded Multi-Field Search & Filter Bar */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
                <div className="relative sm:col-span-2">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search name, ID, email, contact, RFID..."
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    className="pl-9 h-9"
                  />
                </div>

                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Filter position..."
                    value={positionSearch}
                    onChange={(e) => {
                      setPositionSearch(e.target.value);
                      setPage(1);
                    }}
                    className="pl-9 h-9"
                  />
                </div>

                <select
                  value={departmentFilter}
                  onChange={(e) => {
                    setDepartmentFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">All Departments</option>
                  {allDepartmentNames.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>

                <select
                  value={employmentStatusFilter}
                  onChange={(e) => {
                    setEmploymentStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">All Employment Status</option>
                  {allEmploymentStatusNames.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={accountStatusFilter}
                    onChange={(e) => {
                      setAccountStatusFilter(e.target.value as "ACTIVE" | "INACTIVE" | "ALL");
                      setPage(1);
                    }}
                    className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                    <option value="ALL">All Status</option>
                  </select>

                  <select
                    value={userTypeFilter}
                    onChange={(e) => {
                      setUserTypeFilter(e.target.value as "ALL" | "EMPLOYEES" | "NON_EMPLOYEES");
                      setPage(1);
                    }}
                    className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                  >
                    <option value="ALL">All Users</option>
                    <option value="EMPLOYEES">Employees</option>
                    <option value="NON_EMPLOYEES">Non-Emp</option>
                  </select>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="rounded-xl border overflow-x-auto">
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="w-12">#</TableHead>
                      <TableHead className="min-w-[230px]">User / Employee</TableHead>
                      <TableHead className="min-w-[180px]">Company</TableHead>
                      <TableHead className="min-w-[150px]">Department</TableHead>
                      <TableHead className="min-w-[150px]">Position</TableHead>
                      <TableHead className="min-w-[110px]">Status</TableHead>
                      <TableHead className="w-[120px] text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loadingAll ? (
                      Array.from({ length: 10 }).map((_, idx) => (
                        <TableRow key={idx}>
                          <TableCell><Skeleton className="h-4 w-8" /></TableCell>
                          <TableCell><Skeleton className="h-4 w-44" /></TableCell>
                          <TableCell><Skeleton className="h-4 w-36" /></TableCell>
                          <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                          <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                          <TableCell><Skeleton className="h-5 w-16" /></TableCell>
                          <TableCell className="text-right"><Skeleton className="h-8 w-20 ml-auto" /></TableCell>
                        </TableRow>
                      ))
                    ) : paginatedAllRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                          {hasActiveFilters
                            ? "No users match your current search or filters."
                            : "No users found across connected companies."}
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedAllRows.map((row, idx) => (
                        <TableRow
                          key={row.row_key}
                          className={cn(row.is_inactive && "opacity-60")}
                        >
                          <TableCell className="text-xs text-muted-foreground tabular-nums">
                            {(safePage - 1) * PAGE_SIZE + idx + 1}
                          </TableCell>
                          <TableCell>
                            <div className="font-semibold text-foreground">{row.full_name}</div>
                            <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5">
                              <span className="font-mono">#{row.user_id}</span>
                              {row.employee.user_email && (
                                <>
                                  <span>•</span>
                                  <span>{row.employee.user_email}</span>
                                </>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: row.company_color }}
                              />
                              <span className="text-sm text-foreground">{row.company_name}</span>
                            </div>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {row.department_name}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {row.employee.user_position || "—"}
                          </TableCell>
                          <TableCell>
                            {row.is_inactive ? (
                              <Badge
                                variant="outline"
                                className="border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400 text-[11px]"
                              >
                                Inactive
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[11px]"
                              >
                                Active
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-8 px-2"
                                title={row.is_read_only ? "View User" : "Edit User"}
                                onClick={() => openEditFromAll(row)}
                              >
                                {row.is_read_only ? (
                                  <Eye className="h-4 w-4 text-muted-foreground" />
                                ) : (
                                  <Pencil className="h-4 w-4 text-muted-foreground" />
                                )}
                              </Button>
                              {!row.is_read_only && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 px-2 text-muted-foreground hover:text-destructive"
                                  title="Delete User"
                                  onClick={() => confirmDeleteFromAll(row)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>

              {!loadingAll && filteredAllRows.length > 0 && (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pt-1">
                  <div className="text-xs text-muted-foreground">
                    Showing{" "}
                    <span className="font-semibold text-foreground">
                      {(safePage - 1) * PAGE_SIZE + 1}–
                      {Math.min(safePage * PAGE_SIZE, filteredAllRows.length)}
                    </span>{" "}
                    of{" "}
                    <span className="font-semibold text-foreground">
                      {filteredAllRows.length.toLocaleString()}
                    </span>{" "}
                    users
                  </div>

                  {totalPages > 1 && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1"
                        disabled={safePage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Prev
                      </Button>
                      <span className="text-xs text-muted-foreground px-2 tabular-nums">
                        Page {safePage} of {totalPages}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1"
                        disabled={safePage >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      >
                        Next
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="pt-4">
          <EmployeeModule
            key={activeCompanyId}
            embedded
            title={activeEntity ? `${activeEntity.name} — User Directory` : "User Directory"}
            addButtonLabel="Register User"
            openRegisterSignal={registerSignal}
          />
        </div>
      )}

      {/* Company Picker Dialog for Register User in "All Companies" view */}
      <Dialog open={pickCompanyOpen} onOpenChange={setPickCompanyOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-primary" />
              Select Company for New User
            </DialogTitle>
            <DialogDescription>
              Choose which company database this new user should be registered into.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            {entities.map((entity) => {
              const meta = companiesMetaMap.get(entity.id);
              const disabled = meta ? !meta.ok || meta.is_read_only : false;
              const selected = registerTargetCompanyId === entity.id;
              return (
                <button
                  key={entity.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setRegisterTargetCompanyId(entity.id)}
                  className={cn(
                    "w-full flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-all",
                    selected
                      ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                      : "border-border hover:border-primary/40",
                    disabled && "opacity-50 cursor-not-allowed"
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-3 w-3 rounded-full shrink-0"
                      style={{ backgroundColor: entity.color }}
                    />
                    <span className="text-sm font-semibold truncate">{entity.name}</span>
                  </div>
                  <div className="text-[11px] text-muted-foreground shrink-0">
                    {meta && !meta.ok
                      ? "Offline"
                      : meta?.is_read_only
                        ? "Read-Only"
                        : meta
                          ? `${meta.user_count} users`
                          : ""}
                  </div>
                </button>
              );
            })}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPickCompanyOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!registerTargetCompanyId}
              onClick={confirmRegisterCompany}
            >
              Continue to Registration
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Shared EmployeeFormModal for Edit / Register directly from "All Companies" view */}
      <EmployeeFormModal
        open={allFormModalOpen}
        onOpenChange={setAllFormModalOpen}
        employee={allFormEmployee}
        companyId={allFormCompanyId || undefined}
        departments={allFormCompanyMeta?.departments ?? []}
        employmentStatuses={allFormCompanyMeta?.employment_statuses ?? []}
        isReadOnly={allFormCompanyMeta?.is_read_only ?? false}
        onSaved={() => {
          void loadAllUsers(true);
        }}
      />

      {/* Delete Confirmation Dialog for "All Companies" view */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete User?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete{" "}
              <span className="font-semibold text-foreground">{deleteTarget?.full_name}</span> from{" "}
              <span className="font-semibold text-foreground">{deleteTarget?.company_name}</span>.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void handleDeleteFromAll();
              }}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
