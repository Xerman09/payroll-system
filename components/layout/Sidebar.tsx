// app/components/Sidebar.jsx
"use client";

import React, { useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useSidebar } from "@/providers/SidebarProvider";
import {
  Menu,
  ChevronLeft,
  Home,
  Calculator,
  Calendar,
  HandCoins,
  Calendars,
  PiggyBank,
  PhilippinePeso,
  Folders,
  Anchor,
  ChevronDown,
  ChevronRight,
  Settings,
  User,
  Truck,
  Users,
  Building2,
  ClipboardCheck,
  CheckCircle2,
  FileText,
  FileSearch,
  Landmark,
  Layers,
  LayoutDashboard,
  GraduationCap,
  Clock,
  Send,
} from "lucide-react";
import { getLoggedUser } from "@/lib/auth";

import {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";

function Sidebar() {
  const { collapsed, setCollapsed, toggle, mobileOpen, setMobileOpen, autoCollapse } = useSidebar();
  const pathname = usePathname();
  const [openDropdowns, setOpenDropdowns] = React.useState<string[]>([]);

  const [userId, setUserId] = React.useState<string | number>("me");
  const [isCheckerVisible, setIsCheckerVisible] = React.useState(false);
  const [isApprovalsVisible, setIsApprovalsVisible] = React.useState(false);
  const [isHR, setIsHR] = React.useState(true);
  const [isGovernment, setIsGovernment] = React.useState(false);
  const [isUnifiedMode, setIsUnifiedMode] = React.useState(false);

  React.useEffect(() => {
    if (typeof document !== "undefined") {
      const unified = document.cookie
        .split(";")
        .some((c) => c.trim() === "unified_mode=1");
      setIsUnifiedMode(unified);
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    async function checkIndustry() {
      try {
        const res = await fetch(
          "/api/departments?path=" +
            encodeURIComponent("/items/general_setting?filter[setting_key][_eq]=payroll_industry")
        );
        if (!res.ok) return;
        const json = await res.json();
        const rows = json?.data || [];
        if (active && rows.length > 0 && rows[0]?.setting_value) {
          const val = String(rows[0].setting_value).trim().toLowerCase();
          setIsGovernment(val === "government" || val === "lgu");
        }
      } catch (err) {
        console.error("Failed to check payroll industry for sidebar", err);
      }
    }
    checkIndustry();
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    const user = getLoggedUser() as any;
    if (user?.user_id) {
      setUserId(user.user_id);
      
      if (user.isHR !== undefined) {
        setIsHR(user.isHR);
        setIsCheckerVisible(user.isChecker);
        setIsApprovalsVisible(user.isApprover);
      } else {
        // Fallback for old tokens
        fetch("/api/payroll-settings")
          .then(res => res.json())
          .then(json => {
            const settings = Array.isArray(json.data) ? json.data[0] : json.data;
            if (settings) {
               setIsCheckerVisible(Number(settings.checker_id) === Number(user.user_id));
               setIsApprovalsVisible(Number(settings.approver_id) === Number(user.user_id));
            }
          })
          .catch(err => console.error("Failed to load payroll settings for sidebar", err));
      }
    }
  }, []);

  const menuItems = useMemo(() => {
    if (isUnifiedMode) {
      return [
        {
          panel: "Overview",
          items: [
            {
              title: "Dashboard",
              href: `/unified/dashboard/${userId}`,
              icon: <LayoutDashboard size={18} />,
            },
            {
              title: "Unified Hub",
              href: "/unified",
              icon: <Home size={18} />,
            },
          ],
        },
        {
          panel: "Organization",
          items: [
            {
              title: "User Management",
              href: `/unified/users/${userId}`,
              icon: <Users size={18} />,
            },
            {
              title: "Department Management",
              href: `/unified/departments/${userId}`,
              icon: <Building2 size={18} />,
            },
            {
              title: "Compensation Management",
              href: `/unified/compensation/${userId}`,
              icon: <PhilippinePeso size={18} />,
            },
            {
              title: "Minimum Wage Update",
              href: `/unified/minimum-wage-update/${userId}`,
              icon: <PhilippinePeso size={18} />,
            },
            {
              title: "Salary Grade Registration",
              href: `/unified/salary-grade-registration/${userId}`,
              icon: <GraduationCap size={18} />,
            },
            {
              title: "Benefits Management",
              href: `/unified/benefits/${userId}`,
              icon: <HandCoins size={18} />,
            },
            {
              title: "COOP",
              href: `/unified/coop/${userId}`,
              icon: <PiggyBank size={18} />,
            },
          ],
        },
        {
          panel: "Payroll",
          items: [
            {
              title: "Payroll Run",
              href: `/unified/payroll-run/${userId}`,
              icon: <Calculator size={18} />,
            },
            {
              title: "Payroll Run V2",
              href: `/unified/payroll-run-v2/${userId}`,
              icon: <Calculator size={18} />,
            },
            {
              title: "Payroll Checking",
              href: `/unified/payroll-checking/${userId}`,
              icon: <FileSearch size={18} />,
            },
            {
              title: "Payslip Dispatch",
              href: `/unified/payslip-dispatch/${userId}`,
              icon: <Send size={18} />,
            },
            {
              title: "Payroll Records",
              href: `/unified/payroll-records/${userId}`,
              icon: <Folders size={18} />,
            },
          ],
        },
        {
          panel: "Approvals",
          items: [
            {
              title: "Attendance Approval",
              href: `/unified/attendance-approval/${userId}`,
              icon: <ClipboardCheck size={18} />,
            },
            {
              title: "Edit Attendance",
              href: `/unified/edit-attendance/${userId}`,
              icon: <Clock size={18} />,
            },
            {
              title: "Change Request Approval",
              href: `/unified/change-requests/${userId}`,
              icon: <FileSearch size={18} />,
            },
            {
              title: "Overtime Approval",
              href: `/unified/overtime-approval/${userId}`,
              icon: <Clock size={18} />,
            },
            {
              title: "Leave Approval",
              href: `/unified/leave-approval/${userId}`,
              icon: <Calendar size={18} />,
            },
            {
              title: "Undertime Approval",
              href: `/unified/undertime-approval/${userId}`,
              icon: <CheckCircle2 size={18} />,
            },
          ],
        },
        {
          panel: "Reports",
          items: [
            {
              title: "Unified Reports",
              href: "#",
              icon: <Layers size={18} />,
              subItems: [
                {
                  title: "Payroll Status",
                  href: `/unified/payroll-status/${userId}`,
                },
                {
                  title: "Payroll Report",
                  href: `/unified/payroll-report/${userId}`,
                },
                {
                  title: "Overtime Report",
                  href: `/unified/overtime-report/${userId}`,
                },
                {
                  title: "Undertime Report",
                  href: `/unified/undertime-report/${userId}`,
                },
                {
                  title: "Employee Cutoff Summary",
                  href: `/unified/employee-cutoff/${userId}`,
                },
                {
                  title: "13th Month Pay",
                  href: `/unified/thirteenth-month/${userId}`,
                },
                {
                  title: "Benefit Logs",
                  href: `/unified/benefits-logs/${userId}`,
                },
                {
                  title: "Leave Report",
                  href: `/unified/leave-report/${userId}`,
                },
                {
                  title: "Employee Salaries",
                  href: `/unified/employee-salary/${userId}`,
                },
              ],
            },
          ],
        },
        {
          panel: "System",
          items: [
            {
              title: "Settings",
              href: `/unified/settings/${userId}`,
              icon: <Settings size={18} />,
            },
          ],
        },
      ];
    }

    const fullMenu = [
      {
        panel: "Overview",
        items: [
          { title: "Dashboard", href: `/dashboard/${userId}`, icon: <Home size={18} /> },
        ],
      },
      {
        panel: "Organization",
        items: [
          {
            title: "Employee Management",
            href: `/employees/${userId}`,
            icon: <Users size={18} />,
          },
          {
            title: "Department Management",
            href: `/departments/${userId}`,
            icon: <Building2 size={18} />,
          },
        ],
      },
      {
        panel: "Compensation & Benefits",
        items: [
          {
            title: "Compensation Management",
            href: `/wage/${userId}`,
            icon: <PhilippinePeso size={18} />,
          },
          {
            title: "Minimum Wage Update",
            href: `/minimum-wage-update/${userId}`,
            icon: <PhilippinePeso size={18} />,
          },
          {
            title: "Salary Grade Registration",
            href: `/salary-grade-registration/${userId}`,
            icon: <GraduationCap size={18} />,
          },
          {
            title: "Benefits Management",
            href: `/benefit-settings/${userId}`,
            icon: <HandCoins size={18} />,
          },
          {
            title: "COOP",
            href: `/coop/${userId}`,
            icon: <PiggyBank size={18} />,
          },
          {
            title: "Logistics Compensation",
            href: "#",
            icon: <Anchor size={18} />,
            subItems: [
              {
                title: "Compensation Settings",
                href: `/logistics-compensation/settings/${userId}`,
              },
              {
                title: "Wage Matrix",
                href: `/logistics-compensation/wage-matrix/${userId}`,
              },
            ],
          },
        ],
      },
      {
        panel: "Payroll Processing",
        items: [
          {
            title: "Attendance Approval",
            href: `/attendance-approval/${userId}`,
            icon: <ClipboardCheck size={18} />,
          },
          {
            title: "Edit Attendance",
            href: `/edit-attendance/${userId}`,
            icon: <Clock size={18} />,
          },
          {
            title: "Request Approvals",
            href: "#",
            icon: <CheckCircle2 size={18} />,
            subItems: [
              {
                title: "Overtime Approval",
                href: `/overtime-approval/${userId}`,
              },
              {
                title: "Leave Approval",
                href: `/leave-approval/${userId}`,
              },
              {
                title: "Undertime Approval",
                href: `/undertime-approval/${userId}`,
              },
            ],
          },
          ...(isCheckerVisible ? [{
            title: "Payroll Checking",
            href: `/payroll-checking/${userId}`,
            icon: <FileSearch size={18} />,
          }] : []),
          ...(isApprovalsVisible ? [{
            title: "Payroll Approvals",
            href: `/payroll-approvals/${userId}`,
            icon: <CheckCircle2 size={18} />,
          }] : []),
          ...(isGovernment
            ? [{
                title: "LGU Payroll Run",
                href: `/lgu-payroll-run/${userId}`,
                icon: <Landmark size={18} />,
              }]
            : [{
                title: "Payroll Run",
                href: `/payroll-run/${userId}`,
                icon: <Calculator size={18} />,
              }]
          ),
          {
            title: "Logistics Payroll Run",
            href: `/logistics-payroll-run/${userId}`,
            icon: <Truck size={18} />,
          },
          {
            title: "13th Month Pay",
            href: "#",
            icon: <HandCoins size={18} />,
            subItems: [
              {
                title: "Days-Worked Basis",
                href: `/thirteenth-month/${userId}`,
              },
              {
                title: "Basic Salary Basis (DOLE)",
                href: `/thirteenth-month-basic/${userId}`,
              },
            ],
          },
        ],
      },
      {
        panel: "Reports & Records",
        items: [
          {
            title: "Payroll Records",
            href: `/payroll-records/${userId}`,
            icon: <Folders size={18} />,
          },
          {
            title: "Reports",
            href: "#",
            icon: <FileText size={18} />,
            subItems: [
              {
                title: "Payroll Report",
                href: `/reports/payroll/${userId}`,
              },
              {
                title: "Leave Report",
                href: `/reports/leave/${userId}`,
              },
              {
                title: "Undertime Report",
                href: `/reports/undertime/${userId}`,
              },
              {
                title: "Overtime Report",
                href: `/reports/overtime/${userId}`,
              },
              {
                title: "On-Hold Payroll",
                href: `/reports/on-hold-payroll/${userId}`,
              },
              {
                title: "Payslip Dispatch",
                href: `/reports/payslip-dispatch/${userId}`,
              }
            ]
          },
        ],
      },
      {
        panel: "Configuration",
        items: [
          {
            title: "Cutoff Settings",
            href: `/cutoff-settings/${userId}`,
            icon: <Calendars size={18} />,
          },
          {
            title: "Overtime & Rate Settings",
            href: `/overtime-settings/${userId}`,
            icon: <Clock size={18} />,
          },
          {
            title: "Holiday Calendar",
            href: `/calendar-management/${userId}`,
            icon: <Calendar size={18} />,
          },
        ],
      },
    ];

    if (!isHR) {
      return [
        {
          panel: "Processing",
          items: [
            ...(isCheckerVisible ? [{
              title: "Payroll Checking",
              href: `/payroll-checking/${userId}`,
              icon: <FileSearch size={18} />,
            }] : []),
            ...(isApprovalsVisible ? [{
              title: "Payroll Approvals",
              href: `/payroll-approvals/${userId}`,
              icon: <CheckCircle2 size={18} />,
            }] : []),
          ]
        }
      ];
    }

    return fullMenu;
  }, [userId, isApprovalsVisible, isHR, isCheckerVisible, isGovernment, isUnifiedMode]);

  const toggleDropdown = (title: string) => {
    setOpenDropdowns((prev) =>
      prev.includes(title) ? [] : [title]
    );
  };

  React.useEffect(() => {
    const handleResize = () => {
      if (typeof window !== 'undefined' && window.innerHeight < 750) {
        setCollapsed(true);
      }
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [setCollapsed]);

  // Auto-expand parent if sub-item is active
  React.useEffect(() => {
    const activeParents: string[] = [];
    menuItems.forEach(panel => {
      panel.items.forEach(item => {
        if (item.subItems?.some(sub => pathname === sub.href)) {
          activeParents.push(item.title);
        }
      });
    });

    if (activeParents.length > 0) {
      setOpenDropdowns(prev => {
        const next = [...prev];
        activeParents.forEach(p => {
          if (!next.includes(p)) next.push(p);
        });
        return next;
      });
    }
  }, [pathname, menuItems]);

  // Auto-collapse on navigation if enabled
  React.useEffect(() => {
    if (autoCollapse) {
      setCollapsed(true);
      if (mobileOpen) setMobileOpen(false);
    }
  }, [pathname, autoCollapse, setCollapsed, mobileOpen, setMobileOpen]);


  return (
    <TooltipProvider disableHoverableContent>
      <AnimatePresence>
        {(typeof window !== "undefined" ? window.innerWidth >= 768 : true) ||
          mobileOpen ? (
          <motion.aside
            initial={mobileOpen ? { x: "-100%" } : { width: collapsed ? 80 : 250 }}
            animate={mobileOpen ? { x: 0 } : { width: collapsed ? 80 : 250 }}
            exit={{ x: "-100%" }}
            transition={{ type: "spring", damping: 25, stiffness: 200 }}
            className={cn(
              "fixed top-0 left-0 h-screen flex flex-col z-50 shadow-xl",
              "bg-gray-100 dark:bg-gray-900 border-r border-gray-300 dark:border-gray-700",
              collapsed && "bg-gray-200 dark:bg-gray-800",
              mobileOpen ? "w-full md:w-[250px]" : "hidden md:flex",
              "overflow-hidden"
            )}
            style={{
              contain: "layout paint",
              backfaceVisibility: "hidden",
            }}
          >
            {/* Header */}
            <div className="flex items-center justify-between h-[65px] px-4 border-b border-gray-300 dark:border-gray-700">
              <div
                className={cn(
                  "flex items-center gap-2.5 font-bold text-lg transition-opacity duration-150 ease-out",
                  collapsed ? "opacity-0" : "opacity-100"
                )}
                style={{ willChange: "opacity" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/payroll-logo.png"
                  alt="VOS PAYROLL Logo"
                  className="h-8 w-8 shrink-0 object-contain"
                />
                <span>VOS PAYROLL</span>
              </div>
            </div>

            {/* Collapse Button */}
            <button
              onClick={() => {
                if (mobileOpen) {
                  setMobileOpen(false);
                } else {
                  toggle();
                }
              }}
              className="absolute top-4 right-4 w-10 h-10 rounded-full flex items-center justify-center bg-gray-300 dark:bg-gray-700 hover:bg-gray-400 dark:hover:bg-gray-600 text-black dark:text-white shadow-lg transition-transform"
              style={{ willChange: "transform" }}
            >
              {mobileOpen ? (
                <ChevronLeft size={22} />
              ) : collapsed ? (
                <Menu size={22} />
              ) : (
                <ChevronLeft size={22} />
              )}
            </button>

            {/* Navigation */}
            <div className="flex flex-col flex-1 mt-6 px-2 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
              {menuItems.map((panel, pIdx) => (
                <div key={pIdx} className="mb-2">
                  {/* Panel Title */}
                  {!collapsed && (
                    <div className="px-3 mb-1 text-xs text-gray-500 uppercase font-medium">
                      {panel.panel}
                    </div>
                  )}

                  {/* Items */}
                  {panel.items.map((item, idx) => {
                    const hasSubItems = item.subItems && item.subItems.length > 0;
                    const isOpen = openDropdowns.includes(item.title);
                    const isActive = pathname === item.href || (hasSubItems && item.subItems.some(sub => pathname === sub.href));

                    return (
                      <div key={idx}>
                        <Tooltip delayDuration={0}>
                          <TooltipTrigger asChild>
                            {hasSubItems ? (
                              <button
                                onClick={() => {
                                  if (collapsed) {
                                    toggle();
                                    if (!isOpen) toggleDropdown(item.title);
                                  } else {
                                    toggleDropdown(item.title);
                                  }
                                }}
                                className={cn(
                                  "w-full flex items-center gap-2 py-2 px-3 text-sm rounded-xl transition-all duration-200 ease-out mt-0.5",
                                  "text-gray-800 dark:text-gray-200 hover:bg-gray-300 dark:hover:bg-gray-700 hover:shadow-md",
                                  collapsed ? "justify-center" : "justify-start",
                                  isActive && "bg-primary/10 text-primary dark:bg-primary/10 dark:text-primary"
                                )}
                              >
                                {item.icon}
                                {!collapsed && (
                                  <>
                                    <span className="flex-1 text-left">{item.title}</span>
                                    {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                  </>
                                )}
                              </button>
                            ) : (
                              <Link
                                href={item.href}
                                className={cn(
                                  "flex items-center gap-2 py-2 px-3 text-sm rounded-xl transition-all duration-200 ease-out mt-0.5",
                                  "text-gray-800 dark:text-gray-200 hover:bg-gray-300 dark:hover:bg-gray-700 hover:shadow-md",
                                  collapsed ? "justify-center" : "justify-start",
                                  pathname === item.href &&
                                  "bg-primary text-primary-foreground hover:bg-primary/90"
                                )}
                              >
                                {item.icon}
                                {!collapsed && <span>{item.title}</span>}
                              </Link>
                            )}
                          </TooltipTrigger>

                          <TooltipContent
                            side="right"
                            className={cn(!collapsed ? "hidden" : "")}
                          >
                            {item.title}
                          </TooltipContent>
                        </Tooltip>

                        {/* Sub Items */}
                        <AnimatePresence>
                          {hasSubItems && isOpen && !collapsed && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.2, ease: "easeInOut" }}
                              className="overflow-hidden"
                            >
                              <div className="mt-1 ml-9 flex flex-col gap-1 border-l-2 border-gray-300 dark:border-gray-700 pl-4 py-1">
                                {item.subItems.map((sub, sIdx) => (
                                  <Link
                                    key={sIdx}
                                    href={sub.href}
                                    className={cn(
                                      "py-1.5 px-2 text-sm rounded-lg transition-colors block",
                                      "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-200 dark:hover:bg-gray-800",
                                      pathname === sub.href && "text-primary dark:text-primary font-medium"
                                    )}
                                  >
                                    {sub.title}
                                  </Link>
                                ))}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Footer Quick Access */}
            <div className="mt-auto p-3 border-t border-gray-300 dark:border-gray-700 flex flex-col gap-1 bg-gray-100 dark:bg-gray-900 z-10 w-full shrink-0">
              <Tooltip delayDuration={0}>
                <TooltipTrigger asChild>
                  <Link
                    href={`/profile/${userId}`}
                    className={cn(
                      "flex items-center gap-2 py-2 px-3 rounded-xl transition-all duration-200 ease-out",
                      "text-gray-800 dark:text-gray-200 hover:bg-gray-300 dark:hover:bg-gray-700 hover:shadow-md",
                      collapsed ? "justify-center" : "justify-start",
                      pathname === `/profile/${userId}` && "bg-primary text-primary-foreground hover:bg-primary/90"
                    )}
                  >
                    <User size={18} />
                    {!collapsed && <span className="font-medium text-sm">My Profile</span>}
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="right" className={cn(!collapsed ? "hidden" : "")}>
                  My Profile
                </TooltipContent>
              </Tooltip>

              <Tooltip delayDuration={0}>
                <TooltipTrigger asChild>
                  <Link
                    href={`/settings/${userId}`}
                    className={cn(
                      "flex items-center gap-2 py-2 px-3 rounded-xl transition-all duration-200 ease-out",
                      "text-gray-800 dark:text-gray-200 hover:bg-gray-300 dark:hover:bg-gray-700 hover:shadow-md",
                      collapsed ? "justify-center" : "justify-start",
                      pathname === `/settings/${userId}` && "bg-primary text-primary-foreground hover:bg-primary/90"
                    )}
                  >
                    <Settings size={18} />
                    {!collapsed && <span className="font-medium text-sm">System Settings</span>}
                  </Link>
                </TooltipTrigger>
                <TooltipContent side="right" className={cn(!collapsed ? "hidden" : "")}>
                  System Settings
                </TooltipContent>
              </Tooltip>
            </div>
          </motion.aside>
        ) : null}
      </AnimatePresence>
    </TooltipProvider>
  );
}

export default React.memo(Sidebar);
