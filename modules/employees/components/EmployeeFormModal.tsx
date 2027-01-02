"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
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
  ImagePlus,
  PenLine,
  Upload,
  Eraser,
  Eye,
  EyeOff,
  ShieldCheck,
  IdCard,
} from "lucide-react";

import type {
  Employee,
  Department,
  EmploymentStatus,
  EmployeeType,
  RoleLookup,
  BankName,
  UserBank,
} from "../types";
import { EmployeeIdTab } from "./id-card/EmployeeIdTab";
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
  companyId?: string;
}

type TabKey = "personal" | "ids" | "banks" | "id-card";

const PAYROLL_PRIMARY = "bg-persian-blue-800 hover:bg-persian-blue-700 text-white";
const PAYROLL_OUTLINE =
  "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 " +
  "dark:bg-transparent dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-900/40";

const UPLOAD_API = "/api/employees/upload";
const ASSET_PROXY = "/api/employees/asset";
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

function isUUID(str: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
}

function resolveEmployeeAssetUrl(path?: string | null): string | null {
  if (!path) return null;
  const trimmed = String(path).trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("blob:") || trimmed.startsWith("data:")) {
    return trimmed;
  }
  if (isUUID(trimmed)) {
    return `${ASSET_PROXY}/${trimmed}`;
  }
  return `${ASSET_PROXY}?path=${encodeURIComponent(trimmed)}`;
}

async function compressImageFile(file: File, preservePng = false): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  return new Promise((resolve) => {
    const img = new window.Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1024;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const outType = preservePng || file.type === "image/png" ? "image/png" : "image/jpeg";
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const ext = outType === "image/png" ? ".png" : ".jpg";
          const baseName = file.name.replace(/\.[^.]+$/, "") || "upload";
          resolve(new File([blob], `${baseName}${ext}`, { type: outType }));
        },
        outType,
        0.85
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

async function uploadToDirectus(file: File, type: "profile" | "signature"): Promise<string> {
  const compressed = await compressImageFile(file, type === "signature");
  const fd = new FormData();
  fd.append("file", compressed, compressed.name);
  const res = await fetch(`${UPLOAD_API}?type=${type}`, {
    method: "POST",
    body: fd,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.error || `Failed to upload ${type} image`);
  }
  const id = json?.data?.id;
  if (!id) throw new Error("Directus did not return a file ID");
  return String(id);
}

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
  companyId,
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

  // Bank & Optional Lookups State
  const [bankNames, setBankNames] = useState<BankName[]>([]);
  const [userBanks, setUserBanks] = useState<UserBank[]>([]);
  const [loadingBanks, setLoadingBanks] = useState(false);
  const [newBankId, setNewBankId] = useState("");
  const [newBankAcct, setNewBankAcct] = useState("");
  const [employeeTypes, setEmployeeTypes] = useState<EmployeeType[]>([]);
  const [rolesList, setRolesList] = useState<RoleLookup[]>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [genderSpecify, setGenderSpecify] = useState("");

  // Media (Profile Image & Signature) State
  const [profileFile, setProfileFile] = useState<File | null>(null);
  const [profilePreview, setProfilePreview] = useState<string | null>(null);
  const [profileLoadError, setProfileLoadError] = useState(false);
  const [profileRemoved, setProfileRemoved] = useState(false);
  const profileInputRef = useRef<HTMLInputElement | null>(null);

  const [signatureMode, setSignatureMode] = useState<"upload" | "draw">("upload");
  const [signatureFile, setSignatureFile] = useState<File | null>(null);
  const [signaturePreview, setSignaturePreview] = useState<string | null>(null);
  const [signatureLoadError, setSignatureLoadError] = useState(false);
  const [signatureRemoved, setSignatureRemoved] = useState(false);
  const [hasDrawnSignature, setHasDrawnSignature] = useState(false);
  const signatureInputRef = useRef<HTMLInputElement | null>(null);
  const signatureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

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

      // Reset media state
      setProfileFile(null);
      setProfileLoadError(false);
      setProfileRemoved(false);
      setSignatureFile(null);
      setSignatureLoadError(false);
      setSignatureRemoved(false);
      setSignatureMode("upload");
      setHasDrawnSignature(false);
      setShowPassword(false);

      if (employee) {
        const rawGender = String(employee.gender ?? "").trim();
        const isCustomGender = rawGender !== "" && rawGender !== "Male" && rawGender !== "Female";
        setGenderSpecify(isCustomGender ? rawGender : "");
        setFormData({
          ...employee,
          gender: isCustomGender ? "Other" : rawGender,
          user_password: "",
          role: employee.role || (employee.isAdmin === 1 || employee.isAdmin === true ? "ADMIN" : "USER"),
        });
        setProfilePreview(resolveEmployeeAssetUrl(employee.user_image));
        setSignaturePreview(resolveEmployeeAssetUrl(employee.signature));
      } else {
        setGenderSpecify("");
        setFormData({
          user_fname: "",
          user_lname: "",
          user_mname: "",
          suffix_name: "",
          nickname: "",
          user_bday: "",
          place_of_birth: "",
          gender: "",
          civil_status: "",
          nationality: "Filipino",
          citizenship: "Filipino",
          blood_type: "",
          religion: "",
          spouse_name: "",
          user_email: "",
          user_password: "",
          user_contact: "",
          emergency_contact_name: "",
          emergency_contact_number: "",
          user_position: "",
          user_dateOfHire: "",
          user_tags: "",
          external_id: "",
          role: "USER",
          isAdmin: 0,
          is_employee: 1,
          is_deleted: 0,
        });
        setProfilePreview(null);
        setSignaturePreview(null);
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
        employeeApi.fetchEmployeeTypes(),
        employeeApi.fetchRoles(),
      ])
        .then(([bn, ub, empTypes, roles]) => {
          if (mounted) {
            setBankNames(bn);
            setUserBanks(ub);
            setEmployeeTypes(empTypes);
            setRolesList(roles);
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

  const handleProfileFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select a valid image file (PNG, JPG, WebP).");
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      toast.error("Profile photo must be 10MB or smaller.");
      return;
    }
    setProfileFile(file);
    setProfileLoadError(false);
    setProfileRemoved(false);
    setProfilePreview(URL.createObjectURL(file));
  };

  const handleRemoveProfileImage = () => {
    setProfileFile(null);
    setProfilePreview(null);
    setProfileRemoved(true);
    if (profileInputRef.current) profileInputRef.current.value = "";
  };

  const handleSignatureFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select a valid image file for signature.");
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      toast.error("Signature image must be 10MB or smaller.");
      return;
    }
    setSignatureFile(file);
    setSignatureLoadError(false);
    setSignatureRemoved(false);
    setHasDrawnSignature(false);
    setSignaturePreview(URL.createObjectURL(file));
  };

  const handleRemoveSignature = () => {
    setSignatureFile(null);
    setSignaturePreview(null);
    setSignatureRemoved(true);
    setHasDrawnSignature(false);
    clearSignatureCanvas();
    if (signatureInputRef.current) signatureInputRef.current.value = "";
  };

  const getCanvasCoords = (
    e: React.PointerEvent<HTMLCanvasElement>,
    canvas: HTMLCanvasElement
  ) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isReadOnly) return;
    const canvas = signatureCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const { x, y } = getCanvasCoords(e, canvas);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawingRef.current = true;
    setHasDrawnSignature(true);
    setSignatureRemoved(false);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || isReadOnly) return;
    const canvas = signatureCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { x, y } = getCanvasCoords(e, canvas);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = signatureCanvasRef.current;
    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  };

  const clearSignatureCanvas = () => {
    const canvas = signatureCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnSignature(false);
  };

  const exportCanvasFile = async (): Promise<File | null> => {
    const canvas = signatureCanvasRef.current;
    if (!canvas || !hasDrawnSignature) return null;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const hasPixels = imageData.data.some((v, idx) => idx % 4 === 3 && v > 0);
    if (!hasPixels) return null;

    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error("Failed to export signature pad"));
          return;
        }
        resolve(new File([blob], "signature_pad.png", { type: "image/png" }));
      }, "image/png");
    });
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
      setActiveTab("personal");
      return;
    }
    if (!formData.user_position?.trim()) {
      toast.error("Position is required.");
      setActiveTab("personal");
      return;
    }

    const rawPassword = String(formData.user_password ?? "").trim();
    if (!employee?.user_id && !rawPassword) {
      toast.error("Password is required when registering a new user.");
      setActiveTab("personal");
      return;
    }
    if (rawPassword && rawPassword.length < 6) {
      toast.error("Password must be at least 6 characters long.");
      setActiveTab("personal");
      return;
    }

    setSaving(true);
    try {
      const payloadToSave: Partial<Employee> = { ...formData };

      // Resolve custom gender if "Other" is selected
      if (payloadToSave.gender === "Other") {
        payloadToSave.gender = genderSpecify.trim() || "Other";
      }

      // Only send password when provided (avoids wiping existing password on edit)
      if (!rawPassword) {
        delete payloadToSave.user_password;
      } else {
        payloadToSave.user_password = rawPassword;
      }

      // Coerce numeric foreign keys cleanly
      if (payloadToSave.user_department != null && String(payloadToSave.user_department) !== "") {
        payloadToSave.user_department = Number(payloadToSave.user_department);
      }
      if (
        payloadToSave.employment_status_id != null &&
        String(payloadToSave.employment_status_id) !== ""
      ) {
        payloadToSave.employment_status_id = Number(payloadToSave.employment_status_id);
      }
      if (
        payloadToSave.employee_type_id != null &&
        String(payloadToSave.employee_type_id) !== ""
      ) {
        payloadToSave.employee_type_id = Number(payloadToSave.employee_type_id);
      }
      if (payloadToSave.role_id != null && String(payloadToSave.role_id) !== "") {
        payloadToSave.role_id = Number(payloadToSave.role_id);
      }

      // 1. Handle Profile Photo upload / removal
      if (profileFile) {
        const uploadedProfileId = await uploadToDirectus(profileFile, "profile");
        payloadToSave.user_image = uploadedProfileId;
      } else if (profileRemoved) {
        payloadToSave.user_image = null;
      }

      // 2. Handle Signature upload / drawn pad / removal
      if (signatureMode === "draw" && hasDrawnSignature) {
        const padFile = await exportCanvasFile();
        if (padFile) {
          const uploadedSigId = await uploadToDirectus(padFile, "signature");
          payloadToSave.signature = uploadedSigId;
        }
      } else if (signatureFile) {
        const uploadedSigId = await uploadToDirectus(signatureFile, "signature");
        payloadToSave.signature = uploadedSigId;
      } else if (signatureRemoved) {
        payloadToSave.signature = null;
      }

      if (employee?.user_id) {
        await employeeApi.updateEmployee(employee.user_id, payloadToSave);
        toast.success("Employee updated successfully");
      } else {
        await employeeApi.createEmployee(payloadToSave);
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
                            <span className="text-sm font-medium">Employee Information</span>
                            <span className="text-xs font-normal text-slate-500 group-data-[state=active]:text-white/80">
                              Basic, contact, address, job
                            </span>
                          </span>
                          <span className="md:hidden text-sm font-medium">Information</span>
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

                        <TabsTrigger
                          value="id-card"
                          className="group w-full justify-start gap-3 rounded-lg px-3 py-2.5 text-left
                            text-slate-700 dark:text-slate-200
                            data-[state=active]:bg-persian-blue-800 data-[state=active]:text-white
                            data-[state=active]:shadow-sm"
                        >
                          <IdCard className="h-4 w-4 shrink-0 opacity-80 group-data-[state=active]:opacity-100" />
                          <span className="hidden md:flex md:flex-col md:leading-tight">
                            <span className="text-sm font-medium">Employee ID</span>
                            <span className="text-xs font-normal text-slate-500 group-data-[state=active]:text-white/80">
                              Template preview &amp; export
                            </span>
                          </span>
                          <span className="md:hidden text-sm font-medium">ID Card</span>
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
                          : "Use the left menu to update employee details. Changes in Employee Information and IDs are saved together using the Save Employee button."}
                      </div>
                    </div>
                  </div>

                  {/* Right Content */}
                  <div className="min-w-0 overflow-x-hidden">
                    {/* First Tab: Combined Employee Information (Photo & Signature + Basic + Contact & Address + Job & Employment) */}
                    <TabsContent value="personal" className="mt-0 space-y-5">
                      {/* Profile Photo & Signature Section */}
                      <div className="rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-950 space-y-5">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                            <ImagePlus className="h-4 w-4 text-primary" />
                            Profile Photo & Signature
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Uploaded to Directus (<code className="font-mono text-[11px]">profile_images</code> &{" "}
                            <code className="font-mono text-[11px]">employee_signatures</code>) on save. Max 10MB.
                          </p>
                        </div>
                        <Separator />

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                          {/* Profile Photo Upload */}
                          <div className="space-y-3">
                            <Label className="text-sm font-semibold">Profile Photo</Label>
                            <div className="flex items-center gap-4 rounded-xl border border-dashed bg-slate-50/70 dark:bg-slate-900/40 p-4">
                              <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-full border bg-white dark:bg-slate-900 flex items-center justify-center">
                                {profilePreview && !profileLoadError ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={profilePreview}
                                    alt={summary.fullName}
                                    onError={() => setProfileLoadError(true)}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <User className="h-10 w-10 text-slate-300 dark:text-slate-600" />
                                )}
                              </div>

                              <div className="min-w-0 flex-1 space-y-2">
                                <p className="text-xs text-muted-foreground leading-snug">
                                  JPG, PNG, or WebP. Automatically resized to 1024px max before upload.
                                </p>
                                {!isReadOnly && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <input
                                      ref={profileInputRef}
                                      type="file"
                                      accept="image/*"
                                      onChange={handleProfileFileSelect}
                                      className="hidden"
                                    />
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="h-8 text-xs gap-1.5"
                                      onClick={() => profileInputRef.current?.click()}
                                      disabled={saving}
                                    >
                                      <Upload className="h-3.5 w-3.5" />
                                      {profilePreview ? "Change Photo" : "Upload Photo"}
                                    </Button>
                                    {profilePreview && (
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 gap-1"
                                        onClick={handleRemoveProfileImage}
                                        disabled={saving}
                                      >
                                        <X className="h-3.5 w-3.5" />
                                        Remove
                                      </Button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Signature Upload / Draw Pad */}
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <Label className="text-sm font-semibold">Employee Signature</Label>
                              {!isReadOnly && (
                                <div className="inline-flex rounded-lg border bg-muted/40 p-0.5">
                                  <button
                                    type="button"
                                    onClick={() => setSignatureMode("upload")}
                                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                                      signatureMode === "upload"
                                        ? "bg-background text-foreground shadow-xs"
                                        : "text-muted-foreground hover:text-foreground"
                                    }`}
                                  >
                                    <Upload className="h-3 w-3" /> Upload
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSignatureMode("draw")}
                                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                                      signatureMode === "draw"
                                        ? "bg-background text-foreground shadow-xs"
                                        : "text-muted-foreground hover:text-foreground"
                                    }`}
                                  >
                                    <PenLine className="h-3 w-3" /> Draw Pad
                                  </button>
                                </div>
                              )}
                            </div>

                            {signatureMode === "draw" && !isReadOnly ? (
                              <div className="space-y-2 rounded-xl border border-dashed bg-white dark:bg-slate-900 p-3">
                                <canvas
                                  ref={signatureCanvasRef}
                                  width={480}
                                  height={140}
                                  onPointerDown={handleCanvasPointerDown}
                                  onPointerMove={handleCanvasPointerMove}
                                  onPointerUp={handleCanvasPointerUp}
                                  onPointerLeave={handleCanvasPointerUp}
                                  className="w-full h-[110px] rounded-lg border bg-white cursor-crosshair touch-none"
                                />
                                <div className="flex items-center justify-between text-xs text-muted-foreground">
                                  <span>
                                    {hasDrawnSignature
                                      ? "Signature ready — click Save Employee to upload."
                                      : "Draw signature above using mouse or touch."}
                                  </span>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2 text-xs gap-1"
                                    onClick={clearSignatureCanvas}
                                    disabled={!hasDrawnSignature}
                                  >
                                    <Eraser className="h-3.5 w-3.5" />
                                    Clear
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center gap-4 rounded-xl border border-dashed bg-slate-50/70 dark:bg-slate-900/40 p-4">
                                <div className="relative h-24 w-40 shrink-0 overflow-hidden rounded-lg border bg-white flex items-center justify-center p-2">
                                  {signaturePreview && !signatureLoadError ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={signaturePreview}
                                      alt="Employee Signature"
                                      onError={() => setSignatureLoadError(true)}
                                      className="max-h-full max-w-full object-contain"
                                    />
                                  ) : (
                                    <span className="text-xs text-slate-400 text-center">
                                      {signatureLoadError ? "Image unavailable" : "No signature"}
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0 flex-1 space-y-2">
                                  <p className="text-xs text-muted-foreground leading-snug">
                                    Transparent PNG recommended, or switch to Draw Pad.
                                  </p>
                                  {!isReadOnly && (
                                    <div className="flex flex-wrap items-center gap-2">
                                      <input
                                        ref={signatureInputRef}
                                        type="file"
                                        accept="image/*"
                                        onChange={handleSignatureFileSelect}
                                        className="hidden"
                                      />
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-8 text-xs gap-1.5"
                                        onClick={() => signatureInputRef.current?.click()}
                                        disabled={saving}
                                      >
                                        <Upload className="h-3.5 w-3.5" />
                                        {signaturePreview ? "Change" : "Upload"}
                                      </Button>
                                      {signaturePreview && (
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="sm"
                                          className="h-8 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 gap-1"
                                          onClick={handleRemoveSignature}
                                          disabled={saving}
                                        >
                                          <X className="h-3.5 w-3.5" />
                                          Remove
                                        </Button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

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
                              <Label>Place of Birth</Label>
                              <Input
                                name="place_of_birth"
                                value={formData.place_of_birth || ""}
                                onChange={handleChange}
                                placeholder="City / Province"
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
                            {formData.gender === "Other" && (
                              <div className="space-y-2">
                                <Label>Specify Gender</Label>
                                <Input
                                  value={genderSpecify}
                                  onChange={(e) => setGenderSpecify(e.target.value)}
                                  placeholder="Please specify"
                                />
                              </div>
                            )}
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
                                <option value="Separated">Separated</option>
                              </select>
                            </div>
                            <div className="space-y-2">
                              <Label>Nationality</Label>
                              <Input
                                name="nationality"
                                value={formData.nationality || ""}
                                onChange={handleChange}
                                placeholder="e.g. Filipino"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Citizenship</Label>
                              <Input
                                name="citizenship"
                                value={formData.citizenship || ""}
                                onChange={handleChange}
                                placeholder="e.g. Filipino"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Blood Type</Label>
                              <select
                                name="blood_type"
                                value={formData.blood_type || ""}
                                onChange={handleChange}
                                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                              >
                                <option value="">Select</option>
                                <option value="A+">A+</option>
                                <option value="A-">A-</option>
                                <option value="B+">B+</option>
                                <option value="B-">B-</option>
                                <option value="AB+">AB+</option>
                                <option value="AB-">AB-</option>
                                <option value="O+">O+</option>
                                <option value="O-">O-</option>
                              </select>
                            </div>
                            <div className="space-y-2">
                              <Label>Religion</Label>
                              <Input
                                name="religion"
                                value={formData.religion || ""}
                                onChange={handleChange}
                                placeholder="e.g. Roman Catholic"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Spouse Name</Label>
                              <Input
                                name="spouse_name"
                                value={formData.spouse_name || ""}
                                onChange={handleChange}
                                placeholder="If applicable"
                              />
                            </div>
                          </div>
                        </fieldset>
                      </div>

                      {/* Contact Details & Address Section */}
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

                      {/* Job & Employment Details Section */}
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
                            {employeeTypes.length > 0 && (
                              <div className="space-y-2">
                                <Label>Employee Type</Label>
                                <select
                                  name="employee_type_id"
                                  value={formData.employee_type_id || ""}
                                  onChange={handleChange}
                                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                                >
                                  <option value="">Select Employee Type</option>
                                  {employeeTypes.map((et) => (
                                    <option key={et.id} value={et.id}>
                                      {et.type_name || et.name || `Type #${et.id}`}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                            <div className="space-y-2">
                              <Label>Tags</Label>
                              <Input
                                name="user_tags"
                                value={formData.user_tags || ""}
                                onChange={handleChange}
                                placeholder="Optional tags"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>External ID</Label>
                              <Input
                                name="external_id"
                                value={formData.external_id || ""}
                                onChange={handleChange}
                                placeholder="Optional external employee ID"
                              />
                            </div>
                          </div>

                          <Separator className="my-2" />

                          {/* Account Credentials & Access */}
                          <div className="space-y-4">
                            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-50">
                              <ShieldCheck className="h-4 w-4 text-primary" />
                              Account Credentials &amp; System Access
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div className="space-y-2">
                                <Label>
                                  Password {!employee?.user_id ? "*" : "(Leave blank to keep current)"}
                                </Label>
                                <div className="relative">
                                  <Input
                                    type={showPassword ? "text" : "password"}
                                    name="user_password"
                                    value={formData.user_password || ""}
                                    onChange={handleChange}
                                    required={!employee?.user_id}
                                    placeholder={
                                      employee?.user_id
                                        ? "Enter new password to change"
                                        : "Minimum 6 characters"
                                    }
                                    className="pr-10"
                                  />
                                  <button
                                    type="button"
                                    tabIndex={-1}
                                    onClick={() => setShowPassword((prev) => !prev)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                    title={showPassword ? "Hide password" : "Show password"}
                                  >
                                    {showPassword ? (
                                      <EyeOff className="h-4 w-4" />
                                    ) : (
                                      <Eye className="h-4 w-4" />
                                    )}
                                  </button>
                                </div>
                              </div>

                              <div className="space-y-2">
                                <Label>Role (Basic)</Label>
                                <select
                                  name="role"
                                  value={formData.role || "USER"}
                                  onChange={(e) => {
                                    const nextRole = e.target.value;
                                    setFormData((prev) => ({
                                      ...prev,
                                      role: nextRole,
                                      isAdmin: nextRole === "ADMIN" ? 1 : 0,
                                    }));
                                  }}
                                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                                >
                                  <option value="USER">USER</option>
                                  <option value="ADMIN">ADMIN</option>
                                </select>
                              </div>

                              {rolesList.length > 0 && (
                                <div className="space-y-2">
                                  <Label>Role (Advanced)</Label>
                                  <select
                                    name="role_id"
                                    value={formData.role_id || ""}
                                    onChange={handleChange}
                                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                                  >
                                    <option value="">Select Role</option>
                                    {rolesList.map((r) => (
                                      <option key={r.id} value={r.id}>
                                        {r.role_name || r.name || `Role #${r.id}`}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div className="rounded-lg border bg-slate-50/70 dark:bg-slate-900/40 p-3.5 flex items-center gap-3">
                                <Input
                                  type="checkbox"
                                  id="is_employee"
                                  name="is_employee"
                                  checked={
                                    formData.is_employee === 1 || formData.is_employee === true
                                  }
                                  onChange={handleChange}
                                  className="w-4 h-4 accent-primary"
                                />
                                <div>
                                  <Label
                                    htmlFor="is_employee"
                                    className="font-semibold cursor-pointer"
                                  >
                                    Employee Account
                                  </Label>
                                  <p className="text-xs text-muted-foreground">
                                    Include this user in employee rosters and payroll runs.
                                  </p>
                                </div>
                              </div>

                              <div className="rounded-lg border bg-slate-50/70 dark:bg-slate-900/40 p-3.5 flex items-center gap-3">
                                <Input
                                  type="checkbox"
                                  id="isAdmin"
                                  name="isAdmin"
                                  checked={formData.isAdmin === 1 || formData.isAdmin === true}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setFormData((prev) => ({
                                      ...prev,
                                      isAdmin: checked ? 1 : 0,
                                      role: checked ? "ADMIN" : "USER",
                                    }));
                                  }}
                                  className="w-4 h-4 accent-primary"
                                />
                                <div>
                                  <Label
                                    htmlFor="isAdmin"
                                    className="font-semibold cursor-pointer"
                                  >
                                    System Administrator
                                  </Label>
                                  <p className="text-xs text-muted-foreground">
                                    Grants administrative privileges for this business unit.
                                  </p>
                                </div>
                              </div>
                            </div>

                            <div className="rounded-lg border border-red-200/70 bg-red-50/40 dark:border-red-900/40 dark:bg-red-950/20 p-3.5 flex items-center gap-3">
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

                    {/* Employee ID Card Tab (HRM Template Renderer & Export) */}
                    <TabsContent value="id-card" className="mt-0">
                      {!employee?.user_id ? (
                        <div className="rounded-xl border bg-white p-8 shadow-sm dark:bg-slate-950 text-center text-sm text-muted-foreground">
                          Please save the employee first to generate and export their Employee ID card.
                        </div>
                      ) : (
                        <EmployeeIdTab employee={employee} companyId={companyId} />
                      )}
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
                  : "Changes across Employee Information and IDs are saved together."}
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
