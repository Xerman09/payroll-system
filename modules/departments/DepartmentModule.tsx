"use client";
import React, { useEffect, useMemo, useState } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Building2, Clock, Plus, Search, Lock } from "lucide-react";
import { Input } from "@/components/ui/input";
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

import type { Department, DepartmentSchedule, UserLookup } from "./types";
import * as departmentApi from "./providers/departmentApi";

import DepartmentTable from "./components/DepartmentTable";
import DepartmentFormModal from "./components/DepartmentFormModal";
import DepartmentScheduleModal, {
  formatScheduleTime12h,
} from "./components/DepartmentScheduleModal";

export interface DepartmentModuleProps {
  embedded?: boolean;
  title?: string;
  openCreateSignal?: number;
}

export function DepartmentModule({
  embedded = false,
  title = "Department Management",
  openCreateSignal = 0,
}: DepartmentModuleProps = {}) {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [totalItems, setTotalItems] = useState<number>(0);
  
  const [allDepartments, setAllDepartments] = useState<Department[]>([]);
  const [allUsers, setAllUsers] = useState<UserLookup[]>([]);
  const [schedulesByDept, setSchedulesByDept] = useState<Record<number, DepartmentSchedule>>({});
  const [excludedPayrollDeptIds, setExcludedPayrollDeptIds] = useState<Set<number>>(new Set());
  const [togglingPayrollDeptId, setTogglingPayrollDeptId] = useState<number | null>(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [scheduleSearch, setScheduleSearch] = useState("");
  
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const [sortField, setSortField] = useState<keyof Department>("department_name");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage] = useState(10);
  const [isReadOnly, setIsReadOnly] = useState(false);

  // Modals
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [selectedDept, setSelectedDept] = useState<Department | null>(null);

  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleDept, setScheduleDept] = useState<Department | null>(null);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deptToDelete, setDeptToDelete] = useState<Department | null>(null);

  // Fetch lookups + schedules
  useEffect(() => {
    async function init() {
      try {
        const [depts, users, schedules, readOnlySetting, excludedIds] = await Promise.all([
          departmentApi.fetchAllDepartments(),
          departmentApi.fetchAllUsers(),
          departmentApi.fetchAllDepartmentSchedules(),
          departmentApi.fetchGeneralSetting("payroll_department_management_read_only"),
          departmentApi.fetchExcludedPayrollDepartmentIds(),
        ]);
        setAllDepartments(depts);
        setAllUsers(users);
        const map: Record<number, DepartmentSchedule> = {};
        for (const s of schedules) {
          if (s.department_id != null) {
            map[Number(s.department_id)] = s;
          }
        }
        setSchedulesByDept(map);
        setExcludedPayrollDeptIds(excludedIds);
        setIsReadOnly(readOnlySetting === "1" || readOnlySetting === "true");
      } catch {
        toast.error("Failed to load department lookups");
      }
    }
    init();
  }, [refreshKey]); // re-fetch all departments if we add a new one

  const openScheduleModal = (dept: Department) => {
    setScheduleDept(dept);
    setScheduleModalOpen(true);
  };

  const handleTogglePayroll = async (dept: Department, includeInPayroll: boolean) => {
    if (dept.department_id == null) return;
    const deptId = Number(dept.department_id);
    const prevSet = new Set(excludedPayrollDeptIds);
    const nextSet = new Set(excludedPayrollDeptIds);
    if (includeInPayroll) {
      nextSet.delete(deptId);
    } else {
      nextSet.add(deptId);
    }

    setExcludedPayrollDeptIds(nextSet);
    setTogglingPayrollDeptId(deptId);
    try {
      await departmentApi.saveExcludedPayrollDepartmentIds(nextSet);
      toast.success(
        includeInPayroll
          ? `"${dept.department_name}" is now included in payroll progress.`
          : `"${dept.department_name}" is excluded from payroll progress.`
      );
    } catch (err: unknown) {
      setExcludedPayrollDeptIds(prevSet);
      toast.error(err instanceof Error ? err.message : "Failed to update payroll status");
    } finally {
      setTogglingPayrollDeptId(null);
    }
  };

  const payrollIncludedCount = useMemo(
    () =>
      allDepartments.filter(
        (d) => d.department_id != null && !excludedPayrollDeptIds.has(Number(d.department_id))
      ).length,
    [allDepartments, excludedPayrollDeptIds]
  );

  const filteredScheduleDepts = useMemo(() => {
    const q = scheduleSearch.trim().toLowerCase();
    return allDepartments.filter((d) => {
      if (!q) return true;
      const sched = d.department_id != null ? schedulesByDept[d.department_id] : null;
      return (
        d.department_name.toLowerCase().includes(q) ||
        String(d.department_id ?? "").includes(q) ||
        (sched?.workdays_note || "").toLowerCase().includes(q)
      );
    });
  }, [allDepartments, schedulesByDept, scheduleSearch]);

  // Fetch paginated
  useEffect(() => {
    let cancel = false;
    setLoading(true);

    departmentApi
      .fetchDepartmentsPaged({
        page: currentPage,
        pageSize: rowsPerPage,
        search: searchTerm,
        sortField,
        sortOrder,
      })
      .then(({ rows, total }) => {
        if (cancel) return;
        setDepartments(rows);
        setTotalItems(total);
      })
      .catch((err: any) => {
        if (!cancel) toast.error("Failed to load departments");
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });

    return () => {
      cancel = true;
    };
  }, [currentPage, rowsPerPage, searchTerm, sortField, sortOrder, refreshKey]);

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchTerm(e.target.value);
    setCurrentPage(1);
  };

  const openCreateModal = () => {
    if (isReadOnly) {
      toast.error("Department management is in read-only mode. Adding departments is disabled.");
      return;
    }
    setSelectedDept(null);
    setFormModalOpen(true);
  };

  useEffect(() => {
    if (openCreateSignal > 0) {
      if (isReadOnly) {
        toast.error("Department management is in read-only mode. Adding departments is disabled.");
        return;
      }
      setSelectedDept(null);
      setFormModalOpen(true);
    }
  }, [openCreateSignal, isReadOnly]);

  const openEditModal = (dept: Department) => {
    setSelectedDept(dept);
    setFormModalOpen(true);
  };

  const confirmDelete = (dept: Department) => {
    if (isReadOnly) {
      toast.error("Department management is in read-only mode. Deleting departments is disabled.");
      return;
    }
    setDeptToDelete(dept);
    setDeleteDialogOpen(true);
  };

  const handleDelete = async () => {
    if (isReadOnly) {
      toast.error("Department management is in read-only mode. Deleting departments is disabled.");
      return;
    }
    if (!deptToDelete?.department_id) return;
    
    try {
      await departmentApi.deleteDepartment(deptToDelete.department_id);
      toast.success("Department deleted successfully");
      setRefreshKey((k) => k + 1);
    } catch (err: any) {
      toast.error(err.message || "Failed to delete department");
    } finally {
      setDeleteDialogOpen(false);
      setDeptToDelete(null);
    }
  };

  const content = (
    <>
      <div className={embedded ? "flex-1 space-y-6 max-w-7xl mx-auto w-full px-2 sm:px-4 pb-8" : "flex-1 space-y-6 max-w-7xl mx-auto w-full pt-6"}>
        {/* Header section */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <h1 className={embedded ? "text-2xl font-bold tracking-tight text-gray-900 dark:text-gray-100 flex items-center gap-2" : "text-3xl font-bold tracking-tight text-gray-900 dark:text-gray-100 flex items-center gap-2"}>
                <Building2 className={embedded ? "h-6 w-6 text-primary" : "h-7 w-7 text-primary"} />
                {title}
              </h1>
              {isReadOnly && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
                  <Lock className="h-3 w-3" /> Read-Only
                </span>
              )}
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {isReadOnly
                ? "Department management is in read-only mode. Adding, editing, and deleting records are restricted."
                : "Manage and organize company departments, schedules, and payroll inclusion."}
            </p>
          </div>
          {!isReadOnly && (
            <Button onClick={openCreateModal}>
              <Plus className="mr-2 h-4 w-4" /> Add Department
            </Button>
          )}
        </div>
        
        <Separator className="bg-gray-200 dark:bg-gray-800" />

        <Tabs defaultValue="directory" className="w-full space-y-4">
          <TabsList className="grid w-full max-w-md grid-cols-2">
            <TabsTrigger value="directory" className="gap-2">
              <Building2 className="h-4 w-4" />
              Departments Directory
            </TabsTrigger>
            <TabsTrigger value="schedules" className="gap-2">
              <Clock className="h-4 w-4" />
              Department Schedules
            </TabsTrigger>
          </TabsList>

          <TabsContent value="directory" className="outline-none">
            <Card className="border-gray-200 dark:border-gray-800 shadow-sm bg-white/50 dark:bg-gray-900/50 backdrop-blur-xl">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg font-medium flex items-center gap-2">
                  Departments Directory
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Filters Row */}
                <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
                  <div className="relative w-full md:w-80">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      placeholder="Search by ID, name, or head..."
                      value={searchTerm}
                      onChange={handleSearch}
                      className="pl-9"
                    />
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Counted in Payroll:{" "}
                    <span className="font-semibold text-foreground">{payrollIncludedCount}</span> /{" "}
                    {allDepartments.length} departments
                  </div>
                </div>

                <DepartmentTable
                  loading={loading}
                  departments={departments}
                  allDepartments={allDepartments}
                  allUsers={allUsers}
                  schedulesByDept={schedulesByDept}
                  totalItems={totalItems}
                  page={currentPage}
                  pageSize={rowsPerPage}
                  sortField={sortField}
                  sortOrder={sortOrder}
                  onPageChange={setCurrentPage}
                  onSort={(field) => {
                    if (sortField === field) {
                      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
                    } else {
                      setSortField(field);
                      setSortOrder("asc");
                    }
                  }}
                  onEdit={openEditModal}
                  onDelete={confirmDelete}
                  onManageSchedule={openScheduleModal}
                  excludedPayrollDeptIds={excludedPayrollDeptIds}
                  togglingPayrollDeptId={togglingPayrollDeptId}
                  onTogglePayroll={handleTogglePayroll}
                  isReadOnly={isReadOnly}
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="schedules" className="outline-none">
            <Card className="border-gray-200 dark:border-gray-800 shadow-sm bg-white/50 dark:bg-gray-900/50 backdrop-blur-xl">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg font-medium flex items-center gap-2">
                  <Clock className="h-5 w-5 text-primary" />
                  Department Shift Schedules
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
                  <div className="relative w-full sm:w-80">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      placeholder="Search department or workdays note..."
                      value={scheduleSearch}
                      onChange={(e) => setScheduleSearch(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Configured:{" "}
                    <span className="font-semibold text-foreground">
                      {Object.keys(schedulesByDept).length}
                    </span>{" "}
                    / {allDepartments.length} departments
                  </div>
                </div>

                <div className="rounded-md border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-gray-50 dark:bg-gray-900">
                      <TableRow>
                        <TableHead className="min-w-[180px]">Department</TableHead>
                        <TableHead>Work Hours</TableHead>
                        <TableHead>Lunch Break</TableHead>
                        <TableHead>Short Break</TableHead>
                        <TableHead>Working Days</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredScheduleDepts.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                            No departments match your search.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredScheduleDepts.map((dept) => {
                          const sched =
                            dept.department_id != null
                              ? schedulesByDept[dept.department_id] ?? null
                              : null;
                          return (
                            <TableRow key={dept.department_id}>
                              <TableCell>
                                <div className="font-semibold text-foreground">
                                  {dept.department_name}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  ID #{dept.department_id}
                                </div>
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-sm">
                                {sched ? (
                                  <span className="font-medium">
                                    {formatScheduleTime12h(sched.work_start)} –{" "}
                                    {formatScheduleTime12h(sched.work_end)}
                                  </span>
                                ) : (
                                  <Badge variant="outline" className="text-xs text-muted-foreground font-normal">
                                    Not Set
                                  </Badge>
                                )}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                                {sched?.lunch_start || sched?.lunch_end
                                  ? `${formatScheduleTime12h(sched.lunch_start)} – ${formatScheduleTime12h(sched.lunch_end)}`
                                  : "—"}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                                {sched?.break_start || sched?.break_end
                                  ? `${formatScheduleTime12h(sched.break_start)} – ${formatScheduleTime12h(sched.break_end)}`
                                  : "—"}
                              </TableCell>
                              <TableCell className="text-sm">
                                {sched ? (
                                  <div>
                                    <span className="font-medium">{sched.working_days} days/wk</span>
                                    {sched.workdays_note && (
                                      <div className="text-xs text-muted-foreground">
                                        {sched.workdays_note}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  "—"
                                )}
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  type="button"
                                  variant={sched ? "outline" : "default"}
                                  size="sm"
                                  className="h-8 text-xs gap-1.5"
                                  onClick={() => openScheduleModal(dept)}
                                >
                                  <Clock className="h-3.5 w-3.5" />
                                  {sched ? "Edit Schedule" : "Set Schedule"}
                                </Button>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      <DepartmentFormModal
        open={formModalOpen}
        onOpenChange={setFormModalOpen}
        department={selectedDept}
        allDepartments={allDepartments}
        allUsers={allUsers}
        onSaved={() => {
          setRefreshKey((k) => k + 1);
        }}
        isReadOnly={isReadOnly}
      />

      <DepartmentScheduleModal
        open={scheduleModalOpen}
        onOpenChange={setScheduleModalOpen}
        department={scheduleDept}
        schedule={
          scheduleDept?.department_id != null
            ? schedulesByDept[scheduleDept.department_id] ?? null
            : null
        }
        onSaved={(saved) => {
          if (saved.department_id != null) {
            setSchedulesByDept((prev) => ({
              ...prev,
              [Number(saved.department_id)]: saved,
            }));
          }
        }}
        onDeleted={(deptId) => {
          setSchedulesByDept((prev) => {
            const copy = { ...prev };
            delete copy[deptId];
            return copy;
          });
        }}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the department &quot;{deptToDelete?.department_name}&quot;.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  if (embedded) return content;

  return <DashboardLayout>{content}</DashboardLayout>;
}
