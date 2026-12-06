import type { Metadata } from "next";
import { AuthPage, NotEnabled, SignIn } from "../../components/AuthScreens";
import { authEnabled } from "../../lib/auth/types";

export const metadata: Metadata = { title: "Sign in · Countersign" };
export const dynamic = "force-dynamic";

export default function SignInPage() {
  return <AuthPage title="Sign in">{authEnabled() ? <SignIn /> : <NotEnabled />}</AuthPage>;
}
