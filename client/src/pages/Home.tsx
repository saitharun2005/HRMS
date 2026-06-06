import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { useLocation } from "wouter";
import { useEffect } from "react";
import { SignInButton, SignUpButton, SignedIn, SignedOut, UserButton } from "@clerk/clerk-react";

export default function Home() {
  const { user, loading, isAuthenticated } = useAuth();
  const [, navigate] = useLocation();

  // Redirect to dashboard if already authenticated
  useEffect(() => {
    if (isAuthenticated && user) {
      navigate("/dashboard");
    }
  }, [isAuthenticated, user, navigate]);

  if (loading) {
    return (
      <div className="flex-editorial-center min-h-screen bg-background">
        <Loader2 className="animate-spin w-8 h-8" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-editorial flex flex-col">
      {/* Header */}
      <header className="border-b border-border">
        <div className="container py-6 flex-editorial-between">
          <h1 className="font-serif-display text-3xl font-bold text-foreground">HRMS</h1>
          <div className="flex items-center gap-4">
            <SignedOut>
              <SignInButton mode="modal">
                <Button className="editorial-button-primary">Login</Button>
              </SignInButton>
            </SignedOut>
            <SignedIn>
              <div className="flex items-center gap-4">
                <Button onClick={() => navigate("/dashboard")} className="editorial-button-primary">
                  Go to Dashboard
                </Button>
                <UserButton afterSignOutUrl="/" />
              </div>
            </SignedIn>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 container py-20 md:py-32">
        <div className="max-w-3xl">
          <h1 className="text-editorial-headline mb-6 leading-editorial-tight">
            Sophisticated Workforce Management
          </h1>
          <p className="text-xl text-muted-foreground mb-8 leading-editorial-relaxed">
            A refined, editorial-inspired platform for attendance tracking, leave management, and workforce analytics. Built for modern HR teams.
          </p>

          <div className="flex gap-4 mb-8">
            <SignedOut>
              <SignInButton mode="modal">
                <Button className="editorial-button-primary">Get Started</Button>
              </SignInButton>
              <SignUpButton mode="modal">
                <Button variant="outline" className="editorial-button-outline">
                  Create Account
                </Button>
              </SignUpButton>
            </SignedOut>
            <SignedIn>
              <Button onClick={() => navigate("/dashboard")} className="editorial-button-primary">
                Go to Dashboard
              </Button>
            </SignedIn>
          </div>

          <div className="flex flex-wrap gap-2 mb-16 p-4 border border-[hsl(220_13%_91%)] bg-white rounded shadow-sm max-w-md">
            <p className="text-xs text-[hsl(220_13%_45%)] font-semibold w-full mb-2 uppercase tracking-wider">
              Bypass Auth (Local Sandbox Mock Login)
            </p>
            <Button
              onClick={() => { window.location.href = "/api/oauth/mock-login?role=admin"; }}
              className="px-3 py-1.5 text-xs bg-neutral-900 hover:bg-neutral-800 text-white font-serif-body"
            >
              Admin
            </Button>
            <Button
              onClick={() => { window.location.href = "/api/oauth/mock-login?role=hr"; }}
              className="px-3 py-1.5 text-xs bg-[hsl(28_100%_50%)] hover:bg-[hsl(28_100%_40%)] text-white font-serif-body"
            >
              HR
            </Button>
            <Button
              onClick={() => { window.location.href = "/api/oauth/mock-login?role=manager"; }}
              className="px-3 py-1.5 text-xs bg-slate-600 hover:bg-slate-700 text-white font-serif-body"
            >
              Manager
            </Button>
            <Button
              onClick={() => { window.location.href = "/api/oauth/mock-login?role=employee"; }}
              className="px-3 py-1.5 text-xs bg-slate-200 hover:bg-slate-300 text-slate-800 font-serif-body border border-slate-300"
            >
              Employee
            </Button>
            <Button
              onClick={() => { window.location.href = "/api/oauth/mock-login?role=leadership"; }}
              className="px-3 py-1.5 text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-serif-body"
            >
              Leadership
            </Button>
          </div>

          {/* Features Grid */}
          <div className="divider-geometric my-16" />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="editorial-card">
              <h3 className="font-serif-body text-xl font-bold mb-3">Attendance Tracking</h3>
              <p className="text-muted-foreground">
                Automated check-in/check-out with location tracking and working hours calculation.
              </p>
            </div>

            <div className="editorial-card">
              <h3 className="font-serif-body text-xl font-bold mb-3">Leave Management</h3>
              <p className="text-muted-foreground">
                Streamlined leave applications, approvals, and balance tracking across multiple leave types.
              </p>
            </div>

            <div className="editorial-card">
              <h3 className="font-serif-body text-xl font-bold mb-3">Workforce Analytics</h3>
              <p className="text-muted-foreground">
                Comprehensive insights into employee presence, overtime trends, and departmental metrics.
              </p>
            </div>

            <div className="editorial-card">
              <h3 className="font-serif-body text-xl font-bold mb-3">Role-Based Access</h3>
              <p className="text-muted-foreground">
                Five distinct roles with scoped permissions: Employee, Manager, HR, Admin, and Leadership.
              </p>
            </div>
          </div>

          {/* Key Features */}
          <div className="divider-geometric my-16" />

          <div className="space-y-6">
            <h2 className="text-editorial-subheading">Key Features</h2>
            <ul className="space-y-3 text-muted-foreground">
              <li className="flex gap-3">
                <span className="text-accent font-bold">✓</span>
                <span>Access control integration with biometric/RFID systems</span>
              </li>
              <li className="flex gap-3">
                <span className="text-accent font-bold">✓</span>
                <span>Automatic overtime detection and reporting</span>
              </li>
              <li className="flex gap-3">
                <span className="text-accent font-bold">✓</span>
                <span>Comprehensive audit logging for compliance</span>
              </li>
              <li className="flex gap-3">
                <span className="text-accent font-bold">✓</span>
                <span>Location-based tracking with privacy controls</span>
              </li>
              <li className="flex gap-3">
                <span className="text-accent font-bold">✓</span>
                <span>Advanced reporting and analytics dashboard</span>
              </li>
              <li className="flex gap-3">
                <span className="text-accent font-bold">✓</span>
                <span>Local storage for offline functionality</span>
              </li>
            </ul>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-card">
        <div className="container py-8 text-center text-sm text-muted-foreground">
          <p>© 2026 HRMS. A sophisticated workforce management platform.</p>
        </div>
      </footer>
    </div>
  );
}
