import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";

export default function AuthPage() {
  const { user, loading, signIn, signUp } = useAuth();
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);

  const [signInForm, setSignInForm] = useState({ email: "", password: "" });
  const [signUpForm, setSignUpForm] = useState({ email: "", password: "", displayName: "", inviteCode: "" });

  if (!loading && user) return <Navigate to="/" replace />;

  const onSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await signIn(signInForm.email.trim(), signInForm.password);
    setBusy(false);
    if (error) {
      toast.error(error.toLowerCase().includes("invalid") ? t("auth.invalidCredentials") : t("auth.error"));
    }
  };

  const onSignUp = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error, needsEmailConfirm } = await signUp({
      email: signUpForm.email.trim(),
      password: signUpForm.password,
      displayName: signUpForm.displayName.trim(),
      inviteCode: signUpForm.inviteCode,
    });
    setBusy(false);
    if (error) {
      toast.error(error.includes("invalid_invite_code") ? t("auth.invalidInvite") : t("auth.error"));
      return;
    }
    if (needsEmailConfirm) toast.success(t("auth.checkEmail"));
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <div className="flex justify-end gap-1 p-4">
        <LanguageSwitcher />
        <ThemeToggle />
      </div>
      <div className="flex flex-1 items-start justify-center px-4 pt-[10vh]">
        <div className="w-full max-w-sm">
          <div className="mb-6 text-center">
            <h1 className="text-2xl font-bold tracking-tight">
              Stock<span className="text-primary">Journal</span>
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("auth.tagline")}</p>
          </div>
          <Card>
            <Tabs defaultValue="signin">
              <CardHeader className="pb-2">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="signin">{t("auth.signIn")}</TabsTrigger>
                  <TabsTrigger value="signup">{t("auth.signUp")}</TabsTrigger>
                </TabsList>
              </CardHeader>
              <CardContent>
                <TabsContent value="signin">
                  <form onSubmit={onSignIn} className="space-y-3">
                    <div className="space-y-1">
                      <Label htmlFor="signin-email">{t("auth.email")}</Label>
                      <Input
                        id="signin-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={signInForm.email}
                        onChange={(e) => setSignInForm((f) => ({ ...f, email: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="signin-password">{t("auth.password")}</Label>
                      <Input
                        id="signin-password"
                        type="password"
                        autoComplete="current-password"
                        required
                        value={signInForm.password}
                        onChange={(e) => setSignInForm((f) => ({ ...f, password: e.target.value }))}
                      />
                    </div>
                    <Button type="submit" className="w-full" disabled={busy}>
                      {t("auth.signIn")}
                    </Button>
                  </form>
                </TabsContent>
                <TabsContent value="signup">
                  <form onSubmit={onSignUp} className="space-y-3">
                    <div className="space-y-1">
                      <Label htmlFor="signup-name">{t("auth.displayName")}</Label>
                      <Input
                        id="signup-name"
                        required
                        value={signUpForm.displayName}
                        onChange={(e) => setSignUpForm((f) => ({ ...f, displayName: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="signup-email">{t("auth.email")}</Label>
                      <Input
                        id="signup-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={signUpForm.email}
                        onChange={(e) => setSignUpForm((f) => ({ ...f, email: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="signup-password">{t("auth.password")}</Label>
                      <Input
                        id="signup-password"
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={signUpForm.password}
                        onChange={(e) => setSignUpForm((f) => ({ ...f, password: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="signup-invite">{t("auth.inviteCode")}</Label>
                      <Input
                        id="signup-invite"
                        required
                        value={signUpForm.inviteCode}
                        onChange={(e) => setSignUpForm((f) => ({ ...f, inviteCode: e.target.value }))}
                      />
                    </div>
                    <Button type="submit" className="w-full" disabled={busy}>
                      {t("auth.signUp")}
                    </Button>
                  </form>
                </TabsContent>
              </CardContent>
            </Tabs>
          </Card>
        </div>
      </div>
    </div>
  );
}
