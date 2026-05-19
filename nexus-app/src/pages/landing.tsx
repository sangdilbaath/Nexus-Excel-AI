import { useState } from "react";
import { useLocation } from "wouter";
import { useRegisterUser } from "@workspace/api-client-react";
import { setStoredUser } from "@/lib/user-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Sparkles, BarChart3, FileSpreadsheet, Zap } from "lucide-react";

export default function Landing() {
  const [email, setEmail] = useState("");
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const register = useRegisterUser();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    register.mutate(
      { data: { email: email.trim() } },
      {
        onSuccess: (user) => {
          setStoredUser({
            email: user.email,
            plan_type: user.plan_type,
            trial_expired: false,
            trial_start_date: user.trial_start_date ?? null,
          });
          if (user.plan_type !== "none") {
            setLocation("/app");
          } else {
            setLocation("/pricing");
          }
        },
        onError: () => {
          toast({ title: "Error", description: "Could not register. Please try again.", variant: "destructive" });
        },
      }
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Nav */}
      <nav className="border-b border-border px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded bg-primary flex items-center justify-center">
            <BarChart3 className="w-4 h-4 text-primary-foreground" />
          </div>
          <span className="font-mono font-bold text-foreground tracking-tight">NEXUS</span>
        </div>
        <a
          href="#pricing"
          className="text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          Pricing
        </a>
      </nav>

      {/* Hero */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-24 text-center max-w-3xl mx-auto w-full">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-primary/30 bg-primary/10 text-primary text-xs font-mono mb-8">
          <Sparkles className="w-3 h-3" />
          Powered by Gemini AI
        </div>

        <h1 className="text-4xl md:text-6xl font-bold tracking-tight text-foreground leading-tight mb-6">
          Analyze spreadsheets with{" "}
          <span className="text-primary">plain English</span>
        </h1>

        <p className="text-lg text-muted-foreground max-w-xl mb-12 leading-relaxed">
          Upload any CSV or Excel file. Ask questions. Get instant transformations,
          visualizations, and insights — no formulas required.
        </p>

        {/* Email form */}
        <form onSubmit={handleSubmit} className="w-full max-w-md flex flex-col sm:flex-row gap-3">
          <Input
            data-testid="input-email"
            type="email"
            placeholder="Enter your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            disabled={register.isPending}
            className="flex-1 bg-card border-border text-foreground placeholder:text-muted-foreground h-11"
          />
          <Button
            data-testid="button-get-started"
            type="submit"
            disabled={register.isPending}
            className="h-11 px-6 font-mono text-sm"
          >
            {register.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              "Get started"
            )}
          </Button>
        </form>

        <p className="text-xs text-muted-foreground mt-4">
          No credit card required to start your free trial.
        </p>

        {/* Features */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mt-24 text-left w-full">
          {[
            {
              icon: <FileSpreadsheet className="w-5 h-5 text-primary" />,
              title: "Upload CSV & Excel",
              desc: "Drag and drop any .csv or .xlsx file up to 10MB. Instant preview.",
            },
            {
              icon: <Sparkles className="w-5 h-5 text-primary" />,
              title: "Natural Language AI",
              desc: "Ask questions in plain English. Filter, sort, aggregate, transform — no code needed.",
            },
            {
              icon: <Zap className="w-5 h-5 text-primary" />,
              title: "Charts & Export",
              desc: "Visualize results as bar, line, or pie charts. Export back to CSV or Excel.",
            },
          ].map((f) => (
            <div key={f.title} className="rounded-lg border border-border bg-card p-5">
              <div className="mb-3">{f.icon}</div>
              <h3 className="font-semibold text-foreground text-sm mb-1">{f.title}</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border px-6 py-6 text-center">
        <p className="text-xs text-muted-foreground font-mono">
          NEXUS EXCEL AI &mdash; Bring your own Gemini API key
        </p>
      </footer>
    </div>
  );
}
