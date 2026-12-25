"use client";

import React, { useEffect, useMemo, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import {
  User,
  MapPin,
  Briefcase,
  BadgeCheck,
  Loader2,
  PiggyBank,
  Trash2,
  X,
  Lock,
  Plus,
  CheckCircle2,
} from "lucide-react";

import type { Employee, Department, EmploymentStatus, BankName, UserBank } from "../types";
import type {
  PSGCProvince,
  PSGCCityMunicipality,
  PSGCBarangay,
} from "../../compensation-settings/types";
import {
  getAllProvincesAndDistricts,
  getCitiesInProvince,
  getBarangaysInCity,
} from "../../compensation-settings/utils/psgcApi";
import * as employeeApi from "../providers/employeeApi";

interface EmployeeFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: Employee | null;
  departments: Department[];
  employmentStatuses: EmploymentStatus[];
  onSaved: () => void;
  isReadOnly?: boolean;
}

type TabKey = "personal" | "contact" | "job" | "ids" | "banks";

const PAYROLL_PRIMARY = "bg-persian-blue-800 hover:bg-persian-blue-700 text-white";
const PAYROLL_OUTLINE =
  "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 " +
  "dark:bg-transparent dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-900/40";

function formatDisplayDate(raw?: string | null): string {
  if (!raw) return "—";
  try {
    const parsed = parseISO(raw);
    if (isValid(parsed)) return format(parsed, "MMM dd, yyyy");
    const fallback = new Date(raw);
    if (isValid(fallback)) return format(fallback, "MMM dd, yyyy");
    return "—";
  } catch {
    return "—";
  }
}

export default function EmployeeFormModal({
  open,
  onOpenChange,
  employee,
  departments,
  employmentStatuses,
  onSaved,
  isReadOnly = false,
}: EmployeeFormModalProps) {
  const [activeTab, setActiveTab] = useState<TabKey>("personal");
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState<Partial<Employee>>({});

  // PSGC State
  const [provinces, setProvinces] = useState<PSGCProvince[]>([]);
  const [cities, setCities] = useState<PSGCCityMunicipality[]>([]);
  const [barangays, setBarangays] = useState<PSGCBarangay[]>([]);

  const [selectedProvinceCode, setSelectedProvinceCode] = useState("");
  const [selectedCityCode, setSelectedCityCode] = useState("");

  const [loadingProvinces, setLoadingProvinces] = useState(false);
  const [loadingCities, setLoadingCities] = useState(false);
  const [loadingBarangays, setLoadingBarangays] = useState(false);

  // Bank State
  const [bankNames, setBankNames] = useState<BankName[]>([]);
  const [userBanks, setUserBanks] = useState<UserBank[]>([]);
  const [loadingBanks, setLoadingBanks] = useState(false);
  const [newBankId, setNewBankId] = useState("");
  const [newBankAcct, setNewBankAcct] = useState("");

  useEffect(() => {
    let mounted = true;
    setLoadingProvinces(true);
    getAllProvincesAndDistricts()
      .then((res) => {
        if (mounted) setProvinces(res);
      })
      .catch(console.error)
      .finally(() => {
        if (mounted) setLoadingProvinces(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Reset form and tab when modal opens / employee changes
  useEffect(() => {
    if (open) {
      setActiveTab("personal");
      setSelectedProvinceCode("");
      setSelectedCityCode("");
      setCities([]);
      setBarangays([]);

      if (employee) {
        setFormData(employee);
      } else {
        setFormData({
          user_fname: "",
          user_lname: "",
          user_mname: "",
          user_email: "",
          user_contact: "",
          user_position: "",
          is_employee: 1,
          is_deleted: 0,
        });
      }
    }
  }, [open, employee]);

  useEffect(() => {
    let mounted = true;
    if (open) {
      setLoadingBanks(true);
      Promise.all([
        employeeApi.fetchBankNames(),
        employee?.user_id ? employeeApi.fetchUserBanks(employee.user_id) : Promise.resolve([]),
      ])
        .then(([bn, ub]) => {
          if (mounted) {
            setBankNames(bn);
            setUserBanks(ub);
          }
        })
        .catch(console.error)
        .finally(() => {
          if (mounted) setLoadingBanks(false);
        });
    }
    return () => {
      mounted = false;
    };
  }, [open, employee?.user_id]);

  // Reverse lookup to populate cascading dropdowns automatically when editing
  useEffect(() => {
    if (open && formData.user_province && provinces.length > 0 && !selectedProvinceCode) {
      const pMatch = provinces.find((p) => p.name === formData.user_province);
      if (pMatch) {
        setSelectedProvinceCode(pMatch.code);
        setLoadingCities(true);
        getCitiesInProvince(pMatch.code)
          .then((cRes) => {
            setCities(cRes);
            if (formData.user_city) {
              const cMatch = cRes.find((c) => c.name === formData.user_city);
              if (cMatch) {
                setSelectedCityCode(cMatch.code);
                setLoadingBarangays(true);
                getBarangaysInCity(cMatch.code)
                  .then((bRes) => {
                    setBarangays(bRes);
                  })
                  .finally(() => setLoadingBarangays(false));
              }
            }
          })
          .finally(() => setLoadingCities(false));
      }
    }
  }, [open, formData.user_province, provinces, selectedProvinceCode, formData.user_city]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    if (type === "checkbox") {
      setFormData((prev) => ({ ...prev, [name]: (e.target as HTMLInputElement).checked ? 1 : 0 }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value === "" ? null : value }));
    }
  };

  const handleProvinceChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const code = e.target.value;
    setSelectedProvinceCode(code);
    setSelectedCityCode("");
    setCities([]);
    setBarangays([]);
    const name = e.target.options[e.target.selectedIndex].text;
    setFormData((prev) => ({
      ...prev,
      user_province: code ? name : null,
      user_city: null,
      user_brgy: null,
    }));
    if (!code) return;

    setLoadingCities(true);
    try {
      const data = await getCitiesInProvince(code);
      setCities(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingCities(false);
    }
  };

  const handleCityChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const code = e.target.value;
    setSelectedCityCode(code);
    setBarangays([]);
    const name = e.target.options[e.target.selectedIndex].text;
    setFormData((prev) => ({
      ...prev,
      user_city: code ? name : null,
      user_brgy: null,
    }));
    if (!code) return;

    setLoadingBarangays(true);
    try {
      const data = await getBarangaysInCity(code);
      setBarangays(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingBarangays(false);
    }
  };

  const handleBrgyChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const code = e.target.value;
    const name = e.target.options[e.target.selectedIndex].text;
    setFormData((prev) => ({ ...prev, user_brgy: code ? name : null }));
  };

  const handleAddBank = async () => {
    if (isReadOnly || !employee?.user_id || !newBankId || !newBankAcct) return;
    try {
      setSaving(true);
      const isFirst = userBanks.length === 0;
      const created = await employeeApi.createUserBank({
        user_id: employee.user_id,
        bank_id: Number(newBankId),
        account_number_hash: newBankAcct,
        is_active: isFirst ? 1 : 0,
      });
      const bMatch = bankNames.find((b) => b.id === Number(newBankId));
      setUserBanks((prev) => [...prev, { ...created, bank: bMatch }]);
      setNewBankId("");
      setNewBankAcct("");
      toast.success("Bank account added");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to add bank");
    } finally {
      setSaving(false);
    }
  };

  const handleSetBankActive = async (ub: UserBank) => {
    if (isReadOnly || !ub.id || !employee?.user_id) return;
    try {
      setSaving(true);
      const others = userBanks.filter(
        (b) => b.id !== ub.id && (b.is_active === 1 || b.is_active === true)
      );
      for (const o of others) {
        if (o.id) await employeeApi.updateUserBank(o.id, { is_active: 0 });
      }
      await employeeApi.updateUserBank(ub.id, { is_active: 1 });

      setUserBanks((prev) =>
        prev.map((b) => ({
          ...b,
          is_active: b.id === ub.id ? 1 : 0,
        }))
      );
      toast.success("Active bank updated");
    } catch {
      toast.error("Failed to update active bank");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBank = async (id: number) => {
    if (isReadOnly) return;
    try {
      setSaving(true);
      await employeeApi.deleteUserBank(id);
      setUserBanks((prev) => prev.filter((b) => b.id !== id));
      toast.success("Bank account deleted");
    } catch {
      toast.error("Failed to delete bank");
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    if (!formData.user_fname?.trim() || !formData.user_lname?.trim()) {
      toast.error("First Name and Last Name are required.");
      setActiveTab("personal");
      return;
    }
    if (!formData.user_email?.trim() || !formData.user_contact?.trim()) {
      toast.error("Email and Contact Number are required.");
      setActiveTab("contact");
      return;
    }
    if (!formData.user_position?.trim()) {
      toast.error("Position is required.");
      setActiveTab("job");
      return;
    }

    setSaving(true);
    try {
      if (employee?.user_id) {
        await employeeApi.updateEmployee(employee.user_id, formData);
        toast.success("Employee updated successfully");
      } else {
        await employeeApi.createEmployee(formData);
        toast.success("Employee created successfully");
      }
      onSaved();
      onOpenChange(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save employee");
    } finally {
      setSaving(false);
    }
  };

  const summary = useMemo(() => {
    const fullName =
      [formData.user_fname, formData.user_mname, formData.user_lname, formData.suffix_name]
        .filter(Boolean)
        .join(" ")
        .trim() || "New Employee";
    const deptName =
      departments.find((d) => Number(d.department_id) === Number(formData.user_department))
        ?.department_name || "Unassigned";
    const statusName =
      employmentStatuses.find((s) => Number(s.id) === Number(formData.employment_status_id))
        ?.status_name || "—";
    const isInactive = formData.is_deleted === 1 || formData.is_deleted === true;
    const activeBank = userBanks.find((b) => b.is_active === 1 || b.is_active === true);
    return {
      fullName,
      deptName,
      statusName,
      isInactive,
      activeBankName: activeBank?.bank?.bank_name || (activeBank ? `Bank #${activeBank.bank_id}` : "None"),
    };
  }, [formData, departments, employmentStatuses, userBanks]);

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="w-[96vw] max-w-[96vw] sm:max-w-5xl lg:max-w-6xl h-[88vh] p-0 overflow-hidden gap-0 [&>button]:hidden">
        <form onSubmit={handleSubmit} className="flex h-full min-h-0 flex-col">
          {/* Header (matching Compensation Management WageModal) */}
          <div className="shrink-0 border-b bg-white/95 px-6 py-4 backdrop-blur dark:bg-slate-950/95">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <DialogHeader className="p-0 text-left">
                  <DialogTitle className="flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-900 dark:text-slate-50">
                    <span>
                      {employee
                        ? isReadOnly
                          ? "Employee Profile"
                          : "Edit Employee Profile"
                        : "Add New Employee"}
                    </span>
                    {isReadOnly && (
                      <Badge
                        variant="outline"
                        className="border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-900/30 dark:text-amber-300 text-xs font-medium gap-1"
                      >
                        <Lock className="h-3 w-3" /> Read-Only
                      </Badge>
                    )}
                  </DialogTitle>
                </DialogHeader>

                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-slate-800 dark:text-slate-100">
                    {summary.fullName}
                  </span>
                  {employee?.user_id && (
                    <>
                      <span className="text-slate-300 dark:text-slate-700">•</span>
                      <span>
                        Employee ID:{" "}
                        <span className="font-mono font-medium text-slate-800 dark:text-slate-100">
                          #{employee.user_id}
                        </span>
                      </span>
                    </>
                  )}
                  {formData.user_position && (
                    <>
                      <span className="text-slate-300 dark:text-slate-700">•</span>
                      <span>{formData.user_position}</span>
                    </>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Badge
                    variant="secondary"
                    className={
                      summary.isInactive
                        ? "bg-red-100 text-red-700 hover:bg-red-100 dark:bg-red-900/30 dark:text-red-300"
                        : "bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-300"
                    }
                  >
                    {summary.isInactive ? "Inactive" : "Active"}
                  </Badge>

                  <Badge
                    variant="secondary"
                    className="bg-slate-100 text-slate-800 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-100"
                  >
                    Dept: {summary.deptName}
                  </Badge>

                  <Badge
                    variant="secondary"
                    className="bg-slate-100 text-slate-800 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-100"
                  >
                    Employment: {summary.statusName}
                  </Badge>

                  <Badge
                    variant="secondary"
                    className="bg-slate-100 text-slate-800 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-100"
                  >
                    Hired: {formatDisplayDate(formData.user_dateOfHire)}
                  </Badge>

                  <Badge
                    variant="secondary"
                    className="bg-slate-100 text-slate-800 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-100"
                  >
                    Banks: {userBanks.length}
                  </Badge>

                  {saving && (
                    <Badge className="bg-persian-blue-800 text-white hover:bg-persian-blue-800">
                      Saving…
                    </Badge>
                  )}
                </div>
              </div>

              <Button
                type="button"
                variant="ghost"
                className="h-9 w-9 shrink-0 rounded-lg"
                onClick={() => onOpenChange(false)}
                disabled={saving}
                title="Close"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
          </div>

          {/* Body: Left vertical nav + Right content card */}
          <div className="flex-1 overflow-y-auto bg-slate-50/60 dark:bg-slate-950">
            <div className="p-6">
              <Tabs
                value={activeTab}
                onValueChange={(v) => setActiveTab(v as TabKey)}
                className="w-full"
              >
                <div className="grid gap-6 md:grid-cols-[240px_minmax(0,1fr)] md:items-start">
                  {/* Left Navigation */}
                  <div className="self-start md:sticky md:top-6">
                    <div className="rounded-xl border bg-white p-2 shadow-sm dark:bg-slate-950">
                      <TabsList
                        className="
                          flex h-auto w-full flex-row items-center justify-start gap-2 overflow-x-auto
                          bg-transparent p-0
                          md:flex-col md:items-stretch md:justify-start md:gap-1 md:overflow-visible
                        "
                      >
                        <TabsTrigger
                          value="personal"
                          className="group w-full justify-start gap-3 rounded-lg px-3 py-2.5 text-left
                            text-slate-700 dark:text-slate-200
                            data-[state=active]:bg-persian-blue-800 data-[state=active]:text-white
                            data-[state=active]:shadow-sm"
                        >
                          <User className="h-4 w-4 shrink-0 opacity-80 group-data-[state=active]:opacity-100" />
                          <span className="hidden md:flex md:flex-col md:leading-tight">
                            <span className="text-sm font-medium">Basic Information</span>
                            <span className="text-xs font-normal text-slate-500 group-data-[state=active]:text-white/80">
                              Name, birth date, personal
                            </span>
                          </span>
                          <span className="md:hidden text-sm font-medium">Basic Info</span>
                        </TabsTrigger>

                        <TabsTrigger
                          value="contact"
                          className="group w-full justify-start gap-3 rounded-lg px-3 py-2.5 text-left
                            text-slate-700 dark:text-slate-200
                            data-[state=active]:bg-persian-blue-800 data-[state=active]:text-white
                            data-[state=active]:shadow-sm"
                        >
                          <MapPin className="h-4 w-4 shrink-0 opacity-80 group-data-[state=active]:opacity-100" />
                          <span className="hidden md:flex md:flex-col md:leading-tight">
                            <span className="text-sm font-medium">Contact & Address</span>
                            <span className="text-xs font-normal text-slate-500 group-data-[state=active]:text-white/80">
                              Email, phone, location
                            </span>
                          </span>
                          <span className="md:hidden text-sm font-medium">Contact</span>
                        </TabsTrigger>

                        <TabsTrigger
                          value="job"
                          className="group w-full justify-start gap-3 rounded-lg px-3 py-2.5 text-left
                            text-slate-700 dark:text-slate-200
                            data-[state=active]:bg-persian-blue-800 data-[state=active]:text-white
                            data-[state=active]:shadow-sm"
                        >
                          <Briefcase className="h-4 w-4 shrink-0 opacity-80 group-data-[state=active]:opacity-100" />
                          <span className="hidden md:flex md:flex-col md:leading-tight">
                            <span className="text-sm font-medium">Job & Employment</span>
                            <span className="text-xs font-normal text-slate-500 group-data-[state=active]:text-white/80">
                              Dept, position, status
                            </span>
                          </span>
                          <span className="md:hidden text-sm font-medium">Job</span>
                        </TabsTrigger>

                        <TabsTrigger
                          value="ids"
                          className="group w-full justify-start gap-3 rounded-lg px-3 py-2.5 text-left
                            text-slate-700 dark:text-slate-200
                            data-[state=active]:bg-persian-blue-800 data-[state=active]:text-white
                            data-[state=active]:shadow-sm"
                        >
                          <BadgeCheck className="h-4 w-4 shrink-0 opacity-80 group-data-[state=active]:opacity-100" />
                          <span className="hidden md:flex md:flex-col md:leading-tight">
                            <span className="text-sm font-medium">IDs & Biometrics</span>
                            <span className="text-xs font-normal text-slate-500 group-data-[state=active]:text-white/80">
                              SSS, PhilHealth, TIN, RF
                            </span>
                          </span>
                          <span className="md:hidden text-sm font-medium">IDs</span>
                        </TabsTrigger>

                        <TabsTrigger
                          value="banks"
                          className="group w-full justify-start gap-3 rounded-lg px-3 py-2.5 text-left
                            text-slate-700 dark:text-slate-200
                            data-[state=active]:bg-persian-blue-800 data-[state=active]:text-white
                            data-[state=active]:shadow-sm"
                        >
                          <PiggyBank className="h-4 w-4 shrink-0 opacity-80 group-data-[state=active]:opacity-100" />
                          <span className="hidden md:flex md:flex-col md:leading-tight">
                            <span className="text-sm font-medium">Bank Accounts</span>
                            <span className="text-xs font-normal text-slate-500 group-data-[state=active]:text-white/80">
                              Disbursement accounts
                            </span>
                          </span>
                          <span className="md:hidden text-sm font-medium">Banks</span>
                        </TabsTrigger>
                      </TabsList>
                    </div>

                    <div className="mt-4 hidden md:block rounded-xl border bg-white p-4 shadow-sm dark:bg-slate-950">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                        Quick Notes
                      </div>
                      <div className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {isReadOnly
                          ? "This employee profile is in read-only mode. Editing and bank updates are currently disabled."
                          : "Use the left menu to update employee details. Changes in Basic Info, Contact, Job, and IDs are saved together using the Save Employee button."}
                      </div>
                    </div>
                  </div>

                  {/* Right Content */}
                  <div className="min-w-0 overflow-x-hidden">
                    {/* First Tab: Basic Information */}
                    <TabsContent value="personal" className="mt-0">
                      <div className="rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-950 space-y-5">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                            <User className="h-4 w-4 text-primary" />
                            Employee Basic Information
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Legal name, nickname, birth date, and personal demographics.
                          </p>
                        </div>
                        <Separator />

                        <fieldset disabled={isReadOnly} className="space-y-4 border-none p-0 m-0">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="space-y-2">
                              <Label>First Name *</Label>
                              <Input
                                name="user_fname"
                                value={formData.user_fname || ""}
                                onChange={handleChange}
                                required
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Middle Name</Label>
                              <Input
                                name="user_mname"
                                value={formData.user_mname || ""}
                                onChange={handleChange}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Last Name *</Label>
                              <Input
                                name="user_lname"
                                value={formData.user_lname || ""}
                                onChange={handleChange}
                                required
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Suffix</Label>
                              <Input
                                name="suffix_name"
                                value={formData.suffix_name || ""}
                                onChange={handleChange}
                                placeholder="e.g. Jr., III"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Nickname</Label>
                              <Input
                                name="nickname"
                                value={formData.nickname || ""}
                                onChange={handleChange}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Birth Date</Label>
                              <Input
                                type="date"
                                name="user_bday"
                                value={formData.user_bday?.substring(0, 10) || ""}
                                onChange={handleChange}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Gender</Label>
                              <select
                                name="gender"
                                value={formData.gender || ""}
                                onChange={handleChange}
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                              >
                                <option value="">Select</option>
                                <option value="Male">Male</option>
                                <option value="Female">Female</option>
                                <option value="Other">Other</option>
                              </select>
                            </div>
                            <div className="space-y-2">
                              <Label>Civil Status</Label>
                              <select
                                name="civil_status"
                                value={formData.civil_status || ""}
                                onChange={handleChange}
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                              >
                                <option value="">Select</option>
                                <option value="Single">Single</option>
                                <option value="Married">Married</option>
                                <option value="Widowed">Widowed</option>
                                <option value="Divorced">Divorced</option>
                              </select>
                            </div>
                            <div className="space-y-2">
                              <Label>Nationality</Label>
                              <Input
                                name="nationality"
                                value={formData.nationality || ""}
                                onChange={handleChange}
                              />
                            </div>
                          </div>
                        </fieldset>
                      </div>
                    </TabsContent>

                    {/* Contact & Address Tab */}
                    <TabsContent value="contact" className="mt-0">
                      <div className="rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-950 space-y-5">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                            <MapPin className="h-4 w-4 text-primary" />
                            Contact Details & Address
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Corporate email, mobile number, residential address, and emergency contact.
                          </p>
                        </div>
                        <Separator />

                        <fieldset disabled={isReadOnly} className="space-y-4 border-none p-0 m-0">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                              <Label>Email *</Label>
                              <Input
                                type="email"
                                name="user_email"
                                value={formData.user_email || ""}
                                onChange={handleChange}
                                required
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Contact Number *</Label>
                              <Input
                                name="user_contact"
                                value={formData.user_contact || ""}
                                onChange={handleChange}
                                required
                              />
                            </div>
                            <div className="space-y-2 md:col-span-2">
                              <Label>
                                Province / District{" "}
                                {loadingProvinces && (
                                  <Loader2 className="inline h-3 w-3 animate-spin ml-2" />
                                )}
                              </Label>
                              <select
                                value={selectedProvinceCode}
                                onChange={handleProvinceChange}
                                disabled={loadingProvinces || isReadOnly}
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-50"
                              >
                                {employee && formData.user_province && (
                                  <option value="">{formData.user_province} (Current)</option>
                                )}
                                <option value="">Select Province / District</option>
                                {provinces.map((p) => (
                                  <option key={p.code} value={p.code}>
                                    {p.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-2">
                              <Label>
                                City / Municipality{" "}
                                {loadingCities && (
                                  <Loader2 className="inline h-3 w-3 animate-spin ml-2" />
                                )}
                              </Label>
                              <select
                                value={selectedCityCode}
                                onChange={handleCityChange}
                                disabled={!selectedProvinceCode || loadingCities || isReadOnly}
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-50"
                              >
                                {employee && formData.user_city && !selectedProvinceCode && (
                                  <option value="">{formData.user_city} (Current)</option>
                                )}
                                <option value="">Select City / Municipality</option>
                                {cities.map((c) => (
                                  <option key={c.code} value={c.code}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-2">
                              <Label>
                                Barangay{" "}
                                {loadingBarangays && (
                                  <Loader2 className="inline h-3 w-3 animate-spin ml-2" />
                                )}
                              </Label>
                              <select
                                onChange={handleBrgyChange}
                                disabled={!selectedCityCode || loadingBarangays || isReadOnly}
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-50"
                              >
                                {employee && formData.user_brgy && !selectedCityCode && (
                                  <option value="">{formData.user_brgy} (Current)</option>
                                )}
                                <option value="">Select Barangay</option>
                                {barangays.map((b) => (
                                  <option key={b.code} value={b.code}>
                                    {b.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-2">
                              <Label>Emergency Contact Name</Label>
                              <Input
                                name="emergency_contact_name"
                                value={formData.emergency_contact_name || ""}
                                onChange={handleChange}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Emergency Contact Number</Label>
                              <Input
                                name="emergency_contact_number"
                                value={formData.emergency_contact_number || ""}
                                onChange={handleChange}
                              />
                            </div>
                          </div>
                        </fieldset>
                      </div>
                    </TabsContent>

                    {/* Job & Employment Tab */}
                    <TabsContent value="job" className="mt-0">
                      <div className="rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-950 space-y-5">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                            <Briefcase className="h-4 w-4 text-primary" />
                            Job & Employment Details
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Assigned department, position title, hire date, and active employment status.
                          </p>
                        </div>
                        <Separator />

                        <fieldset disabled={isReadOnly} className="space-y-4 border-none p-0 m-0">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                              <Label>Department</Label>
                              <select
                                name="user_department"
                                value={formData.user_department || ""}
                                onChange={handleChange}
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                              >
                                <option value="">Select Department</option>
                                {departments.map((d) => (
                                  <option key={d.department_id} value={d.department_id}>
                                    {d.department_name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-2">
                              <Label>Position *</Label>
                              <Input
                                name="user_position"
                                value={formData.user_position || ""}
                                onChange={handleChange}
                                required
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Date of Hire</Label>
                              <Input
                                type="date"
                                name="user_dateOfHire"
                                value={formData.user_dateOfHire?.substring(0, 10) || ""}
                                onChange={handleChange}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Employment Status</Label>
                              <select
                                name="employment_status_id"
                                value={formData.employment_status_id || ""}
                                onChange={handleChange}
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                              >
                                <option value="">Select Status</option>
                                {employmentStatuses.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.status_name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="md:col-span-2 rounded-lg border border-red-200/70 bg-red-50/40 dark:border-red-900/40 dark:bg-red-950/20 p-3.5 flex items-center gap-3">
                              <Input
                                type="checkbox"
                                id="is_deleted"
                                name="is_deleted"
                                checked={formData.is_deleted === 1 || formData.is_deleted === true}
                                onChange={handleChange}
                                className="w-4 h-4 accent-red-600"
                              />
                              <div>
                                <Label
                                  htmlFor="is_deleted"
                                  className="text-red-600 dark:text-red-400 font-semibold cursor-pointer"
                                >
                                  Mark as Inactive / Deleted
                                </Label>
                                <p className="text-xs text-muted-foreground">
                                  Inactive employees are excluded from payroll runs and active attendance rosters.
                                </p>
                              </div>
                            </div>
                          </div>
                        </fieldset>
                      </div>
                    </TabsContent>

                    {/* Government IDs & Biometrics Tab */}
                    <TabsContent value="ids" className="mt-0">
                      <div className="rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-950 space-y-5">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                            <BadgeCheck className="h-4 w-4 text-primary" />
                            Government IDs & Attendance Identifiers
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Statutory contribution numbers and kiosk biometric / RFID identifiers.
                          </p>
                        </div>
                        <Separator />

                        <fieldset disabled={isReadOnly} className="space-y-4 border-none p-0 m-0">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                              <Label>SSS Number</Label>
                              <Input
                                name="user_sss"
                                value={formData.user_sss || ""}
                                onChange={handleChange}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>PhilHealth Number</Label>
                              <Input
                                name="user_philhealth"
                                value={formData.user_philhealth || ""}
                                onChange={handleChange}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Pag-IBIG Number</Label>
                              <Input
                                name="user_pagibig"
                                value={formData.user_pagibig || ""}
                                onChange={handleChange}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>TIN Number</Label>
                              <Input
                                name="user_tin"
                                value={formData.user_tin || ""}
                                onChange={handleChange}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Biometric ID</Label>
                              <Input
                                name="biometric_id"
                                value={formData.biometric_id || ""}
                                onChange={handleChange}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>RF ID</Label>
                              <Input
                                name="rf_id"
                                value={formData.rf_id || ""}
                                onChange={handleChange}
                              />
                            </div>
                          </div>
                        </fieldset>
                      </div>
                    </TabsContent>

                    {/* Bank Accounts Tab */}
                    <TabsContent value="banks" className="mt-0">
                      <div className="rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-950 space-y-5">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                            <PiggyBank className="h-4 w-4 text-primary" />
                            Payroll Bank Accounts
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Manage disbursement bank accounts. Active bank: <span className="font-medium text-foreground">{summary.activeBankName}</span>
                          </p>
                        </div>
                        <Separator />

                        {!employee?.user_id ? (
                          <div className="text-center p-8 text-muted-foreground bg-muted/40 rounded-xl border border-dashed text-sm">
                            Please save the employee first to add bank accounts.
                          </div>
                        ) : (
                          <div className="space-y-5">
                            {!isReadOnly && (
                              <div className="bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border flex flex-col md:flex-row items-end gap-3">
                                <div className="space-y-1.5 flex-1 w-full">
                                  <Label className="text-xs">Bank Name</Label>
                                  <select
                                    value={newBankId}
                                    onChange={(e) => setNewBankId(e.target.value)}
                                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                                  >
                                    <option value="">Select Bank</option>
                                    {bankNames.map((b) => (
                                      <option key={b.id} value={b.id}>
                                        {b.bank_name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="space-y-1.5 flex-1 w-full">
                                  <Label className="text-xs">Account Number</Label>
                                  <Input
                                    value={newBankAcct}
                                    onChange={(e) => setNewBankAcct(e.target.value)}
                                    placeholder="Enter account number..."
                                    className="font-mono"
                                  />
                                </div>
                                <Button
                                  type="button"
                                  onClick={handleAddBank}
                                  disabled={!newBankId || !newBankAcct || saving}
                                  className={`w-full md:w-auto gap-1.5 ${PAYROLL_PRIMARY}`}
                                >
                                  <Plus className="h-4 w-4" />
                                  Add Bank
                                </Button>
                              </div>
                            )}

                            {loadingBanks ? (
                              <div className="flex justify-center p-6">
                                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                              </div>
                            ) : userBanks.length === 0 ? (
                              <div className="text-center p-8 text-muted-foreground border rounded-xl border-dashed text-sm">
                                No bank accounts added yet.
                              </div>
                            ) : (
                              <div className="border rounded-xl divide-y overflow-hidden">
                                {userBanks.map((ub) => {
                                  const isActive = ub.is_active === 1 || ub.is_active === true;
                                  return (
                                    <div
                                      key={ub.id}
                                      className="flex items-center justify-between p-4 bg-card hover:bg-muted/20 transition-colors"
                                    >
                                      <div>
                                        <p className="font-semibold text-sm text-foreground">
                                          {ub.bank?.bank_name || `Bank ID: ${ub.bank_id}`}
                                        </p>
                                        <p className="text-xs font-mono text-muted-foreground mt-0.5">
                                          {ub.account_number_hash}
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-2.5">
                                        {isActive ? (
                                          <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-300 gap-1">
                                            <CheckCircle2 className="h-3 w-3" />
                                            Active
                                          </Badge>
                                        ) : !isReadOnly ? (
                                          <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => handleSetBankActive(ub)}
                                            disabled={saving}
                                          >
                                            Set Active
                                          </Button>
                                        ) : null}
                                        {!isReadOnly && (
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="h-8 w-8 text-destructive hover:bg-destructive/10"
                                            onClick={() => ub.id && handleDeleteBank(ub.id)}
                                            disabled={saving || isActive}
                                            title={
                                              isActive
                                                ? "Cannot delete active bank account"
                                                : "Delete bank account"
                                            }
                                          >
                                            <Trash2 className="h-4 w-4" />
                                          </Button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </TabsContent>
                  </div>
                </div>
              </Tabs>
            </div>
          </div>

          {/* Sticky Footer (matching Compensation Management WageModal) */}
          <div className="shrink-0 border-t bg-white/95 px-6 py-4 backdrop-blur dark:bg-slate-950/95">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isReadOnly
                  ? "Read-only view of employee profile."
                  : "Changes across Basic Information, Contact, Job, and IDs are saved together."}
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className={PAYROLL_OUTLINE}
                  onClick={() => onOpenChange(false)}
                  disabled={saving}
                >
                  {isReadOnly ? "Close" : "Cancel"}
                </Button>
                {!isReadOnly && (
                  <Button
                    type="submit"
                    className={`rounded-md px-6 ${PAYROLL_PRIMARY}`}
                    disabled={saving}
                  >
                    {saving ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                        Saving...
                      </>
                    ) : (
                      "Save Employee"
                    )}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
