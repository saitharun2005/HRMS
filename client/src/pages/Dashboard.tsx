import { useAuth } from "@/_core/hooks/useAuth";
import { useLocation } from "wouter";
import { useEffect, useState, useMemo, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2, LogOut, Menu, X, Clock, Calendar, Shield, Users, BarChart2, FileText, Database, MapPin, CheckCircle, AlertTriangle, XCircle, ThumbsUp, ThumbsDown } from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  LineChart,
  Line,
  ResponsiveContainer,
} from "recharts";

export default function Dashboard() {
  const { user, logout, loading } = useAuth();
  const [, navigate] = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  
  // Safe helper to get cached dashboard data
  const getCachedData = () => {
    try {
      const cached = localStorage.getItem("manus-runtime-user-info");
      if (!cached || cached === "undefined") return null;
      return JSON.parse(cached);
    } catch {
      return null;
    }
  };

  // Navigation & Local Cache initial state
  const [currentSection, setCurrentSection] = useState(() => {
    const cached = getCachedData();
    return cached ? cached.lastSection || "overview" : "overview";
  });

  const [cachedUser, setCachedUser] = useState(() => {
    const cached = getCachedData();
    return cached ? cached.user : null;
  });

  const [cachedAttendance, setCachedAttendance] = useState(() => {
    const cached = getCachedData();
    return cached ? cached.attendance : null;
  });

  // Declare mutations at the top level (hook compliance)
  const recordLoginMutation = trpc.location.recordLogin.useMutation();
  const updateRoleMutation = trpc.auth.updateRole.useMutation();

  // On every Dashboard mount, force-fetch the latest user from the server
  // so the correct role is always shown (never stale localStorage data).
  const trpcUtils = trpc.useUtils();
  useEffect(() => {
    localStorage.removeItem("manus-runtime-user-info");
    setCachedUser(null);
    trpcUtils.auth.me.invalidate();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Once the live server user arrives, write it into localStorage for the next load
  useEffect(() => {
    if (user) {
      setCachedUser(user);
      const current = getCachedData() || {};
      localStorage.setItem("manus-runtime-user-info", JSON.stringify({
        ...current,
        user,
      }));
    }
  }, [user]);


  // Request location permission on mount and record login location
  useEffect(() => {
    if (navigator.geolocation && user) {
      const todayStr = new Date().toISOString().split("T")[0];
      const cacheKey = `manus-login-loc-${user.id}-${todayStr}`;
      const loggedToday = localStorage.getItem(cacheKey);

      if (!loggedToday) {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            recordLoginMutation.mutate({
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
            }, {
              onSuccess: () => {
                localStorage.setItem(cacheKey, "true");
              }
            });
          },
          (error) => {
            console.log("Location permission denied/skipped on mount:", error);
          }
        );
      }
    }
  }, [user]);

  // Save last selected section for instant recovery
  useEffect(() => {
    const current = getCachedData() || {};
    localStorage.setItem("manus-runtime-user-info", JSON.stringify({
      ...current,
      lastSection: currentSection,
    }));
  }, [currentSection]);

  // Live server user always wins; cachedUser is only a loading-state placeholder
  const activeUser = user ?? cachedUser;

  if (loading && !activeUser) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[hsl(50_20%_96%)] text-[hsl(0_0%_8%)]">
        <Loader2 className="animate-spin w-8 h-8 text-[hsl(28_100%_50%)]" />
      </div>
    );
  }

  if (!activeUser) {
    navigate("/");
    return null;
  }

  const { data: employeeProfile, isLoading: employeeLoading, refetch: refetchEmployee } = trpc.employee.me.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  if (employeeLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[hsl(50_20%_96%)] text-[hsl(0_0%_8%)]">
        <Loader2 className="animate-spin w-8 h-8 text-[hsl(28_100%_50%)]" />
      </div>
    );
  }

  if (!employeeProfile) {
    return (
      <OnboardingScreen
        user={activeUser}
        onComplete={() => {
          refetchEmployee();
        }}
      />
    );
  }

  const handleLogout = async () => {
    // Clear local cache first
    localStorage.removeItem("manus-runtime-user-info");
    try {
      // Call backend logout to clear the session cookie
      await logout();
    } catch (err) {
      // Swallow any Clerk / network errors — we still want to redirect
      console.warn("[Logout] Error during logout (ignored):", err);
    } finally {
      // Hard redirect to root — resets all React/query state cleanly
      window.location.href = "/";
    }
  };

  // Role-based navigation items
  const getNavItems = () => {
    const baseItems = [
      { id: "overview", label: "Overview", icon: Clock, roles: ["employee", "manager", "hr", "admin", "leadership"] },
      { id: "attendance", label: "My Attendance", icon: Calendar, roles: ["employee", "manager", "hr", "admin", "leadership"] },
      { id: "leave", label: "Leave Requests", icon: FileText, roles: ["employee", "manager", "hr", "admin", "leadership"] },
    ];

    const managerItems = [
      { id: "approvals", label: "Leave Approvals", icon: Shield, roles: ["manager", "hr", "admin", "leadership"] },
      { id: "attendance-approvals", label: "Attendance Approvals", icon: CheckCircle, roles: ["manager", "hr", "admin", "leadership"] },
    ];

    const hrItems = [
      { id: "employees", label: "Employee Onboarding", icon: Users, roles: ["hr", "admin", "leadership"] },
      { id: "reports", label: "Reports Module", icon: FileText, roles: ["hr", "admin", "leadership"] },
      { id: "analytics", label: "Workforce Analytics", icon: BarChart2, roles: ["hr", "admin", "leadership"] },
      { id: "access", label: "Biometric Console", icon: Database, roles: ["hr", "admin"] },
    ];

    const adminItems = [
      { id: "audit", label: "Audit Logs", icon: Shield, roles: ["admin"] },
    ];

    const allItems = [...baseItems, ...managerItems, ...hrItems, ...adminItems];
    return allItems.filter((item) => item.roles.includes(activeUser.role || "employee"));
  };

  const navItems = getNavItems();

  return (
    <div className="flex h-screen bg-[hsl(50_20%_96%)] text-[hsl(0_0%_8%)] font-sans antialiased overflow-hidden">
      {/* Sidebar */}
      <aside
        className={`${
          sidebarOpen ? "w-64" : "w-20"
        } bg-white border-r border-[hsl(220_13%_91%)] transition-all duration-300 flex flex-col z-20`}
      >
        {/* Header */}
        <div className="p-6 border-b border-[hsl(220_13%_91%)] flex items-center justify-between">
          {sidebarOpen && (
            <h1 className="font-serif-display text-2xl font-bold tracking-tight text-[hsl(0_0%_8%)]">
              RAPOID <span className="text-[hsl(28_100%_50%)] font-sans text-xs tracking-widest font-normal uppercase">AI</span>
            </h1>
          )}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-2 hover:bg-[hsl(220_13%_91%)] rounded transition-colors ml-auto"
          >
            {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentSection === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setCurrentSection(item.id)}
                className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-all border-l-2 ${
                  isActive
                    ? "border-[hsl(28_100%_50%)] bg-[hsl(50_20%_96%)] text-[hsl(28_100%_50%)] font-semibold"
                    : "border-transparent text-[hsl(220_13%_45%)] hover:bg-[hsl(220_13%_91%)/0.3] hover:text-[hsl(0_0%_8%)]"
                }`}
                title={!sidebarOpen ? item.label : undefined}
              >
                <Icon size={18} />
                {sidebarOpen && <span className="text-sm">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* User Profile Footer */}
        <div className="p-4 border-t border-[hsl(220_13%_91%)] space-y-3 bg-white">
          {sidebarOpen && (
            <div className="text-sm px-2 space-y-1">
              <p className="font-semibold font-serif-body text-[hsl(0_0%_8%)] text-base truncate">{activeUser.name}</p>
              <p className="text-[10px] uppercase tracking-wider font-semibold text-[hsl(220_13%_45%)] truncate capitalize">{activeUser.role || "employee"}</p>
            </div>
          )}
          <Button
            onClick={handleLogout}
            variant="outline"
            className="w-full justify-start text-[hsl(220_13%_45%)] hover:text-[hsl(0_0%_8%)] border-[hsl(220_13%_91%)] hover:bg-[hsl(220_13%_91%)]"
          >
            <LogOut size={16} className="mr-2" />
            {sidebarOpen ? "Sign Out" : ""}
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto relative flex flex-col">
        <div className="p-8 max-w-7xl w-full mx-auto space-y-8 animate-fade-in flex-1">
          {/* Header section with fine geometric divider */}
          <div>
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <p className="text-[hsl(220_13%_45%)] text-xs uppercase tracking-widest font-semibold font-sans mb-1">
                  WORKFORCE MANAGEMENT SYSTEM
                </p>
                <h2 className="text-4xl font-bold font-serif-display text-[hsl(0_0%_8%)]">
                  {navItems.find((item) => item.id === currentSection)?.label || "Workspace"}
                </h2>
              </div>
              <div className="text-right text-sm text-[hsl(220_13%_45%)]">
                <span className="font-serif-body italic">Didone Editorial System</span> &bull; {new Date().toLocaleDateString("en-US", { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
              </div>
            </div>
            <div className="divider-geometric"></div>
          </div>

          {/* Section contents */}
          <div className="space-y-8">
            {currentSection === "overview" && (
              <OverviewSection user={activeUser} cachedAttendance={cachedAttendance} setCachedAttendance={setCachedAttendance} />
            )}
            {currentSection === "attendance" && (
              <AttendanceSection user={activeUser} />
            )}
            {currentSection === "leave" && (
              <LeaveSection user={activeUser} />
            )}
            {currentSection === "approvals" && (
              <ApprovalsSection user={activeUser} />
            )}
            {currentSection === "employees" && (
              <EmployeesSection user={activeUser} />
            )}
            {currentSection === "reports" && (
              <ReportsSection user={activeUser} />
            )}
            {currentSection === "analytics" && (
              <AnalyticsSection user={activeUser} />
            )}
            {currentSection === "attendance-approvals" && (
              <AttendanceApprovalsSection user={activeUser} />
            )}
            {currentSection === "access" && (
              <AccessSection user={activeUser} />
            )}
            {currentSection === "audit" && (
              <AuditSection user={activeUser} />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

// ==================== OVERVIEW SECTION ====================
function OverviewSection({ user, cachedAttendance, setCachedAttendance }: { user: any, cachedAttendance: any, setCachedAttendance: any }) {
  const { data: todayAttendance, refetch: refetchToday } = trpc.attendance.today.useQuery();
  const checkInMutation = trpc.attendance.checkIn.useMutation();
  const checkOutMutation = trpc.attendance.checkOut.useMutation();

  const [localTime, setLocalTime] = useState(new Date());
  const [checkInFlash, setCheckInFlash] = useState<"idle" | "loading" | "success">("idle");
  const [checkOutFlash, setCheckOutFlash] = useState<"idle" | "loading" | "success">("idle");

  useEffect(() => {
    const timer = setInterval(() => setLocalTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (todayAttendance) {
      setCachedAttendance(todayAttendance);
    }
  }, [todayAttendance]);

  const activeRecord = todayAttendance !== undefined ? todayAttendance : cachedAttendance;

  // Determine if checked in and not yet checked out
  const isCheckedIn = !!activeRecord?.checkInTime;
  const isCheckedOut = !!activeRecord?.checkOutTime;
  const isActiveSession = isCheckedIn && !isCheckedOut;

  // Live elapsed seconds since check-in
  const elapsedSeconds = isActiveSession
    ? Math.max(0, Math.floor((localTime.getTime() - new Date(activeRecord!.checkInTime!).getTime()) / 1000))
    : 0;

  // Live working hours (from DB if checked out, else from live elapsed)
  // parseFloat ensures it's always a number even when DB returns a string
  const liveWorkingHours = isCheckedOut
    ? parseFloat((activeRecord?.workingHours ?? 0).toString())
    : isActiveSession
    ? elapsedSeconds / 3600
    : 0;

  // Format elapsed time as HH:MM:SS
  const formatElapsed = (secs: number) => {
    const h = Math.floor(secs / 3600).toString().padStart(2, "0");
    const m = Math.floor((secs % 3600) / 60).toString().padStart(2, "0");
    const s = (secs % 60).toString().padStart(2, "0");
    return `${h}:${m}:${s}`;
  };

  const handleCheckIn = () => {
    setCheckInFlash("loading");
    const onSuccess = () => {
      refetchToday();
      setCheckInFlash("success");
      setTimeout(() => setCheckInFlash("idle"), 1800);
    };
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          checkInMutation.mutate({ latitude: position.coords.latitude, longitude: position.coords.longitude }, { onSuccess });
        },
        () => { checkInMutation.mutate({}, { onSuccess }); }
      );
    } else {
      checkInMutation.mutate({}, { onSuccess });
    }
  };

  const handleCheckOut = () => {
    setCheckOutFlash("loading");
    const onSuccess = () => {
      refetchToday();
      setCheckOutFlash("success");
      setTimeout(() => setCheckOutFlash("idle"), 1800);
    };
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          checkOutMutation.mutate({ latitude: position.coords.latitude, longitude: position.coords.longitude }, { onSuccess });
        },
        () => { checkOutMutation.mutate({}, { onSuccess }); }
      );
    } else {
      checkOutMutation.mutate({}, { onSuccess });
    }
  };

  return (
    <div className="space-y-8">
      {/* Clock & Action Widget */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <Card className={`editorial-card lg:col-span-2 flex flex-col md:flex-row justify-between items-center gap-6 transition-all duration-500 ${isActiveSession ? "bg-gradient-to-br from-white to-[hsl(28_100%_98%)] border-[hsl(28_100%_80%)]" : "bg-white"}`}>
          <div className="space-y-2 text-center md:text-left">
            <div className="flex items-center gap-2">
              <h3 className="font-serif-body text-2xl font-bold">
                {isActiveSession ? "Elapsed Time" : "Chronometer"}
              </h3>
              {isActiveSession && (
                <span className="relative flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[hsl(28_100%_50%)] opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-[hsl(28_100%_50%)]"></span>
                </span>
              )}
              {isCheckedOut && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold bg-green-100 text-green-700 rounded-full">
                  <CheckCircle size={10} /> Completed
                </span>
              )}
            </div>
            <p className={`font-mono tracking-widest transition-all duration-300 ${isActiveSession ? "text-6xl text-[hsl(28_100%_45%)]" : "text-5xl text-[hsl(0_0%_8%)]"}`}>
              {isActiveSession
                ? formatElapsed(elapsedSeconds)
                : localTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
            </p>
            <p className="text-xs text-[hsl(220_13%_45%)] uppercase tracking-wider">
              {isActiveSession
                ? `Session started at ${new Date(activeRecord!.checkInTime!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : isCheckedOut
                ? `Clocked out at ${new Date(activeRecord!.checkOutTime!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : "System Time • Not Clocked In"}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
            {/* Clock In Button */}
            <button
              onClick={handleCheckIn}
              disabled={isCheckedIn || checkInMutation.isPending}
              className={`relative overflow-hidden editorial-button flex-1 sm:flex-none justify-center px-8 transition-all duration-300
                ${checkInFlash === "success"
                  ? "bg-green-500 text-white border-green-500 scale-105 shadow-lg shadow-green-200"
                  : checkInFlash === "loading"
                  ? "bg-[hsl(28_100%_50%)] text-white animate-pulse"
                  : isCheckedIn
                  ? "opacity-40 cursor-not-allowed bg-[hsl(220_13%_91%)] text-[hsl(220_13%_45%)]"
                  : "editorial-button-primary hover:shadow-lg hover:shadow-[hsl(28_100%_50%)/30] hover:-translate-y-0.5 active:scale-95"
                }`}
            >
              {checkInFlash === "loading" ? (
                <Loader2 className="animate-spin mr-2 w-4 h-4" />
              ) : checkInFlash === "success" ? (
                <CheckCircle className="mr-2 w-4 h-4" />
              ) : null}
              {checkInFlash === "success" ? "Clocked In!" : "Clock In"}
            </button>

            {/* Clock Out Button */}
            <button
              onClick={handleCheckOut}
              disabled={!isCheckedIn || isCheckedOut || checkOutMutation.isPending}
              className={`relative overflow-hidden editorial-button flex-1 sm:flex-none justify-center px-8 transition-all duration-300
                ${checkOutFlash === "success"
                  ? "bg-slate-800 text-white border-slate-800 scale-105 shadow-lg shadow-slate-300"
                  : checkOutFlash === "loading"
                  ? "bg-[hsl(0_0%_8%)] text-white animate-pulse"
                  : !isCheckedIn || isCheckedOut
                  ? "opacity-40 cursor-not-allowed bg-[hsl(220_13%_91%)] text-[hsl(220_13%_45%)] border-transparent"
                  : "editorial-button-outline hover:shadow-lg hover:-translate-y-0.5 active:scale-95"
                }`}
            >
              {checkOutFlash === "loading" ? (
                <Loader2 className="animate-spin mr-2 w-4 h-4" />
              ) : checkOutFlash === "success" ? (
                <CheckCircle className="mr-2 w-4 h-4" />
              ) : null}
              {checkOutFlash === "success" ? "Clocked Out!" : "Clock Out"}
            </button>
          </div>
        </Card>

        <Card className="editorial-card flex flex-col justify-center bg-white">
          <h3 className="font-serif-body text-xl font-bold mb-4">Today's Summary</h3>
          <div className="space-y-3">
            <div className="flex justify-between items-center text-sm border-b border-[hsl(220_13%_91%)] pb-2">
              <span className="text-[hsl(220_13%_45%)]">Status</span>
              <span className={`status-badge capitalize ${
                isActiveSession ? "status-present" :
                activeRecord?.status === "present" ? "status-present" :
                activeRecord?.status === "half_day" ? "status-half-day" :
                activeRecord?.status === "weekend" ? "status-weekend" :
                activeRecord?.status === "leave" ? "status-leave" : "status-absent"
              }`}>
                {isActiveSession ? "present" : (activeRecord?.status || "Absent")}
              </span>
            </div>
            <div className="flex justify-between items-center text-sm border-b border-[hsl(220_13%_91%)] pb-2">
              <span className="text-[hsl(220_13%_45%)]">Check In</span>
              <span className="font-semibold font-mono">
                {activeRecord?.checkInTime ? new Date(activeRecord.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "—"}
              </span>
            </div>
            <div className="flex justify-between items-center text-sm border-b border-[hsl(220_13%_91%)] pb-2">
              <span className="text-[hsl(220_13%_45%)]">Check Out</span>
              <span className="font-semibold font-mono">
                {activeRecord?.checkOutTime ? new Date(activeRecord.checkOutTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "—"}
              </span>
            </div>
            <div className="flex justify-between items-center text-sm pt-1">
              <span className="text-[hsl(220_13%_45%)]">Hours Worked</span>
              <span className={`font-mono font-bold text-base ${isActiveSession ? "text-[hsl(28_100%_45%)]" : ""}`}>
                {liveWorkingHours > 0 ? `${liveWorkingHours.toFixed(2)}h` : "—"}
                {isActiveSession && <span className="text-xs ml-1 text-[hsl(28_100%_50%)]">↑ live</span>}
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* Info Tiles */}
      <div className="dashboard-grid">
        <Card className="editorial-card bg-white">
          <h3 className="font-serif-body text-lg font-bold text-[hsl(220_13%_45%)] mb-2">Operational Designation</h3>
          <div className="mt-4">
            <p className="text-3xl font-serif-display font-bold text-[hsl(0_0%_8%)] truncate">
              {user.name}
            </p>
            <p className="text-sm font-sans tracking-wide text-[hsl(220_13%_45%)] uppercase mt-1">
              {user.role} &bull; HRMS USER
            </p>
          </div>
        </Card>

        <Card className="editorial-card bg-white">
          <h3 className="font-serif-body text-lg font-bold text-[hsl(220_13%_45%)] mb-2">Working Hours</h3>
          <div className="mt-4">
            <p className={`font-mono font-bold transition-colors duration-500 ${isActiveSession ? "text-3xl text-[hsl(28_100%_45%)]" : "text-4xl text-[hsl(0_0%_8%)]"}`}>
              {liveWorkingHours > 0 ? `${liveWorkingHours.toFixed(2)} Hrs` : "0.00 Hrs"}
            </p>
            <p className="text-xs text-[hsl(220_13%_45%)] uppercase mt-1">
              {isActiveSession
                ? "⏱ Live • Computing elapsed time"
                : liveWorkingHours > 9
                ? "Overtime (9h+) Detected"
                : "Standard Shift Window"}
            </p>
          </div>
        </Card>

        <Card className="editorial-card bg-white">
          <h3 className="font-serif-body text-lg font-bold text-[hsl(220_13%_45%)] mb-2">Location Perimeter</h3>
          <div className="mt-4">
            <div className="flex items-center gap-2">
              <MapPin className="text-[hsl(28_100%_50%)]" size={20} />
              <p className="text-xl font-serif-display font-semibold">Authorized</p>
            </div>
            <p className="text-xs text-[hsl(220_13%_45%)] mt-2">
              GPS verification active. Coordinates logged on checks.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}

// ==================== MY ATTENDANCE SECTION ====================
function LocationBadge({ lat, lng, label }: { lat: string | null; lng: string | null; label: string }) {
  if (!lat || !lng) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-[hsl(220_13%_65%)] italic">
        <MapPin size={10} className="opacity-40" />
        No GPS
      </span>
    );
  }
  const latNum = parseFloat(lat);
  const lngNum = parseFloat(lng);
  const mapsUrl = `https://www.google.com/maps?q=${latNum},${lngNum}`;
  return (
    <a
      href={mapsUrl}
      target="_blank"
      rel="noopener noreferrer"
      title={`${label}: ${latNum.toFixed(5)}, ${lngNum.toFixed(5)}`}
      className="inline-flex items-center gap-1 text-[10px] font-mono text-[hsl(28_100%_45%)] hover:text-[hsl(28_100%_35%)] hover:underline transition-colors"
    >
      <MapPin size={10} />
      {latNum.toFixed(4)}, {lngNum.toFixed(4)}
    </a>
  );
}

function AttendanceSection({ user }: { user: any }) {
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d;
  });
  const [endDate, setEndDate] = useState(new Date());

  const { data: records, isLoading } = trpc.attendance.rangeWithLocation.useQuery({
    startDate,
    endDate,
  });

  return (
    <Card className="editorial-card bg-white space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h3 className="font-serif-body text-2xl font-bold">Attendance Register</h3>
        <div className="flex gap-2">
          <input
            type="date"
            value={startDate.toISOString().split("T")[0]}
            onChange={(e) => setStartDate(new Date(e.target.value))}
            className="editorial-input py-1.5 px-3 text-xs w-36"
          />
          <input
            type="date"
            value={endDate.toISOString().split("T")[0]}
            onChange={(e) => setEndDate(new Date(e.target.value))}
            className="editorial-input py-1.5 px-3 text-xs w-36"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="animate-spin w-6 h-6 text-[hsl(28_100%_50%)]" />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="editorial-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Check In</th>
                <th className="text-[10px]">In Location</th>
                <th>Check Out</th>
                <th className="text-[10px]">Out Location</th>
                <th>Hours</th>
                <th>Status</th>
                <th>Approval</th>
                <th>OT</th>
              </tr>
            </thead>
            <tbody>
              {records && records.length > 0 ? (
                records.map((r) => (
                  <tr key={r.id}>
                    <td className="font-serif-body font-bold whitespace-nowrap">
                      {new Date(r.date).toLocaleDateString()}
                    </td>
                    <td className="font-mono whitespace-nowrap">
                      {r.checkInTime
                        ? new Date(r.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : "—"}
                    </td>
                    <td>
                      <LocationBadge lat={(r as any).checkInLat} lng={(r as any).checkInLng} label="Clock-in" />
                    </td>
                    <td className="font-mono whitespace-nowrap">
                      {r.checkOutTime
                        ? new Date(r.checkOutTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : "—"}
                    </td>
                    <td>
                      <LocationBadge lat={(r as any).checkOutLat} lng={(r as any).checkOutLng} label="Clock-out" />
                    </td>
                    <td className="font-mono">
                      {r.workingHours ? `${parseFloat(r.workingHours.toString()).toFixed(2)}h` : "—"}
                    </td>
                    <td>
                      <span className={`status-badge capitalize ${
                        r.status === "present" ? "status-present" :
                        r.status === "half_day" ? "status-half-day" :
                        r.status === "weekend" ? "status-weekend" :
                        r.status === "leave" ? "status-leave" : "status-absent"
                      }`}>
                        {r.status}
                      </span>
                    </td>
                    <td>
                      {(r as any).managerApprovalStatus === "pending_manager" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[10px] font-semibold">
                          <Loader2 size={9} className="animate-spin" /> Awaiting Manager
                        </span>
                      ) : (r as any).managerApprovalStatus === "rejected" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-semibold">
                          <XCircle size={9} /> Rejected
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-[10px] font-semibold">
                          <CheckCircle size={9} /> Approved
                        </span>
                      )}
                    </td>
                    <td>
                      {r.isOvertime ? (
                        <span className="text-xs text-[hsl(28_100%_50%)] font-semibold uppercase tracking-wider">OT+</span>
                      ) : (
                        <span className="text-xs text-[hsl(220_13%_65%)]">—</span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="text-center py-6 text-[hsl(220_13%_45%)]">
                    No attendance logs found for this date range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ==================== LEAVE MANAGEMENT SECTION ====================
function LeaveSection({ user }: { user: any }) {
  const currentYear = new Date().getFullYear();
  const { data: balances, refetch: refetchBalances } = trpc.leave.balance.useQuery({ year: currentYear });
  const { data: leaveTypes } = trpc.leave.types.useQuery();
  const { data: myApplications, refetch: refetchApplications } = trpc.leave.myApplications.useQuery();

  const applyLeaveMutation = trpc.leave.applyLeave.useMutation();
  const cancelLeaveMutation = trpc.leave.cancel.useMutation();

  const [leaveTypeId, setLeaveTypeId] = useState<number | "">("");
  const [startDateStr, setStartDateStr] = useState("");
  const [endDateStr, setEndDateStr] = useState("");
  const [reason, setReason] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const calculatedDays = useMemo(() => {
    if (!startDateStr || !endDateStr) return 0;
    const s = new Date(startDateStr);
    const e = new Date(endDateStr);
    if (e < s) return 0;
    const diffTime = Math.abs(e.getTime() - s.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    return diffDays;
  }, [startDateStr, endDateStr]);

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    if (!leaveTypeId || !startDateStr || !endDateStr || calculatedDays <= 0) {
      setErrorMessage("Please select valid dates and leave types.");
      return;
    }

    // Client-side Balance Check
    const activeBalance = balances?.find(b => b && b.leaveTypeId === Number(leaveTypeId));
    if (activeBalance) {
      const total = parseFloat(activeBalance.totalDays.toString());
      const carried = parseFloat((activeBalance.carriedOverDays || 0).toString());
      const used = parseFloat((activeBalance.usedDays || 0).toString());
      const remaining = total + carried - used;

      if (calculatedDays > remaining) {
        setErrorMessage(`Insufficient leave balance. Remaining: ${remaining} days. Requested: ${calculatedDays} days.`);
        return;
      }
    }

    applyLeaveMutation.mutate({
      leaveTypeId: Number(leaveTypeId),
      startDate: new Date(startDateStr),
      endDate: new Date(endDateStr),
      days: calculatedDays,
      reason,
    }, {
      onSuccess: () => {
        setSuccessMessage("Leave application submitted successfully.");
        setLeaveTypeId("");
        setStartDateStr("");
        setEndDateStr("");
        setReason("");
        refetchBalances();
        refetchApplications();
      },
      onError: (err) => {
        setErrorMessage(err.message || "Failed to submit leave request.");
      }
    });
  };

  const handleCancel = (applicationId: number) => {
    if (confirm("Are you sure you want to cancel this leave application?")) {
      cancelLeaveMutation.mutate({ applicationId }, {
        onSuccess: () => {
          refetchBalances();
          refetchApplications();
        }
      });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
      {/* Column 1 & 2: Apply Form & History */}
      <div className="lg:col-span-2 space-y-8">
        {/* Leave Balances Summary */}
        <Card className="editorial-card bg-white">
          <h3 className="font-serif-body text-xl font-bold mb-4">Leave Allocations ({currentYear})</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
            {balances && balances.map((b: any) => {
              const total = parseFloat(b.totalDays.toString());
              const carried = parseFloat((b.carriedOverDays || 0).toString());
              const used = parseFloat((b.usedDays || 0).toString());
              const remaining = total + carried - used;
              const typeName = leaveTypes?.find(t => t.id === b.leaveTypeId)?.name || "Type " + b.leaveTypeId;

              return (
                <div key={b.id} className="border border-[hsl(220_13%_91%)] p-3 rounded text-center space-y-1 bg-[hsl(50_20%_96%)/0.3]">
                  <p className="text-[10px] uppercase font-bold text-[hsl(220_13%_45%)] tracking-wider truncate" title={typeName}>
                    {typeName}
                  </p>
                  <p className="text-2xl font-mono font-bold text-[hsl(0_0%_8%)]">{remaining}</p>
                  <p className="text-[10px] text-[hsl(220_13%_45%)]">
                    Used: {used} / {total}d
                  </p>
                </div>
              );
            })}
          </div>
        </Card>

        {/* History list */}
        <Card className="editorial-card bg-white space-y-4">
          <h3 className="font-serif-body text-xl font-bold">Leave Petitions</h3>
          <div className="overflow-x-auto">
            <table className="editorial-table">
              <thead>
                <tr>
                  <th>Period</th>
                  <th>Days</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {myApplications && myApplications.length > 0 ? (
                  myApplications.map((app) => {
                    const typeName = leaveTypes?.find(t => t.id === app.leaveTypeId)?.name || "Leave";
                    return (
                      <tr key={app.id}>
                        <td className="font-serif-body">
                          {new Date(app.startDate).toLocaleDateString()} - {new Date(app.endDate).toLocaleDateString()}
                        </td>
                        <td className="font-mono">{parseFloat(app.days.toString())}d</td>
                        <td>{typeName}</td>
                        <td>
                          <span className={`status-badge capitalize ${
                            app.status === "approved" ? "status-present" :
                            app.status === "rejected" ? "status-absent" :
                            app.status === "cancelled" ? "status-weekend" : "status-half-day"
                          }`}>
                            {app.status}
                          </span>
                        </td>
                        <td>
                          {["pending", "approved"].includes(app.status) && (
                            <button
                              onClick={() => handleCancel(app.id)}
                              className="text-xs text-[hsl(239_68%_68%)] hover:underline border-none bg-none p-0 cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={5} className="text-center py-4 text-[hsl(220_13%_45%)]">
                      No leave history recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* Column 3: Application Form */}
      <Card className="editorial-card bg-white space-y-6">
        <h3 className="font-serif-body text-xl font-bold">Apply for Leave</h3>
        {errorMessage && (
          <div className="editorial-alert editorial-alert-error text-sm">
            {errorMessage}
          </div>
        )}
        {successMessage && (
          <div className="editorial-alert editorial-alert-success text-sm">
            {successMessage}
          </div>
        )}

        <form onSubmit={handleApply} className="space-y-4">
          <div className="form-group">
            <label className="form-label">Leave Category</label>
            <select
              value={leaveTypeId}
              onChange={(e) => setLeaveTypeId(e.target.value ? Number(e.target.value) : "")}
              className="editorial-input py-2"
              required
            >
              <option value="">Select Category</option>
              {leaveTypes && leaveTypes.map((t) => (
                <option key={t.id} value={t.id}>{t.name} (Max: {t.defaultDaysPerYear}d)</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="form-group">
              <label className="form-label">Start Date</label>
              <input
                type="date"
                value={startDateStr}
                onChange={(e) => setStartDateStr(e.target.value)}
                className="editorial-input py-2 text-xs"
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">End Date</label>
              <input
                type="date"
                value={endDateStr}
                onChange={(e) => setEndDateStr(e.target.value)}
                className="editorial-input py-2 text-xs"
                required
              />
            </div>
          </div>

          {calculatedDays > 0 && (
            <div className="p-3 bg-[hsl(50_20%_96%)] text-sm border border-[hsl(220_13%_91%)] flex justify-between items-center">
              <span>Total calculated days:</span>
              <span className="font-bold text-[hsl(28_100%_50%)] font-mono">{calculatedDays} Days</span>
            </div>
          )}

          <div className="form-group">
            <label className="form-label">Justification / Reason</label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="editorial-input min-h-[80px]"
              placeholder="Provide a brief reason for requesting leave..."
            ></textarea>
          </div>

          <button
            type="submit"
            disabled={applyLeaveMutation.isPending}
            className="editorial-button editorial-button-primary w-full justify-center"
          >
            {applyLeaveMutation.isPending ? <Loader2 className="animate-spin mr-2 w-4 h-4" /> : null}
            Submit Petition
          </button>
        </form>
      </Card>
    </div>
  );
}

// ==================== PENDING APPROVALS SECTION ====================
type RowState = "idle" | "approving" | "rejecting" | "approved" | "rejected" | "exiting";

function ApprovalsSection({ user }: { user: any }) {
  const { data: approvals, refetch } = trpc.leave.pendingApprovals.useQuery();
  const approveMutation = trpc.leave.approve.useMutation();

  // Per-row state: id → RowState
  const [rowStates, setRowStates] = useState<Record<number, RowState>>({});
  const [rejectionReason, setRejectionReason] = useState("");
  const [selectedAppId, setSelectedAppId] = useState<number | null>(null);

  const setRowState = (id: number, state: RowState) =>
    setRowStates((prev) => ({ ...prev, [id]: state }));

  const handleAction = (applicationId: number, status: "approved" | "rejected") => {
    if (status === "rejected" && !rejectionReason) {
      setSelectedAppId(applicationId);
      return;
    }

    // Start per-row loading animation
    setRowState(applicationId, status === "approved" ? "approving" : "rejecting");

    approveMutation.mutate(
      {
        applicationId,
        status,
        rejectionReason: status === "rejected" ? rejectionReason : undefined,
      },
      {
        onSuccess: () => {
          setRejectionReason("");
          setSelectedAppId(null);
          // Flash the success/rejection colour
          setRowState(applicationId, status === "approved" ? "approved" : "rejected");
          toast.success(
            status === "approved"
              ? "Leave approved successfully!"
              : "Leave request declined.",
            { duration: 3000 }
          );
          // After colour flash, start the exit slide-out animation
          setTimeout(() => {
            setRowState(applicationId, "exiting");
            // After slide-out completes, refetch to remove from list
            setTimeout(() => {
              refetch();
              setRowStates((prev) => {
                const next = { ...prev };
                delete next[applicationId];
                return next;
              });
            }, 450);
          }, 1000);
        },
        onError: (err) => {
          setRowState(applicationId, "idle");
          toast.error(err.message || "Action failed. Please try again.");
        },
      }
    );
  };

  return (
    <Card className="editorial-card bg-white space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="font-serif-body text-2xl font-bold">Leave Approvals Queue</h3>
        {approvals && approvals.length > 0 && (
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[hsl(28_100%_50%)] text-white text-xs font-bold">
            {approvals.length}
          </span>
        )}
      </div>

      <style>{`
        @keyframes approveFlash {
          0%   { background-color: transparent; }
          20%  { background-color: hsl(142 71% 92%); }
          80%  { background-color: hsl(142 71% 92%); }
          100% { background-color: transparent; }
        }
        @keyframes rejectFlash {
          0%   { background-color: transparent; }
          10%  { background-color: hsl(0 84% 92%); transform: translateX(-4px); }
          20%  { background-color: hsl(0 84% 92%); transform: translateX(4px); }
          30%  { background-color: hsl(0 84% 92%); transform: translateX(-4px); }
          40%  { background-color: hsl(0 84% 92%); transform: translateX(4px); }
          50%  { background-color: hsl(0 84% 92%); transform: translateX(0); }
          80%  { background-color: hsl(0 84% 92%); }
          100% { background-color: transparent; }
        }
        @keyframes rowSlideOut {
          0%   { opacity: 1; transform: translateX(0); max-height: 80px; }
          100% { opacity: 0; transform: translateX(40px); max-height: 0; padding: 0; }
        }
        .row-approving td { background-color: hsl(142 71% 96%) !important; }
        .row-approved  { animation: approveFlash 1.1s ease forwards; }
        .row-rejected  { animation: rejectFlash  1.1s ease forwards; }
        .row-exiting   { animation: rowSlideOut  0.45s ease forwards; overflow: hidden; }
        .row-approving .action-btn, .row-rejecting .action-btn,
        .row-approved .action-btn, .row-rejected .action-btn,
        .row-exiting .action-btn { pointer-events: none; }
      `}</style>

      <div className="overflow-x-auto">
        <table className="editorial-table">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Period</th>
              <th>Days</th>
              <th>Category</th>
              <th>Reason</th>
              <th>Decision</th>
            </tr>
          </thead>
          <tbody>
            {approvals && approvals.length > 0 ? (
              approvals.map((app: any) => {
                const rs: RowState = rowStates[app.id] ?? "idle";
                const isProcessing = rs === "approving" || rs === "rejecting";

                return (
                  <tr
                    key={app.id}
                    className={`transition-all duration-300 ${
                      rs === "approving" ? "row-approving" :
                      rs === "approved"  ? "row-approved" :
                      rs === "rejected"  ? "row-rejected" :
                      rs === "exiting"   ? "row-exiting" : ""
                    }`}
                  >
                    <td>
                      <div>
                        <p className="font-semibold text-sm">{app.employeeName}</p>
                        <p className="text-xs text-[hsl(220_13%_45%)]">{app.employeeIdStr}</p>
                      </div>
                    </td>
                    <td className="font-serif-body whitespace-nowrap">
                      {new Date(app.startDate).toLocaleDateString()} – {new Date(app.endDate).toLocaleDateString()}
                    </td>
                    <td className="font-mono">{parseFloat(app.days.toString())}d</td>
                    <td>{app.leaveTypeName}</td>
                    <td className="max-w-[180px] truncate text-xs" title={app.reason}>
                      {app.reason || "—"}
                    </td>
                    <td className="action-btn">
                      {/* Reject reason input box */}
                      {selectedAppId === app.id && rs === "idle" ? (
                        <div className="flex flex-col gap-2 p-2 border border-[hsl(220_13%_91%)] bg-[hsl(0_84%_98%)] rounded max-w-[220px] animate-in slide-in-from-top-2 duration-200">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-red-500">Rejection reason</p>
                          <input
                            type="text"
                            autoFocus
                            placeholder="Enter reason..."
                            value={rejectionReason}
                            onChange={(e) => setRejectionReason(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && handleAction(app.id, "rejected")}
                            className="editorial-input py-1 text-xs"
                          />
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleAction(app.id, "rejected")}
                              disabled={!rejectionReason.trim()}
                              className="flex items-center gap-1 px-2 py-1 text-[10px] font-bold bg-red-600 hover:bg-red-700 text-white rounded transition-all disabled:opacity-40"
                            >
                              <XCircle size={10} /> Confirm
                            </button>
                            <button
                              onClick={() => { setSelectedAppId(null); setRejectionReason(""); }}
                              className="px-2 py-1 text-[10px] bg-gray-200 hover:bg-gray-300 text-gray-700 rounded transition-all"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : rs === "approving" ? (
                        /* Approving spinner */
                        <div className="flex items-center gap-2 px-3 py-1.5 bg-green-50 border border-green-200 rounded text-green-700 text-xs font-semibold">
                          <Loader2 size={13} className="animate-spin" />
                          Approving…
                        </div>
                      ) : rs === "rejecting" ? (
                        /* Rejecting spinner */
                        <div className="flex items-center gap-2 px-3 py-1.5 bg-red-50 border border-red-200 rounded text-red-700 text-xs font-semibold">
                          <Loader2 size={13} className="animate-spin" />
                          Declining…
                        </div>
                      ) : rs === "approved" ? (
                        /* Approved flash */
                        <div className="flex items-center gap-2 px-3 py-1.5 bg-green-100 border border-green-300 rounded text-green-700 text-xs font-bold">
                          <CheckCircle size={13} className="text-green-600" />
                          Approved!
                        </div>
                      ) : rs === "rejected" ? (
                        /* Rejected flash */
                        <div className="flex items-center gap-2 px-3 py-1.5 bg-red-100 border border-red-300 rounded text-red-700 text-xs font-bold">
                          <XCircle size={13} className="text-red-600" />
                          Declined
                        </div>
                      ) : rs === "exiting" ? (
                        <div className="text-xs text-[hsl(220_13%_65%)] italic">Removing…</div>
                      ) : (
                        /* Default: approve / reject buttons */
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleAction(app.id, "approved")}
                            disabled={isProcessing}
                            className="group flex items-center gap-1.5 px-3 py-1.5 bg-[hsl(142_71%_45%)] hover:bg-green-600 active:scale-95 text-white text-xs font-bold uppercase tracking-wider rounded transition-all duration-150 shadow-sm hover:shadow-md hover:shadow-green-200 disabled:opacity-50"
                          >
                            <ThumbsUp size={11} className="group-hover:scale-110 transition-transform" />
                            Approve
                          </button>
                          <button
                            onClick={() => handleAction(app.id, "rejected")}
                            disabled={isProcessing}
                            className="group flex items-center gap-1.5 px-3 py-1.5 bg-[hsl(0_84%_60%)] hover:bg-red-600 active:scale-95 text-white text-xs font-bold uppercase tracking-wider rounded transition-all duration-150 shadow-sm hover:shadow-md hover:shadow-red-200 disabled:opacity-50"
                          >
                            <ThumbsDown size={11} className="group-hover:scale-110 transition-transform" />
                            Decline
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={6} className="text-center py-10">
                  <div className="flex flex-col items-center gap-2 text-[hsl(220_13%_55%)]">
                    <CheckCircle size={32} className="text-[hsl(142_71%_65%)] opacity-60" />
                    <p className="text-sm font-medium">All clear — no pending requests</p>
                    <p className="text-xs">New leave applications will appear here.</p>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ==================== ATTENDANCE APPROVALS SECTION (Manager) ====================
function AttendanceApprovalsSection({ user }: { user: any }) {
  const { data: pendingRecords, refetch } = trpc.attendance.pendingManagerApprovals.useQuery();
  const approveMutation = trpc.attendance.managerApprove.useMutation();

  const [rowStates, setRowStates] = useState<Record<number, RowState>>({});
  const [noteInputs, setNoteInputs] = useState<Record<number, string>>({});
  const [showNoteFor, setShowNoteFor] = useState<number | null>(null);

  const setRowState = (id: number, state: RowState) =>
    setRowStates((prev) => ({ ...prev, [id]: state }));

  const handleAction = (recordId: number, action: "approved" | "rejected") => {
    if (action === "rejected" && showNoteFor !== recordId) {
      setShowNoteFor(recordId);
      return;
    }

    setRowState(recordId, action === "approved" ? "approving" : "rejecting");
    approveMutation.mutate(
      { recordId, action, note: noteInputs[recordId] || undefined },
      {
        onSuccess: () => {
          setShowNoteFor(null);
          setRowState(recordId, action === "approved" ? "approved" : "rejected");
          toast.success(
            action === "approved"
              ? "Attendance approved — now visible in HR reports!"
              : "Attendance record declined.",
            { duration: 3000 }
          );
          setTimeout(() => {
            setRowState(recordId, "exiting");
            setTimeout(() => {
              refetch();
              setRowStates((p) => { const n = { ...p }; delete n[recordId]; return n; });
            }, 450);
          }, 1000);
        },
        onError: (err) => {
          setRowState(recordId, "idle");
          toast.error(err.message || "Action failed.");
        },
      }
    );
  };

  return (
    <Card className="editorial-card bg-white space-y-6">
      <style>{`
        @keyframes approveFlash { 0%{background:transparent} 20%{background:hsl(142 71% 92%)} 80%{background:hsl(142 71% 92%)} 100%{background:transparent} }
        @keyframes rejectFlash  { 0%{background:transparent;transform:translateX(0)} 15%{background:hsl(0 84% 92%);transform:translateX(-4px)} 30%{transform:translateX(4px)} 45%{transform:translateX(-3px)} 60%{transform:translateX(0)} 80%{background:hsl(0 84% 92%)} 100%{background:transparent} }
        @keyframes rowSlideOut  { 0%{opacity:1;transform:translateX(0);max-height:80px} 100%{opacity:0;transform:translateX(40px);max-height:0;padding:0} }
        .att-row-approved { animation: approveFlash 1.1s ease forwards; }
        .att-row-rejected  { animation: rejectFlash  1.1s ease forwards; }
        .att-row-exiting   { animation: rowSlideOut  0.45s ease forwards; overflow:hidden; }
      `}</style>

      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-serif-body text-2xl font-bold">Attendance Approvals</h3>
          <p className="text-xs text-[hsl(220_13%_45%)] mt-1">Employee clock-outs awaiting your sign-off before going to HR.</p>
        </div>
        {pendingRecords && pendingRecords.length > 0 && (
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-[hsl(28_100%_50%)] text-white text-xs font-bold">
            {pendingRecords.length}
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="editorial-table">
          <thead>
            <tr>
              <th>Employee</th>
              <th>Dept</th>
              <th>Date</th>
              <th>Check In</th>
              <th className="text-[10px]">In Location</th>
              <th>Check Out</th>
              <th className="text-[10px]">Out Location</th>
              <th>Hours</th>
              <th>Decision</th>
            </tr>
          </thead>
          <tbody>
            {pendingRecords && pendingRecords.length > 0 ? (
              pendingRecords.map((r: any) => {
                const rs: RowState = rowStates[r.id] ?? "idle";
                return (
                  <tr key={r.id} className={`transition-all duration-300 ${
                    rs === "approved" ? "att-row-approved" :
                    rs === "rejected" ? "att-row-rejected" :
                    rs === "exiting"  ? "att-row-exiting"  : ""
                  }`}>
                    <td>
                      <p className="font-semibold text-sm">{r.employeeName}</p>
                      <p className="text-xs text-[hsl(220_13%_45%)]">{r.employeeIdStr}</p>
                    </td>
                    <td className="text-xs">{r.department}</td>
                    <td className="font-serif-body whitespace-nowrap text-sm">{new Date(r.date).toLocaleDateString()}</td>
                    <td className="font-mono text-xs">{r.checkInTime ? new Date(r.checkInTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</td>
                    <td><LocationBadge lat={r.checkInLat} lng={r.checkInLng} label="Clock-in" /></td>
                    <td className="font-mono text-xs">{r.checkOutTime ? new Date(r.checkOutTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</td>
                    <td><LocationBadge lat={r.checkOutLat} lng={r.checkOutLng} label="Clock-out" /></td>
                    <td className="font-mono text-xs">{r.workingHours ? `${parseFloat(r.workingHours.toString()).toFixed(2)}h` : "—"}</td>
                    <td>
                      {showNoteFor === r.id && rs === "idle" ? (
                        <div className="flex flex-col gap-2 p-2 border border-[hsl(220_13%_91%)] bg-[hsl(0_84%_98%)] rounded max-w-[220px]">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-red-500">Rejection reason</p>
                          <input
                            autoFocus
                            type="text"
                            placeholder="Enter reason..."
                            value={noteInputs[r.id] || ""}
                            onChange={(e) => setNoteInputs((p) => ({ ...p, [r.id]: e.target.value }))}
                            onKeyDown={(e) => e.key === "Enter" && handleAction(r.id, "rejected")}
                            className="editorial-input py-1 text-xs"
                          />
                          <div className="flex gap-2">
                            <button onClick={() => handleAction(r.id, "rejected")} className="flex items-center gap-1 px-2 py-1 text-[10px] font-bold bg-red-600 hover:bg-red-700 text-white rounded">
                              <XCircle size={10} /> Confirm
                            </button>
                            <button onClick={() => setShowNoteFor(null)} className="px-2 py-1 text-[10px] bg-gray-200 hover:bg-gray-300 text-gray-700 rounded">
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : rs === "approving" ? (
                        <div className="flex items-center gap-2 px-3 py-1.5 bg-green-50 border border-green-200 rounded text-green-700 text-xs font-semibold">
                          <Loader2 size={13} className="animate-spin" /> Approving…
                        </div>
                      ) : rs === "rejecting" ? (
                        <div className="flex items-center gap-2 px-3 py-1.5 bg-red-50 border border-red-200 rounded text-red-700 text-xs font-semibold">
                          <Loader2 size={13} className="animate-spin" /> Declining…
                        </div>
                      ) : rs === "approved" ? (
                        <div className="flex items-center gap-2 px-3 py-1.5 bg-green-100 border border-green-300 rounded text-green-700 text-xs font-bold">
                          <CheckCircle size={13} /> Approved!
                        </div>
                      ) : rs === "rejected" ? (
                        <div className="flex items-center gap-2 px-3 py-1.5 bg-red-100 border border-red-300 rounded text-red-700 text-xs font-bold">
                          <XCircle size={13} /> Declined
                        </div>
                      ) : rs === "exiting" ? (
                        <div className="text-xs text-[hsl(220_13%_65%)] italic">Removing…</div>
                      ) : (
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleAction(r.id, "approved")}
                            className="group flex items-center gap-1.5 px-3 py-1.5 bg-[hsl(142_71%_45%)] hover:bg-green-600 active:scale-95 text-white text-xs font-bold uppercase tracking-wider rounded transition-all shadow-sm hover:shadow-green-200 hover:shadow-md"
                          >
                            <ThumbsUp size={11} className="group-hover:scale-110 transition-transform" /> Approve
                          </button>
                          <button
                            onClick={() => handleAction(r.id, "rejected")}
                            className="group flex items-center gap-1.5 px-3 py-1.5 bg-[hsl(0_84%_60%)] hover:bg-red-600 active:scale-95 text-white text-xs font-bold uppercase tracking-wider rounded transition-all shadow-sm hover:shadow-red-200 hover:shadow-md"
                          >
                            <ThumbsDown size={11} className="group-hover:scale-110 transition-transform" /> Decline
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={9} className="text-center py-10">
                  <div className="flex flex-col items-center gap-2 text-[hsl(220_13%_55%)]">
                    <CheckCircle size={32} className="text-[hsl(142_71%_65%)] opacity-60" />
                    <p className="text-sm font-medium">No attendance records pending your approval</p>
                    <p className="text-xs">Employee clock-outs will appear here for review.</p>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}


function EmployeesSection({ user }: { user: any }) {
  const { data: employeesList, refetch: refetchEmployees } = trpc.employee.list.useQuery();
  const createEmployeeMutation = trpc.employee.create.useMutation();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [department, setDepartment] = useState("");
  const [designation, setDesignation] = useState("");
  const [joiningDateStr, setJoiningDateStr] = useState("");
  const [role, setRole] = useState<any>("employee");
  
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  const handleOnboard = (e: React.FormEvent) => {
    e.preventDefault();
    setSuccess("");
    setError("");

    if (!firstName || !lastName || !email || !department || !designation || !joiningDateStr) {
      setError("Please fill in all mandatory onboarding fields.");
      return;
    }

    createEmployeeMutation.mutate({
      firstName,
      lastName,
      email,
      phone: phone || undefined,
      department,
      designation,
      joiningDate: new Date(joiningDateStr),
      role,
    }, {
      onSuccess: () => {
        setSuccess(`Onboarded ${firstName} ${lastName} successfully! Leave balances auto-initialized.`);
        setFirstName("");
        setLastName("");
        setEmail("");
        setPhone("");
        setDepartment("");
        setDesignation("");
        setJoiningDateStr("");
        setRole("employee");
        refetchEmployees();
      },
      onError: (err) => {
        setError(err.message || "Failed to onboard employee.");
      }
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
      {/* Onboarding Form */}
      {["hr", "admin"].includes(user.role) ? (
        <Card className="editorial-card bg-white space-y-6">
          <h3 className="font-serif-body text-xl font-bold">Onboard Employee</h3>
          {error && <div className="editorial-alert editorial-alert-error text-sm">{error}</div>}
          {success && <div className="editorial-alert editorial-alert-success text-sm">{success}</div>}

          <form onSubmit={handleOnboard} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="form-group">
                <label className="form-label">First Name</label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="editorial-input py-2"
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Last Name</label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="editorial-input py-2"
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="editorial-input py-2"
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="editorial-input py-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="form-group">
                <label className="form-label">Department</label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="editorial-input py-2"
                  required
                >
                  <option value="">Select</option>
                  <option value="Engineering">Engineering</option>
                  <option value="Product">Product</option>
                  <option value="HR">HR</option>
                  <option value="Marketing">Marketing</option>
                  <option value="Sales">Sales</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Designation</label>
                <input
                  type="text"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className="editorial-input py-2"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="form-group">
                <label className="form-label">Joining Date</label>
                <input
                  type="date"
                  value={joiningDateStr}
                  onChange={(e) => setJoiningDateStr(e.target.value)}
                  className="editorial-input py-2 text-xs"
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">System Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="editorial-input py-2 text-xs"
                  required
                >
                  <option value="employee">Employee</option>
                  <option value="manager">Manager</option>
                  <option value="hr">HR Specialist</option>
                  <option value="leadership">Leadership</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={createEmployeeMutation.isPending}
              className="editorial-button editorial-button-primary w-full justify-center"
            >
              {createEmployeeMutation.isPending ? <Loader2 className="animate-spin mr-2 w-4 h-4" /> : null}
              Pre-Onboard Account
            </button>
          </form>
        </Card>
      ) : null}

      {/* Directory List */}
      <div className={["hr", "admin"].includes(user.role) ? "lg:col-span-2" : "lg:col-span-3"}>
        <Card className="editorial-card bg-white space-y-4">
          <h3 className="font-serif-body text-xl font-bold">Employee Directory</h3>
          <div className="overflow-x-auto">
            <table className="editorial-table">
              <thead>
                <tr>
                  <th>Employee ID</th>
                  <th>Name</th>
                  <th>Department</th>
                  <th>Designation</th>
                  <th>Email</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {employeesList && employeesList.length > 0 ? (
                  employeesList.map((emp) => (
                    <tr key={emp.id}>
                      <td className="font-mono text-xs font-bold">{emp.employeeId}</td>
                      <td className="font-serif-body">{emp.firstName} {emp.lastName}</td>
                      <td>{emp.department}</td>
                      <td>{emp.designation}</td>
                      <td className="text-xs">{emp.email}</td>
                      <td>
                        <span className={`status-badge capitalize ${
                          emp.status === "active" ? "status-present" : "status-absent"
                        }`}>
                          {emp.status}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="text-center py-6 text-[hsl(220_13%_45%)]">
                      No employee profiles found in directory.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}

// ==================== WORKFORCE ANALYTICS ====================
function AnalyticsSection({ user }: { user: any }) {
  const { data: metrics, isLoading } = trpc.analytics.dashboard.useQuery();

  if (isLoading) {
    return (
      <div className="flex justify-center py-12 bg-white border border-[hsl(220_13%_91%)]">
        <Loader2 className="animate-spin w-8 h-8 text-[hsl(28_100%_50%)]" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Department Average Hours */}
        <Card className="editorial-card bg-white space-y-4">
          <h4 className="font-serif-body font-bold text-lg">Departmental Average Working Hours</h4>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics?.deptHours}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(220 13% 91%)" />
                <XAxis dataKey="department" stroke="hsl(220 13% 45%)" />
                <YAxis stroke="hsl(220 13% 45%)" />
                <Tooltip />
                <Bar dataKey="avgHours" fill="hsl(28 100% 50%)" name="Avg Hours / Day" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Daily Presence Rates */}
        <Card className="editorial-card bg-white space-y-4">
          <h4 className="font-serif-body font-bold text-lg">Daily Presence Rates</h4>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={metrics?.dailyPresence}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(220 13% 91%)" />
                <XAxis dataKey="date" stroke="hsl(220 13% 45%)" />
                <YAxis domain={[0, 100]} stroke="hsl(220 13% 45%)" />
                <Tooltip />
                <Line type="monotone" dataKey="rate" stroke="hsl(0 0% 8%)" strokeWidth={2} name="Presence %" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Approved vs Pending Leave Days */}
        <Card className="editorial-card bg-white space-y-4">
          <h4 className="font-serif-body font-bold text-lg">Approved vs Pending Leave Days</h4>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics?.leaveDays}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(220 13% 91%)" />
                <XAxis dataKey="status" stroke="hsl(220 13% 45%)" />
                <YAxis stroke="hsl(220 13% 45%)" />
                <Tooltip />
                <Bar dataKey="days" fill="hsl(220 13% 45%)" name="Total Days" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Longest Working Employees */}
        <Card className="editorial-card bg-white space-y-4">
          <h4 className="font-serif-body font-bold text-lg">Top Working Employees (Avg Hours)</h4>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics?.longestWorking} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(220 13% 91%)" />
                <XAxis type="number" stroke="hsl(220 13% 45%)" />
                <YAxis dataKey="name" type="category" stroke="hsl(220 13% 45%)" width={100} />
                <Tooltip />
                <Bar dataKey="avgHours" fill="hsl(28 100% 50%)" name="Avg Hours" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Lowest Presence */}
      <Card className="editorial-card bg-white space-y-4">
        <h4 className="font-serif-body font-bold text-lg">Lowest Presence Employees (Present Days)</h4>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={metrics?.lowestPresence} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(220 13% 91%)" />
              <XAxis type="number" stroke="hsl(220 13% 45%)" />
              <YAxis dataKey="name" type="category" stroke="hsl(220 13% 45%)" width={100} />
              <Tooltip />
              <Bar dataKey="presenceDays" fill="hsl(0 0% 8%)" name="Days Clocked" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}

// ==================== REPORTS MODULE SECTION ====================
function ReportsSection({ user }: { user: any }) {
  const [reportType, setReportType] = useState<"attendance" | "leave">("attendance");
  const [department, setDepartment] = useState("All");
  const [startDateStr, setStartDateStr] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split("T")[0];
  });
  const [endDateStr, setEndDateStr] = useState(() => {
    return new Date().toISOString().split("T")[0];
  });
  const [searchQuery, setSearchQuery] = useState("");

  const startDate = useMemo(() => new Date(startDateStr), [startDateStr]);
  const endDate = useMemo(() => new Date(endDateStr), [endDateStr]);

  const { data: attendanceReport, isLoading: attLoading } = trpc.reports.attendance.useQuery({
    department,
    startDate,
    endDate,
    query: searchQuery || undefined
  }, {
    enabled: reportType === "attendance"
  });

  const { data: leaveReport, isLoading: leaveLoading } = trpc.reports.leaveBalances.useQuery({
    department,
    query: searchQuery || undefined,
    year: new Date().getFullYear()
  }, {
    enabled: reportType === "leave"
  });

  const handleExport = () => {
    let headers: string[] = [];
    let rows: string[][] = [];
    let filename = "";

    if (reportType === "attendance" && attendanceReport) {
      filename = `Attendance_Report_${startDateStr}_to_${endDateStr}.csv`;
      headers = ["Employee ID", "Name", "Email", "Department", "Date", "Check In", "Check In Lat", "Check In Lng", "Check Out", "Check Out Lat", "Check Out Lng", "Working Hours", "Status", "Is Overtime"];
      rows = attendanceReport.map((r: any) => [
        r.employeeId,
        r.name,
        r.email,
        r.department,
        new Date(r.date).toLocaleDateString(),
        r.checkInTime ? new Date(r.checkInTime).toLocaleTimeString() : "",
        r.checkInLat ? parseFloat(r.checkInLat).toFixed(6) : "",
        r.checkInLng ? parseFloat(r.checkInLng).toFixed(6) : "",
        r.checkOutTime ? new Date(r.checkOutTime).toLocaleTimeString() : "",
        r.checkOutLat ? parseFloat(r.checkOutLat).toFixed(6) : "",
        r.checkOutLng ? parseFloat(r.checkOutLng).toFixed(6) : "",
        r.workingHours ? r.workingHours.toString() : "0",
        r.status,
        r.isOvertime ? "Yes" : "No"
      ]);
    } else if (reportType === "leave" && leaveReport) {
      filename = `Leave_Balances_Report_${new Date().getFullYear()}.csv`;
      headers = ["Employee ID", "Name", "Department", "Leave Type", "Total Days", "Used Days", "Carried Over", "Remaining"];
      rows = leaveReport.map((r: any) => [
        r.employeeId,
        r.name,
        r.department,
        r.leaveType,
        r.totalDays.toString(),
        r.usedDays.toString(),
        r.carriedOverDays.toString(),
        r.remaining.toString()
      ]);
    }

    if (rows.length === 0) {
      alert("No data available to export.");
      return;
    }

    const csvContent = "data:text/csv;charset=utf-8," 
      + [headers.join(","), ...rows.map(e => e.map(val => `"${val.replace(/"/g, '""')}"`).join(","))].join("\n");
    
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <Card className="editorial-card bg-white space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[hsl(220_13%_91%)] pb-4">
        <div className="flex gap-2">
          <button
            onClick={() => setReportType("attendance")}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border ${
              reportType === "attendance"
                ? "bg-[hsl(0_0%_8%)] text-white border-[hsl(0_0%_8%)]"
                : "border-[hsl(220_13%_91%)] text-[hsl(220_13%_45%)]"
            }`}
          >
            Attendance & Overtime
          </button>
          <button
            onClick={() => setReportType("leave")}
            className={`px-4 py-2 text-xs font-bold uppercase tracking-wider border ${
              reportType === "leave"
                ? "bg-[hsl(0_0%_8%)] text-white border-[hsl(0_0%_8%)]"
                : "border-[hsl(220_13%_91%)] text-[hsl(220_13%_45%)]"
            }`}
          >
            Leave Balances
          </button>
        </div>
        <button
          onClick={handleExport}
          className="editorial-button editorial-button-primary py-2 text-xs"
        >
          Export to CSV
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[hsl(50_20%_96%)] p-4 border border-[hsl(220_13%_91%)]">
        <div className="form-group">
          <label className="form-label text-[10px]">Department</label>
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="editorial-input py-1 text-xs"
          >
            <option value="All">All Departments</option>
            <option value="Engineering">Engineering</option>
            <option value="Product">Product</option>
            <option value="HR">HR</option>
            <option value="Marketing">Marketing</option>
            <option value="Sales">Sales</option>
          </select>
        </div>
        
        {reportType === "attendance" && (
          <>
            <div className="form-group">
              <label className="form-label text-[10px]">Start Date</label>
              <input
                type="date"
                value={startDateStr}
                onChange={(e) => setStartDateStr(e.target.value)}
                className="editorial-input py-1 text-xs"
              />
            </div>
            <div className="form-group">
              <label className="form-label text-[10px]">End Date</label>
              <input
                type="date"
                value={endDateStr}
                onChange={(e) => setEndDateStr(e.target.value)}
                className="editorial-input py-1 text-xs"
              />
            </div>
          </>
        )}

        <div className="form-group sm:col-span-2 lg:col-span-1">
          <label className="form-label text-[10px]">Keyword Search</label>
          <input
            type="text"
            placeholder="Name, ID or email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="editorial-input py-1 text-xs"
          />
        </div>
      </div>

      {/* Table grid */}
      {attLoading || leaveLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="animate-spin w-6 h-6 text-[hsl(28_100%_50%)]" />
        </div>
      ) : reportType === "attendance" ? (
        <div className="overflow-x-auto">
          <table className="editorial-table">
            <thead>
              <tr>
                <th>Emp ID</th>
                <th>Name</th>
                <th>Department</th>
                <th>Date</th>
                <th>Check In</th>
                <th className="text-[10px]">In Location</th>
                <th>Check Out</th>
                <th className="text-[10px]">Out Location</th>
                <th>Swipe Hours</th>
                <th>Status</th>
                <th>Overtime</th>
              </tr>
            </thead>
            <tbody>
              {attendanceReport && attendanceReport.length > 0 ? (
                attendanceReport.map((r: any) => (
                  <tr key={r.id}>
                    <td className="font-mono text-xs font-bold">{r.employeeId}</td>
                    <td>{r.name}</td>
                    <td>{r.department}</td>
                    <td className="font-serif-body whitespace-nowrap">{new Date(r.date).toLocaleDateString()}</td>
                    <td className="font-mono whitespace-nowrap text-xs">
                      {r.checkInTime ? new Date(r.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "—"}
                    </td>
                    <td><LocationBadge lat={r.checkInLat} lng={r.checkInLng} label="Clock-in" /></td>
                    <td className="font-mono whitespace-nowrap text-xs">
                      {r.checkOutTime ? new Date(r.checkOutTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "—"}
                    </td>
                    <td><LocationBadge lat={r.checkOutLat} lng={r.checkOutLng} label="Clock-out" /></td>
                    <td className="font-mono">{r.workingHours ? `${r.workingHours}h` : "0.0h"}</td>
                    <td>
                      <span className={`status-badge capitalize ${
                        r.status === "present" ? "status-present" :
                        r.status === "half_day" ? "status-half-day" :
                        r.status === "weekend" ? "status-weekend" :
                        r.status === "leave" ? "status-leave" : "status-absent"
                      }`}>
                        {r.status}
                      </span>
                    </td>
                    <td>
                      {r.isOvertime ? (
                        <span className="text-xs text-[hsl(28_100%_50%)] font-semibold uppercase tracking-wider">OT+</span>
                      ) : "Regular"}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={11} className="text-center py-6 text-[hsl(220_13%_45%)]">No reports fit parameters.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="editorial-table">
            <thead>
              <tr>
                <th>Emp ID</th>
                <th>Name</th>
                <th>Department</th>
                <th>Leave Type</th>
                <th>Total Days</th>
                <th>Used Days</th>
                <th>Carried Over</th>
                <th>Remaining</th>
              </tr>
            </thead>
            <tbody>
              {leaveReport && leaveReport.length > 0 ? (
                leaveReport.map((r: any, idx: number) => (
                  <tr key={idx}>
                    <td className="font-mono text-xs font-bold">{r.employeeId}</td>
                    <td>{r.name}</td>
                    <td>{r.department}</td>
                    <td className="font-serif-body">{r.leaveType}</td>
                    <td>{r.totalDays}d</td>
                    <td>{r.usedDays}d</td>
                    <td>{r.carriedOverDays}d</td>
                    <td className="font-bold font-mono">{r.remaining}d</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="text-center py-6 text-[hsl(220_13%_45%)]">No leave records fit parameters.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ==================== BIOMETRIC ACCESS CONSOLE SECTION ====================
function AccessSection({ user }: { user: any }) {
  const { data: logs, refetch } = trpc.access.listLogs.useQuery();
  const generateSwipesMutation = trpc.access.generateMockSwipes.useMutation();
  const triggerSyncMutation = trpc.access.triggerSync.useMutation();

  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const handleGenerate = () => {
    setMessage("");
    generateSwipesMutation.mutate(undefined, {
      onSuccess: (res) => {
        setMessage(`Mock swipe generator loaded: inserted ${res.count} cards.`);
        refetch();
      },
      onError: (err) => {
        setMessage("Swipe generation failed: " + err.message);
      }
    });
  };

  const handleSync = () => {
    setMessage("");
    setLoading(true);
    triggerSyncMutation.mutate(undefined, {
      onSuccess: (res) => {
        setMessage(`Deduplication sync run summary: Processed: ${res.processedLogs}, Duplicates skipped: ${res.duplicates}, Records updated: ${res.updatedRecords}.`);
        refetch();
        setLoading(false);
      },
      onError: (err) => {
        setMessage("Biometric sync pipeline crashed: " + err.message);
        setLoading(false);
      }
    });
  };

  return (
    <Card className="editorial-card bg-white space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h3 className="font-serif-body text-2xl font-bold">Biometric Swipe Console</h3>
          <p className="text-xs text-[hsl(220_13%_45%)] uppercase tracking-wider mt-1">
            Access Control Sync System
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleGenerate}
            disabled={generateSwipesMutation.isPending}
            className="editorial-button editorial-button-outline py-2 text-xs"
          >
            Generate Swipes
          </button>
          <button
            onClick={handleSync}
            disabled={loading}
            className="editorial-button editorial-button-primary py-2 text-xs"
          >
            {loading ? <Loader2 className="animate-spin mr-2 w-4 h-4" /> : null}
            Run Sync Job
          </button>
        </div>
      </div>

      {message && (
        <div className="editorial-alert editorial-alert-info text-xs">
          {message}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="editorial-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Employee Name</th>
              <th>Direction</th>
              <th>Timestamp</th>
              <th>Device / Location</th>
              <th>Deduplication Status</th>
            </tr>
          </thead>
          <tbody>
            {logs && logs.length > 0 ? (
              logs.map((log: any) => (
                <tr key={log.id}>
                  <td className="font-mono text-xs">{log.id}</td>
                  <td>
                    <div>
                      <p className="font-semibold text-xs">{log.employeeName}</p>
                      <p className="text-[10px] text-[hsl(220_13%_45%)]">{log.employeeIdStr}</p>
                    </div>
                  </td>
                  <td>
                    <span className={`status-badge text-[10px] py-0.5 uppercase tracking-wider font-bold ${
                      log.accessType === "entry" ? "status-present" : "status-absent"
                    }`}>
                      {log.accessType}
                    </span>
                  </td>
                  <td className="font-mono text-xs">
                    {new Date(log.accessTime).toLocaleString()}
                  </td>
                  <td>
                    <div className="text-xs">
                      <p>{log.location}</p>
                      <p className="text-[10px] text-[hsl(220_13%_45%)] font-mono">{log.deviceId}</p>
                    </div>
                  </td>
                  <td>
                    {log.isDuplicate ? (
                      <span className="text-[10px] font-bold text-red-600 bg-red-100 px-2 py-0.5 rounded uppercase tracking-wider">
                        Skipped (Duplicate)
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-green-600 bg-green-100 px-2 py-0.5 rounded uppercase tracking-wider">
                        Processed
                      </span>
                    )}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="text-center py-6 text-[hsl(220_13%_45%)]">
                  No door swipe logs present. Generate swipes or test syncing.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ==================== SYSTEM AUDIT LOGS SECTION ====================
function AuditSection({ user }: { user: any }) {
  const { data: logs, isLoading } = trpc.audit.list.useQuery({ limit: 100 });

  return (
    <Card className="editorial-card bg-white space-y-4">
      <h3 className="font-serif-body text-2xl font-bold">System Actions Audit Trail</h3>
      
      {isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="animate-spin w-6 h-6 text-[hsl(28_100%_50%)]" />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="editorial-table">
            <thead>
              <tr>
                <th>Audit ID</th>
                <th>User ID</th>
                <th>Action Code</th>
                <th>Entity Type</th>
                <th>Entity ID</th>
                <th>Changes Payload</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {logs && logs.length > 0 ? (
                logs.map((log) => (
                  <tr key={log.id}>
                    <td className="font-mono text-xs font-bold">{log.id}</td>
                    <td className="font-mono text-xs">{log.userId || "System"}</td>
                    <td className="font-semibold text-xs tracking-wider uppercase">{log.action}</td>
                    <td className="text-xs uppercase">{log.entityType}</td>
                    <td className="font-mono text-xs">{log.entityId || "—"}</td>
                    <td className="max-w-[200px] truncate font-mono text-[10px] text-[hsl(220_13%_45%)]" title={log.changes ? JSON.stringify(log.changes) : ""}>
                      {log.changes ? JSON.stringify(log.changes) : "—"}
                    </td>
                    <td className="font-mono text-xs">{new Date(log.createdAt).toLocaleString()}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="text-center py-4 text-[hsl(220_13%_45%)]">
                    No system audits recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function OnboardingScreen({ user, onComplete }: { user: any; onComplete: () => void }) {
  const registerSelfMutation = trpc.employee.registerSelf.useMutation();
  const [firstName, setFirstName] = useState(user.name?.split(" ")[0] || "");
  const [lastName, setLastName] = useState(user.name?.split(" ").slice(1).join(" ") || "");
  const [role, setRole] = useState<any>(user.role || "employee");
  const [department, setDepartment] = useState("Engineering");
  const [designation, setDesignation] = useState("Software Engineer");
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!firstName.trim() || !lastName.trim() || !designation.trim()) {
      setError("Please fill in all fields.");
      return;
    }

    try {
      await registerSelfMutation.mutateAsync({
        firstName,
        lastName,
        role,
        department,
        designation,
      });
      onComplete();
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to register profile. Please try again.");
    }
  };

  return (
    <div className="min-h-screen bg-[hsl(50_20%_96%)] flex items-center justify-center p-6">
      <Card className="max-w-md w-full p-8 bg-white border border-[hsl(220_13%_91%)] shadow-md space-y-6">
        <div className="text-center space-y-2">
          <p className="text-[hsl(220_13%_45%)] text-[10px] uppercase tracking-widest font-semibold font-sans">
            Profile Registration
          </p>
          <h2 className="text-3xl font-bold font-serif-display text-[hsl(0_0%_8%)]">
            Complete Your Profile
          </h2>
          <p className="text-sm text-[hsl(220_13%_45%)] leading-relaxed">
            Welcome to HRMS! Please enter your name, select your corporate role, and provide your department details to set up your account.
          </p>
        </div>

        {error && (
          <div className="p-3 bg-red-50 text-red-600 text-xs border border-red-200 rounded flex items-center gap-2">
            <AlertTriangle size={14} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 font-sans">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-wider font-semibold text-[hsl(220_13%_45%)]">
                First Name
              </label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full text-sm px-3 py-2 border border-[hsl(220_13%_91%)] rounded focus:ring-1 focus:ring-[hsl(28_100%_50%)] focus:outline-none bg-white font-sans text-neutral-800"
                required
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-wider font-semibold text-[hsl(220_13%_45%)]">
                Last Name
              </label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full text-sm px-3 py-2 border border-[hsl(220_13%_91%)] rounded focus:ring-1 focus:ring-[hsl(28_100%_50%)] focus:outline-none bg-white font-sans text-neutral-800"
                required
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] uppercase tracking-wider font-semibold text-[hsl(220_13%_45%)]">
              Assigned Corporate Role
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as any)}
              className="w-full text-sm px-3 py-2 border border-[hsl(220_13%_91%)] rounded focus:ring-1 focus:ring-[hsl(28_100%_50%)] focus:outline-none bg-white font-sans text-neutral-800"
            >
              <option value="employee">Employee (Clock in/out & apply leaves)</option>
              <option value="manager">Team Manager (View stats & approve/decline leaves)</option>
              <option value="hr">HR Manager (Onboard employees, view all logs & reports)</option>
              <option value="leadership">Leadership (View analytics & executive reports)</option>
              <option value="admin">Admin (Manage everything & access audit trails)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] uppercase tracking-wider font-semibold text-[hsl(220_13%_45%)]">
              Department
            </label>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full text-sm px-3 py-2 border border-[hsl(220_13%_91%)] rounded focus:ring-1 focus:ring-[hsl(28_100%_50%)] focus:outline-none bg-white font-sans text-neutral-800"
            >
              <option value="Engineering">Engineering</option>
              <option value="Product">Product</option>
              <option value="HR">HR (Human Resources)</option>
              <option value="Marketing">Marketing</option>
              <option value="Sales">Sales</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] uppercase tracking-wider font-semibold text-[hsl(220_13%_45%)]">
              Job Title / Designation
            </label>
            <input
              type="text"
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              placeholder="e.g. Software Engineer"
              className="w-full text-sm px-3 py-2 border border-[hsl(220_13%_91%)] rounded focus:ring-1 focus:ring-[hsl(28_100%_50%)] focus:outline-none bg-white font-sans text-neutral-800"
              required
            />
          </div>

          <Button
            type="submit"
            disabled={registerSelfMutation.isPending}
            className="w-full editorial-button-primary justify-center py-2"
          >
            {registerSelfMutation.isPending && <Loader2 className="animate-spin mr-2 w-4 h-4" />}
            Confirm Profile & Enter System
          </Button>
        </form>
      </Card>
    </div>
  );
}
