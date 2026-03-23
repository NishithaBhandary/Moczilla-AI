import { ReactNode } from "react";
import { redirect } from "next/navigation";

import { isAuthenticated } from "@/lib/actions/auth.action";

const AuthLayout = async ({ children }: { children: ReactNode }) => {
  let isUserAuthenticated = false;
  if (process.env.NODE_ENV === 'production') {
    try {
      isUserAuthenticated = await isAuthenticated();
    } catch (err) {
      console.error('Auth check failed in auth layout:', err);
      isUserAuthenticated = false;
    }
    if (isUserAuthenticated) redirect("/");
  } else {
    // In development, allow access to auth pages for testing
    isUserAuthenticated = false;
  }

  return <div className="auth-layout">{children}</div>;
};

export default AuthLayout;
